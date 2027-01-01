// arduino-cli `compile --format json` output → our outcome (ADR 031 §4). The JSON is the
// toolchain's, so it is read defensively: unknown or missing fields never throw here.

import {
  LOG_CHARS,
  MAX_DIAGNOSTICS,
  type Diagnostic,
  type MemoryUse,
  type Severity,
} from "./protocol.ts";

/** Paths the user must not see: replaced by short names in files and logs. */
export interface PathNames {
  /** The job's sketch folder (its files become bare names). */
  readonly sketchDir: string;
  /** The job's build folder. */
  readonly buildDir?: string | undefined;
  /** arduino-cli's data folder (cores, tools). */
  readonly dataDir?: string | undefined;
}

export interface CliOutput {
  readonly success: boolean;
  readonly buildPath: string | null;
  readonly memory: MemoryUse | null;
  readonly diagnostics: Diagnostic[];
  readonly log: string;
  /** True when the failure came from the sketch (diagnostics or compiler errors). */
  readonly sketchFault: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Replaces the job's folders in a text: sketch files by their names, the rest by labels. */
export function scrubPaths(text: string, names: PathNames): string {
  let out = text;
  const pairs: [string | undefined, string][] = [
    [names.sketchDir, ""],
    [names.buildDir, "<build>/"],
    [names.dataDir, "<arduino>/"],
  ];
  for (const [dir, label] of pairs) {
    if (!dir) continue;
    const prefix = dir.endsWith("/") ? dir : dir + "/";
    out = out.replace(new RegExp(escapeRegExp(prefix), "g"), label);
    out = out.replace(new RegExp(escapeRegExp(dir) + "(?![\\w.-])", "g"), label || ".");
  }
  // Anything still absolute (a temp folder, a home folder) keeps only its file name.
  return out.replace(/(^|[\s'"(:=])(?:\/[\w.+-]+)+\/([\w.+-]+)/gm, "$1$2");
}

function severity(value: unknown): Severity {
  const text = str(value).toLowerCase();
  if (text === "error" || text === "fatal") return "error";
  if (text === "warning") return "warning";
  return "note";
}

function diagnostic(value: unknown, names: PathNames): Diagnostic | null {
  if (!isRecord(value)) return null;
  const [first = "", ...rest] = scrubPaths(str(value.message), names).split("\n");
  const file = str(value.file);
  return {
    severity: severity(value.severity),
    file: file === "" ? null : scrubPaths(file, names),
    line: count(value.line),
    column: count(value.column),
    message: first.slice(0, 500),
    detail: rest.join("\n").slice(0, 2000),
  };
}

function memory(sizes: unknown): MemoryUse | null {
  if (!Array.isArray(sizes)) return null;
  const find = (name: string) => sizes.find((s) => isRecord(s) && s.name === name);
  const text = find("text");
  const data = find("data");
  if (!isRecord(text) || !isRecord(data)) return null;
  const flash = count(text.size);
  const flashMax = count(text.max_size);
  const ram = count(data.size);
  const ramMax = count(data.max_size);
  if (flash === null || flashMax === null || ram === null || ramMax === null) return null;
  return { flash, flashMax, ram, ramMax };
}

/** Reads arduino-cli's JSON. Throws only if stdout is not a JSON object at all. */
export function readCliOutput(stdout: string, names: Omit<PathNames, "buildDir">): CliOutput {
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    throw new Error("arduino-cli did not answer with JSON.");
  }
  if (!isRecord(json)) throw new Error("arduino-cli answered with an unexpected JSON value.");
  const result = isRecord(json.builder_result) ? json.builder_result : {};
  const buildPath = str(result.build_path) || null;
  const scrub: PathNames = { ...names, buildDir: buildPath ?? undefined };

  const diagnostics: Diagnostic[] = [];
  if (Array.isArray(result.diagnostics)) {
    for (const item of result.diagnostics.slice(0, MAX_DIAGNOSTICS)) {
      const d = diagnostic(item, scrub);
      if (!d) continue;
      diagnostics.push(d);
      const notes = isRecord(item) && Array.isArray(item.notes) ? item.notes : [];
      for (const note of notes.slice(0, 5)) {
        const n = diagnostic(note, scrub);
        if (n) diagnostics.push({ ...n, severity: "note" });
      }
    }
  }
  const errText = str(json.compiler_err);
  const log = scrubPaths(errText, scrub).slice(0, LOG_CHARS);
  const limit = json.success === true ? null : resourceLimit(`${errText}\n${str(json.error)}`);
  if (limit) diagnostics.unshift(limit);
  return {
    success: json.success === true,
    buildPath,
    memory: memory(result.executable_sections_size),
    diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS),
    log,
    sketchFault:
      limit !== null ||
      diagnostics.some((d) => d.severity === "error") ||
      /\berror\b/i.test(errText),
  };
}

/** A compiler step stopped by the image's limits (ADR 031 §4): the sketch's fault, in plain words. */
export function resourceLimit(errText: string): Diagnostic | null {
  const base = { severity: "error", file: null, line: null, column: null, detail: "" } as const;
  if (/virtual memory exhausted|out of memory|cannot allocate memory/i.test(errText)) {
    return {
      ...base,
      message:
        "The compiler ran out of memory (384 MB per step). Very large macros, tables or templates " +
        "can cause this: make them smaller.",
    };
  }
  // A tool that stops itself: the ESP32's wasm-opt, when it gets no more memory (ADR 045).
  if (/signal: aborted|std::bad_alloc/i.test(errText)) {
    return {
      ...base,
      message:
        "The compiler ran out of memory (384 MB per step). A very long function can cause this: " +
        "divide it into smaller ones.",
    };
  }
  if (/CPU time limit exceeded|killed signal terminated program/i.test(errText)) {
    return {
      ...base,
      message:
        "A compiler step used more than 60 s of processor time and was stopped. Very deep " +
        "templates or macros can cause this: simplify them.",
    };
  }
  // The linker of the ESP32's WebAssembly module (ADR 045).
  if (/initial memory too small|memory too small/i.test(errText)) {
    return {
      ...base,
      message:
        "The sketch's variables do not fit into the ESP32's memory. Make large arrays and tables smaller.",
    };
  }
  if (/File size limit exceeded/i.test(errText)) {
    return { ...base, message: "The compiler wrote a file larger than 64 MB and was stopped." };
  }
  return null;
}
