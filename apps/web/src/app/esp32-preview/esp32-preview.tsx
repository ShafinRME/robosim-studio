"use client";

import { formatDiagnostic, type CompileDiagnostic } from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@robosim/ui/components/select";
import { Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { startEsp32, type Esp32Run } from "@/sim/esp32-client";
import { CodeEditor, type EditorMark } from "../studio/code/code-editor";
import { flushCodeEdits } from "../studio/code/code-state";
import { compileEsp32Sketch } from "../studio/compile-client";
import { COMPILE_URL } from "../studio/compile-service";

const SKETCHES = [
  { id: "own", name: "Your own sketch" },
  { id: "hello", name: "Hello world" },
  { id: "endless", name: "Endless loop without delay()" },
  { id: "flood", name: "Printing without a pause" },
  { id: "crash", name: "A crash" },
] as const;
type SketchId = (typeof SKETCHES)[number]["id"];

const OWN_FILE = "sketch.ino";
const FIRST_SKETCH = `// The LED is on GPIO 2 of this board.
int count = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  count++;
  Serial.printf("blink %d\\n", count);
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`;

/** The newest text is kept; a browser gets slow with more. */
const MAX_TEXT = 20_000;
const NO_MARKS: readonly EditorMark[] = [];

type State = "stopped" | "compiling" | "running" | "error";
const STATE_NAMES: Readonly<Record<State, string>> = {
  stopped: "Stopped",
  compiling: "Compiling",
  running: "Running",
  error: "Ended",
};

const marksOf = (diagnostics: readonly CompileDiagnostic[]): EditorMark[] =>
  diagnostics.flatMap(({ file, line, column, severity, message }) =>
    file === OWN_FILE && line && severity !== "note"
      ? [{ line, column: column ?? 1, severity, message }]
      : [],
  );

/** A program, or why there is none. */
type Program =
  | { readonly program: Uint8Array; readonly marks: readonly EditorMark[] }
  | { readonly error: string; readonly marks: readonly EditorMark[] };

async function readyMade(sketch: SketchId, signal: AbortSignal): Promise<Program> {
  try {
    const response = await fetch(`/esp32/${sketch}.wasm`, { signal });
    if (!response.ok) throw new Error();
    return { program: new Uint8Array(await response.arrayBuffer()), marks: NO_MARKS };
  } catch {
    return { error: "The program could not be loaded.", marks: NO_MARKS };
  }
}

async function compiled(content: string, signal: AbortSignal): Promise<Program> {
  if (!COMPILE_URL) {
    return { error: "The compile service is not set up for this site.", marks: NO_MARKS };
  }
  const result = await compileEsp32Sketch({
    url: COMPILE_URL,
    files: [{ name: OWN_FILE, content }],
    signal,
  });
  if (result.kind === "failed") return { error: result.message, marks: NO_MARKS };
  const marks = marksOf(result.diagnostics);
  if (result.kind === "compiled") return { program: result.program, marks };
  const errors = result.diagnostics.filter((d) => d.severity === "error").map(formatDiagnostic);
  return { error: errors.join("\n") || result.log || "The sketch has errors.", marks };
}

export function Esp32Preview() {
  const [sketch, setSketch] = useState<SketchId>("own");
  const [source, setSource] = useState("");
  const [own, setOwn] = useState(FIRST_SKETCH);
  const [marks, setMarks] = useState(NO_MARKS);
  const [state, setState] = useState<State>("stopped");
  const [text, setText] = useState("");
  const [timeUs, setTimeUs] = useState(0);
  const [led, setLed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** What is in the editor, also before the next drawing of this page. */
  const ownText = useRef(FIRST_SKETCH);
  const run = useRef<Esp32Run | null>(null);
  /** Ends what the last start began: a program that arrives after Stop is not started any more. */
  const attempt = useRef<AbortController | null>(null);
  const output = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (sketch === "own") return;
    const request = new AbortController();
    fetch(`/esp32/${sketch}.ino`, { signal: request.signal })
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error())))
      .then(setSource)
      .catch(() => {
        if (!request.signal.aborted) setSource("// The sketch could not be loaded.");
      });
    return () => request.abort();
  }, [sketch]);

  useEffect(
    () => () => {
      attempt.current?.abort();
      run.current?.stop();
    },
    [],
  );

  useEffect(() => {
    output.current?.scrollTo({ top: output.current.scrollHeight });
  }, [text]);

  const stop = () => {
    attempt.current?.abort();
    run.current?.stop();
    run.current = null;
    setLed(0);
    setState("stopped");
  };

  const start = async () => {
    stop();
    const mine = new AbortController();
    attempt.current = mine;
    flushCodeEdits();
    setState(sketch === "own" ? "compiling" : "running");
    setText("");
    setTimeUs(0);
    setError(null);
    setMarks(NO_MARKS);
    const fail = (message: string) => {
      setError(message);
      setLed(0);
      setState("error");
    };
    const got = await (sketch === "own"
      ? compiled(ownText.current, mine.signal)
      : readyMade(sketch, mine.signal));
    if (mine.signal.aborted) return;
    setMarks(got.marks);
    if ("error" in got) {
      fail(got.error);
      return;
    }
    setState("running");
    run.current = startEsp32(got.program, (report) => {
      if (report.text) setText((before) => (before + report.text).slice(-MAX_TEXT));
      setTimeUs(report.timeUs);
      setLed(report.led);
      if (report.error !== null) fail(report.error);
    });
  };

  const busy = state === "running" || state === "compiling";
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={sketch}
          onValueChange={(value) => {
            stop();
            setError(null);
            setSketch(value as SketchId);
          }}
        >
          <SelectTrigger className="w-64" aria-label="Sketch">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SKETCHES.map(({ id, name }) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {busy ? (
          <Button variant="secondary" onClick={stop}>
            <Square /> Stop
          </Button>
        ) : (
          <Button onClick={() => void start()}>
            <Play /> Run
          </Button>
        )}
        <span className="font-mono text-sm text-muted-foreground" data-testid="esp32-status">
          {STATE_NAMES[state]} · {(timeUs / 1e6).toFixed(1)} s
        </span>
        <span className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          LED on GPIO 2
          <span
            role="img"
            aria-label={`LED on GPIO 2: ${led >= 0.5 ? "on" : "off"}`}
            className="relative size-4 rounded-full border border-border bg-surface-2"
          >
            {/* The LED of this board is blue, as on most of them. */}
            <span
              className="absolute inset-0 rounded-full bg-[#3b82f6] shadow-[0_0_12px_3px_#3b82f6]"
              style={{ opacity: led }}
            />
          </span>
        </span>
      </div>
      {error !== null && (
        <p
          role="alert"
          className="rounded-md border border-danger px-4 py-3 text-sm whitespace-pre-line text-danger"
        >
          {error}
        </p>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="sketch-title" className="flex min-w-0 flex-col gap-2">
          <h2 id="sketch-title" className="text-sm font-semibold">
            Sketch
          </h2>
          {sketch === "own" ? (
            <div className="h-96 overflow-hidden rounded-lg bg-surface-1 shadow-panel">
              <CodeEditor
                docKey={`esp32-preview\u0000${OWN_FILE}`}
                text={own}
                onCommit={(_, now) => {
                  ownText.current = now;
                  setOwn(now);
                }}
                label="Your own ESP32 sketch"
                marks={marks}
              />
            </div>
          ) : (
            <pre
              tabIndex={0}
              className="h-96 overflow-auto rounded-lg bg-surface-1 p-4 font-mono text-xs shadow-panel"
            >
              {source}
            </pre>
          )}
        </section>
        <section aria-labelledby="serial-title" className="flex min-w-0 flex-col gap-2">
          <h2 id="serial-title" className="text-sm font-semibold">
            Serial
          </h2>
          <pre
            ref={output}
            tabIndex={0}
            data-testid="esp32-serial"
            className="h-96 overflow-auto rounded-lg bg-surface-1 p-4 font-mono text-xs shadow-panel"
          >
            {text}
          </pre>
        </section>
      </div>
    </>
  );
}
