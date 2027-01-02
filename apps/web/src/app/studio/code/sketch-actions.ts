"use client";

/**
 * Verify and Upload (ADR 032 §3), as the Arduino IDE has them: Verify compiles the board's sketch
 * and reports; Upload compiles it and puts the program on the board (saved with the project, the
 * board set to run its sketch, one undo step), then restarts a running circuit. Messages go to the
 * Console; the diagnostics are kept for the editor's error marks.
 */
import {
  BOARD_PARTS,
  MAX_HEX_TEXT,
  ProjectEditError,
  boardById,
  formatDiagnostic,
  parseIntelHex,
  projectEdits,
  sketchOf,
  sketchSourceKey,
  type BoardDefinition,
  type CompileDiagnostic,
  type CompileResult,
  type Esp32CompileResult,
  type Part,
  type SketchFile,
  type ProjectStore,
} from "@robosim/core";
import { useEffect, useMemo, useRef } from "react";
import {
  programSize,
  pythonFilesOf,
  setPythonFiles,
  setSketchPrograms,
  sketchProgramsOf,
} from "../board-programs";
import { compileEsp32Sketch, compileSketch } from "../compile-client";
import { COMPILE_URL } from "../compile-service";
import { useSimController } from "../studio-simulation";
import { useStudioStatus } from "../studio-status";
import { learnCompileTime, toolchainOf } from "./compile-progress";
import {
  type Language,
  chosenLanguage,
  flushCodeEdits,
  setBusy,
  setCheck,
  shownLanguage,
  sketchKey,
} from "./code-state";

/** Errors and warnings written to the Console per compile; the rest are counted. */
const MAX_LISTED = 8;
/**
 * After this long without an answer the Console explains the wait: longer than a warm compile on
 * the free server at 0.1 CPU, so it appears only when the server was asleep.
 */
export const WAKE_NOTE_MS = { avr: 12_000, pico: 35_000, esp32: 12_000 } as const;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

type Compiled = Extract<CompileResult | Esp32CompileResult, { kind: "compiled" }>;

/** What the compiler made, as the board takes it, with its size in bytes. */
function loadable(
  result: Compiled,
  mcu: BoardDefinition["mcu"],
): { ok: true; text: string; bytes: number } | { ok: false; message: string } {
  if ("text" in result) {
    if (result.text.length > MAX_HEX_TEXT)
      return { ok: false, message: "It is too large for the virtual ESP32." };
    return { ok: true, text: result.text, bytes: result.program.length };
  }
  const parsed = parseIntelHex(result.hex, mcu.flashBytes, mcu.flashStart);
  return parsed.ok ? { ok: true, text: result.hex, bytes: parsed.image.end } : parsed;
}

export type SketchActions = {
  verify: (part: string) => Promise<void>;
  upload: (part: string) => Promise<void>;
  /** The upload Run does for boards that have no program yet; false when one could not be compiled. */
  uploadForRun: (parts: readonly string[]) => Promise<boolean>;
};

