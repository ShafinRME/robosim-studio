/**
 * The compile service's answers (ADR 031), read as untrusted input: checked with zod here, and the
 * HEX is checked again by the strict loader before it runs (`parseIntelHex`). The network call
 * itself lives in the studio (apps/web compile-client.ts): core stays free of I/O.
 */
import { fromBase64Url } from "../share";
import { z, type Infer } from "../zod";

/** A source file sent to the compile service (as saved in the sketch, ADR 032). */
export type { SketchFile } from "./sketch";

const diagnostic = z.object({
  severity: z.enum(["error", "warning", "note"]),
  file: z.string().max(300).nullable(),
  line: z.number().int().min(0).nullable(),
  column: z.number().int().min(0).nullable(),
  message: z.string().max(2000),
  detail: z.string().max(5000),
});

export type CompileDiagnostic = Infer<typeof diagnostic>;

const common = {
  diagnostics: z.array(diagnostic).max(200),
  cached: z.boolean(),
  compileMs: z.number().min(0),
};

const success = z.object({
  ok: z.literal(true),
  hex: z.string().max(1024 * 1024),
  memory: z.object({
    flash: z.number().int().min(0),
    flashMax: z.number().int().min(0),
    ram: z.number().int().min(0),
    ramMax: z.number().int().min(0),
  }),
  ...common,
});

/** The ESP32 (ADR 045): a WebAssembly module, which `Esp32Chip` checks again before it runs. */
const esp32Success = z.object({
  ok: z.literal(true),
  wasm: z
    .string()
    .max(2 * 1024 * 1024)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
  ...common,
});

const failure = z.object({ ok: z.literal(false), log: z.string().max(20_000), ...common });

const errorBody = z.object({ error: z.object({ code: z.string(), message: z.string().max(500) }) });

export type CompileResult =
  | {
      readonly kind: "compiled";
      readonly hex: string;
      readonly memory: Infer<typeof success>["memory"];
      readonly diagnostics: readonly CompileDiagnostic[];
      readonly cached: boolean;
      readonly compileMs: number;
    }
  | {
      /** The sketch has errors: show them on their lines. */
      readonly kind: "errors";
      readonly diagnostics: readonly CompileDiagnostic[];
      readonly log: string;
    }
  | {
      /** Nothing was compiled: no connection, refused, busy, too slow. */
      readonly kind: "failed";
      readonly message: string;
      readonly retryAfterS?: number;
    };

/** The same for the ESP32, whose program is a WebAssembly module. */
export type Esp32CompileResult =
  | Exclude<CompileResult, { kind: "compiled" }>
  | {
      readonly kind: "compiled";
      readonly program: Uint8Array;
      readonly diagnostics: readonly CompileDiagnostic[];
      readonly cached: boolean;
      readonly compileMs: number;
    };

/** One diagnostic as a compiler line: "blink.ino:4:1: error: expected ';'". */
export function formatDiagnostic(d: CompileDiagnostic): string {
  const where = [d.file, d.line, d.column].filter((part) => part !== null).join(":");
  return `${where ? `${where}: ` : ""}${d.severity}: ${d.message}`;
}

/**
 * Reads one answer of POST /compile: its status, its parsed JSON body (`undefined` when it was not
 * JSON) and its Retry-After header.
 */
export function readCompileResponse(
  status: number,
  json: unknown,
  retryAfter: string | null,
): CompileResult {
  const ok = status === 200 ? success.safeParse(json) : null;
  if (ok?.success) {
    const { hex, memory, diagnostics, cached, compileMs } = ok.data;
    return { kind: "compiled", hex, memory, diagnostics, cached, compileMs };
  }
  return readRefusal(status, json, retryAfter);
}

/** `readCompileResponse` for the ESP32. */
export function readEsp32Response(
  status: number,
  json: unknown,
  retryAfter: string | null,
): Esp32CompileResult {
  const ok = status === 200 ? esp32Success.safeParse(json) : null;
  if (ok?.success) {
    const { wasm, diagnostics, cached, compileMs } = ok.data;
    const end = wasm.indexOf("=");
    const digits = end < 0 ? wasm : wasm.slice(0, end);
    const program = fromBase64Url(digits.replaceAll("+", "-").replaceAll("/", "_"));
    if (program) return { kind: "compiled", program, diagnostics, cached, compileMs };
  }
  return readRefusal(status, json, retryAfter);
}

function readRefusal(
  status: number,
  json: unknown,
  retryAfter: string | null,
): Exclude<CompileResult, { kind: "compiled" }> {
  if (json === undefined) {
    return { kind: "failed", message: `The compile service answered with ${status}.` };
  }
  if (status === 200 || status === 422) {
    const bad = failure.safeParse(json);
    if (bad.success && status === 422) {
      return { kind: "errors", diagnostics: bad.data.diagnostics, log: bad.data.log };
    }
    return { kind: "failed", message: "The compile service sent an answer we cannot read." };
  }
  const error = errorBody.safeParse(json);
  const retry = Number(retryAfter);
  const retryAfterS =
    retryAfter !== null && Number.isFinite(retry) && retry > 0 ? retry : undefined;
  return {
    kind: "failed",
    message: error.success
      ? error.data.error.message
      : `The compile service answered with ${status}.`,
    ...(retryAfterS !== undefined ? { retryAfterS } : {}),
  };
}
