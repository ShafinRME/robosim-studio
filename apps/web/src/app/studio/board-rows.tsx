"use client";

/**
 * Inspector rows for a microcontroller board (ADR 029, ADR 031): its program file (a compiled
 * .hex, checked at once, or an Arduino sketch .ino, compiled by the compile service) and the
 * board's reset button while the circuit runs.
 */
import {
  BOARD_PARTS,
  MICROPYTHON,
  MAX_HEX_TEXT,
  boardById,
  formatDiagnostic,
  parseIntelHex,
  sketchOf,
  type CompileDiagnostic,
  type Part,
} from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import { InspectorRow, InspectorValue } from "@robosim/ui/components/inspector";
import { Code2, FileUp, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { setBoardProgram, useBoardProgram } from "./board-programs";
import { openSketch } from "./code/code-state";
import { useActiveProject } from "./studio-project";
import { compileSketch } from "./compile-client";
import { COMPILE_URL } from "./compile-service";
import { useSimController, useSimSelect } from "./studio-simulation";
import { useStudioStatus } from "./studio-status";

const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Longest sketch file sent to the compile service (its own limit, ADR 031 §3). */
const MAX_SKETCH_CHARS = 100_000;
/** Errors and warnings written to the Console per compile; the rest are counted. */
const MAX_LISTED = 8;
/** After this long without an answer the Console explains the wait: longer than a warm compile on
 * the free server (up to ≈ 10 s at 0.1 CPU), so it appears only when the server was asleep. */
const WAKE_NOTE_MS = 12_000;

/**
 * The name the compile service accepts (letters, digits, "_" and "-", then ".ino"): a downloaded
 * "Blink (1).ino" becomes "Blink__1_.ino". The Console still shows the name the person picked.
 */
export function sketchFileName(name: string): string {
  const stem = name
    .replace(/\.ino$/i, "")
    .replace(/[^A-Za-z0-9_-]/g, "_")
    .slice(0, 63);
  return `${/^[A-Za-z0-9]/.test(stem) ? stem : `s${stem}`.slice(0, 63)}.ino`;
}

export function BoardRows({ projectId, part }: { projectId: string; part: Part }) {
  const { post } = useStudioStatus();
  const controller = useSimController();
  const program = useBoardProgram(projectId, part.id);
  const { state } = useActiveProject();
  const has = (python: boolean) => !!state && !!sketchOf(state.project, part.id, python);
  const input = useRef<HTMLInputElement>(null);
  const compiling = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useSimSelect(
    (view) =>
      view.circuitProject === projectId &&
      !!view.snapshot?.circuit &&
      view.snapshot.state !== "stopped",
  );
  useEffect(() => () => compiling.current?.abort(), []);
  const board = boardById(BOARD_PARTS[part.type] ?? "");
  if (!board) return null;
  const flash = board.mcu.flashBytes;
  const fromFile = (part.props.program ?? "blink") === "file";
  /** The Pico runs Python too. */
  const python = board.mcu.emulator === "rp2040js";

  const install = (name: string, hex: string, note: string) => {
    const parsed = parseIntelHex(hex, flash, board.mcu.flashStart);
    if (!parsed.ok) {
      post("warning", `${part.name}: ${name} cannot be loaded. ${parsed.message}`);
      return;
    }
    setBoardProgram(projectId, part.id, { name, hex, bytes: parsed.image.end });
    post(
      "success",
      `${part.name}: ${name} ${note} (${kb(parsed.image.end)} of ${kb(flash)} flash).`,
    );
    controller.restart();
  };

  /** The compiler's lines in the Console, with the person's own file name. */
  const list = (
    level: "error" | "warning",
    items: readonly CompileDiagnostic[],
    sent: string,
    picked: string,
  ) => {
    for (const d of items.slice(0, MAX_LISTED)) {
      post(level, formatDiagnostic(d.file === sent ? { ...d, file: picked } : d));
    }
    if (items.length > MAX_LISTED) {
      post(
        level,
        `… and ${items.length - MAX_LISTED} more ${level === "error" ? "errors" : "warnings"}.`,
      );
    }
  };

  const compile = async (file: File) => {
    if (!COMPILE_URL) {
      post(
        "warning",
        "The compile service is not set up for this site, so sketches cannot be compiled here. Load a .hex file instead.",
      );
      return;
    }
    if (file.size > MAX_SKETCH_CHARS * 4) {
      post(
        "warning",
        `${part.name}: ${file.name} is too large for a sketch (over 100 000 characters).`,
      );
      return;
    }
    const content = await file.text();
    if (content.length > MAX_SKETCH_CHARS) {
      post(
        "warning",
        `${part.name}: ${file.name} is too large for a sketch (over 100 000 characters).`,
      );
      return;
    }
    const sent = sketchFileName(file.name);
    compiling.current?.abort();
    const abort = new AbortController();
    compiling.current = abort;
    setBusy(true);
    post("info", `${part.name}: compiling ${file.name}…`);
    const wake = setTimeout(
      () =>
        post(
          "info",
          "Still compiling. If the compile server was asleep (it sleeps when nobody uses it), waking it takes up to a minute.",
        ),
      WAKE_NOTE_MS,
    );
    try {
      const result = await compileSketch({
        url: COMPILE_URL,
        board: board.id,
        files: [{ name: sent, content }],
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      if (result.kind === "failed") {
        post("warning", `${part.name}: ${file.name} was not compiled. ${result.message}`);
        return;
      }
      if (result.kind === "errors") {
        const errors = result.diagnostics.filter((d) => d.severity === "error");
        const count = Math.max(errors.length, 1);
        post(
          "error",
          `${part.name}: ${file.name} has ${count} ${count === 1 ? "error" : "errors"}; the program was not changed.`,
        );
        list("error", errors, sent, file.name);
        return;
      }
      list(
        "warning",
        result.diagnostics.filter((d) => d.severity === "warning"),
        sent,
        file.name,
      );
      install(
        file.name,
        result.hex,
        result.cached
          ? "compiled from the compile cache"
          : `compiled in ${seconds(result.compileMs)}`,
      );
    } finally {
      clearTimeout(wake);
      if (compiling.current === abort) {
        compiling.current = null;
        setBusy(false);
      }
    }
  };

  const load = async (file: File) => {
    if (/\.ino$/i.test(file.name)) {
      await compile(file);
      return;
    }
    if (file.size > MAX_HEX_TEXT) {
      post("warning", `${part.name}: ${file.name} is too large for a program file (over 1 MB).`);
      return;
    }
    install(file.name, await file.text(), "loaded");
  };

  return (
    <>
      {fromFile ? (
        <>
          <InspectorRow
            label="Program file"
            hint="A compiled program (.hex) or an Arduino sketch (.ino), compiled on our compile server. Kept until the page is closed, not saved with the project: to keep a program, write it as the board's sketch in the Code panel."
          >
            <InspectorValue tone={program ? undefined : "muted"}>
              <span
                className="block truncate"
                title={program?.name}
                data-testid="board-program-file"
              >
                {program ? program.name : "None loaded"}
              </span>
            </InspectorValue>
          </InspectorRow>
          {program ? (
            <InspectorRow label="Flash used">
              <InspectorValue tone="muted">
                <span data-testid="board-program-size">
                  {kb(program.bytes)} of {kb(flash)}
                </span>
              </InspectorValue>
            </InspectorRow>
          ) : null}
          <InspectorRow label="Load a file">
            <span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => input.current?.click()}
                aria-label={`Load a program file or sketch for ${part.name}`}
                data-testid="board-program-load"
              >
                {busy ? (
                  <>
                    <LoaderCircle aria-hidden className="animate-spin" /> Compiling…
                  </>
                ) : (
                  <>
                    <FileUp aria-hidden /> Load .hex or .ino…
                  </>
                )}
              </Button>
              <input
                ref={input}
                type="file"
                accept=".hex,.ihx,.ino"
                hidden
                data-testid="board-program-input"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void load(file);
                }}
              />
            </span>
          </InspectorRow>
        </>
      ) : null}
      {python && part.props.program !== "sketch" ? (
        <InspectorRow
          label="Firmware"
          hint="The Python interpreter on the board: the official MicroPython release for the Pico."
        >
          <InspectorValue tone="muted">MicroPython {MICROPYTHON.version}</InspectorValue>
        </InspectorRow>
      ) : null}
      {python ? (
        <>
          <InspectorRow
            label="Python"
            hint="The Python files you write for this board in the Code panel. Saved with the project; Upload puts them on the board."
          >
            <Button
              size="sm"
              variant="outline"
              onClick={() => openSketch(projectId, part.id, "python")}
              data-testid="board-edit-python"
            >
              <Code2 aria-hidden /> {has(true) ? "Edit main.py" : "Write main.py"}
            </Button>
          </InspectorRow>
        </>
      ) : null}
      <InspectorRow
        label="Sketch"
        hint={
          python
            ? "An Arduino sketch (C++) for this board, instead of Python. Saved with the project; Upload compiles it and puts it on the board."
            : "The program you write for this board in the Code panel. Saved with the project; Upload puts it on the board."
        }
      >
        <Button
          size="sm"
          variant="outline"
          onClick={() => openSketch(projectId, part.id, "sketch")}
          data-testid="board-edit-sketch"
        >
          <Code2 aria-hidden /> {has(false) ? "Edit sketch" : "Write a sketch"}
        </Button>
      </InspectorRow>
      <InspectorRow
        label="Board"
        hint="Like the board's reset button: the program starts again, the circuit goes on."
      >
        <Button
          size="sm"
          variant="outline"
          disabled={!loaded}
          onClick={() => controller.resetBoard(part.id)}
        >
          <RotateCcw aria-hidden /> Reset board
        </Button>
      </InspectorRow>
    </>
  );
}