export function useSketchActions(store: ProjectStore | null): SketchActions {
  const { post } = useStudioStatus();
  const controller = useSimController();
  const running = useRef(new Map<string, AbortController>());
  const latest = useRef({ store, post, controller });
  useEffect(() => {
    latest.current = { store, post, controller };
  });

  return useMemo(() => {
    /** Python needs no compiler: the files go to the board's disk, and the board starts again. */
    const uploadPython = (
      projectId: string,
      board: Part,
      files: readonly SketchFile[],
      upload: boolean,
    ) => {
      const { store: projectStore, post: say, controller: sim } = latest.current;
      const name = board.name || board.id;
      if (!upload) {
        say("info", `${name}: Python needs no compiling. Upload (Alt+U) puts it on the board.`);
        return;
      }
      setPythonFiles(projectId, { ...pythonFilesOf(projectId), [board.id]: files });
      setCheck(projectId, board.id, null);
      const more = files.length > 1 ? ` and ${files.length - 1} more` : "";
      say("success", `${name}: main.py${more} on the board. It starts with Run.`);
      // Changing the program restarts a running circuit by itself.
      if (board.props.program === "python") sim.restart();
      else projectStore?.getState().apply(projectEdits.usePython(board.id));
    };
    const run = async (part: string, upload: boolean, language?: Language) => {
      const { store: projectStore, post: say } = latest.current;
      if (!projectStore) return;
      // What is on screen is what gets compiled.
      flushCodeEdits();
      const project = projectStore.getState().project;
      const boardPart = project.parts.find((p) => p.id === part);
      const board = boardById(BOARD_PARTS[boardPart?.type ?? ""] ?? "");
      if (!boardPart || !board) return;
      const name = boardPart.name || boardPart.id;
      const python =
        (language ?? shownLanguage(project, boardPart, chosenLanguage(project.id, part))) ===
        "python";
      const sketch = sketchOf(project, part, python);
      if (!sketch) {
        say(
          "warning",
          `${name} has no ${python ? "Python files" : "sketch"} yet: create one in the Code panel.`,
        );
        return;
      }
      const toolchain = toolchainOf(board.mcu.emulator);
      const main = sketch.files[0]?.name ?? "sketch";
      if (python) {
        uploadPython(project.id, boardPart, sketch.files, upload);
        return;
      }
      if (!COMPILE_URL) {
        say(
          "warning",
          "The compile service is not set up for this site, so sketches cannot be compiled here.",
        );
        return;
      }
      const key = sketchKey(project.id, part);
      running.current.get(key)?.abort();
      const abort = new AbortController();
      running.current.set(key, abort);
      const source = sketchSourceKey(sketch.files);
      const texts = Object.fromEntries(sketch.files.map((f) => [f.name, f.content]));
      const names = new Set(sketch.files.map((f) => f.name));
      /** A compiler line about one of the sketch's files links to that place in the Console. */
      const where = (d: CompileDiagnostic) =>
        d.file !== null && names.has(d.file) && d.line !== null && d.line > 0
          ? {
              project: project.id,
              part,
              file: d.file,
              line: d.line,
              column: Math.max(1, d.column ?? 1),
            }
          : undefined;
      const since = performance.now();
      setBusy(project.id, part, { since, upload });
      say("info", `${name}: ${upload ? "compiling and uploading" : "verifying"} ${main}…`);
      const wake = setTimeout(
        () =>
          say(
            "info",
            "Still compiling. If the compile server was asleep (it sleeps when nobody uses it), waking it takes up to a minute.",
          ),
        WAKE_NOTE_MS[toolchain],
      );
      const list = (level: "error" | "warning", items: readonly CompileDiagnostic[]) => {
        for (const d of items.slice(0, MAX_LISTED)) say(level, formatDiagnostic(d), where(d));
        if (items.length > MAX_LISTED) {
          say(
            level,
            `… and ${items.length - MAX_LISTED} more ${level === "error" ? "errors" : "warnings"}.`,
          );
        }
      };
      try {
        const request = { url: COMPILE_URL, files: sketch.files, signal: abort.signal };
        const result = await (toolchain === "esp32"
          ? compileEsp32Sketch(request)
          : compileSketch({ ...request, board: board.id }));
        if (abort.signal.aborted) return;
        if (result.kind === "failed") {
          say("warning", `${name}: ${main} was not compiled. ${result.message}`);
          return;
        }
        // Only a real compile teaches the estimate: a cached answer comes at once.
        if (result.kind === "compiled" && !result.cached)
          learnCompileTime(performance.now() - since, toolchain);
        if (result.kind === "errors") {
          const errors = result.diagnostics.filter((d) => d.severity === "error");
          const count = Math.max(errors.length, 1);
          setCheck(project.id, part, {
            source,
            diagnostics: result.diagnostics,
            texts,
            outcome: "errors",
          });
          say(
            "error",
            `${name}: ${count} ${count === 1 ? "error" : "errors"} in the sketch; ${upload ? "nothing was uploaded" : "fix it and verify again"}.`,
          );
          list("error", errors);
          return;
        }
        const warnings = result.diagnostics.filter((d) => d.severity === "warning");
        list("warning", warnings);
        const loaded = loadable(result, board.mcu);
        if (!loaded.ok) {
          say("error", `${name}: the compiled program cannot be loaded. ${loaded.message}`);
          return;
        }
        const { text, bytes } = loaded;
        const how = result.cached ? "from the compile cache" : `in ${seconds(result.compileMs)}`;
        const size = programSize(board.mcu, bytes);
        if (!upload) {
          setCheck(project.id, part, {
            source,
            diagnostics: result.diagnostics,
            texts,
            outcome: "verified",
            bytes,
          });
          say(
            "success",
            `${name}: ${main} compiled ${how} (${size}). Upload puts it on the board.`,
          );
          return;
        }
        const wasSketch = boardPart.props.program === "sketch";
        try {
          latest.current.store
            ?.getState()
            .apply(projectEdits.uploadSketch(part, { hex: text, source, bytes }));
        } catch (error) {
          if (!(error instanceof ProjectEditError)) throw error;
          say("error", `${name}: the program could not be saved. ${error.message}`);
          return;
        }
        setCheck(project.id, part, {
          source,
          diagnostics: result.diagnostics,
          texts,
          outcome: "uploaded",
          bytes,
        });
        say("success", `${name}: ${main} compiled ${how} and uploaded (${size}).`);
        // The simulation takes the new program now. A board that switched to its sketch restarts
        // a running circuit by itself (its settings changed); one already on it is restarted here.
        setSketchPrograms(project.id, { ...sketchProgramsOf(project.id), [part]: text });
        if (wasSketch) latest.current.controller.restart();
      } finally {
        clearTimeout(wake);
        if (running.current.get(key) === abort) {
          running.current.delete(key);
          setBusy(project.id, part, null);
        }
      }
    };
    const uploadForRun = async (parts: readonly string[]) => {
      const { store: projectStore, post: say } = latest.current;
      const project = projectStore?.getState().project;
      if (!project || !COMPILE_URL) return true; // the run itself says what is missing
      const mine = parts.filter((part) => sketchOf(project, part, false));
      for (const part of mine) await run(part, true, "sketch");
      const programs = sketchProgramsOf(project.id);
      const without = mine.filter((part) => !programs[part]);
      if (without.length === 0) return true;
      const names = without.map((id) => project.parts.find((p) => p.id === id)?.name || id);
      say(
        "warning",
        `Not started: ${names.join(", ")} has no program yet. Press Run to try again.`,
      );
      return false;
    };
    return {
      verify: (part) => run(part, false),
      upload: (part) => run(part, true),
      uploadForRun,
    };
  }, []);
}
