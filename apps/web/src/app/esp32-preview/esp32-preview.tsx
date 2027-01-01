"use client";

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

const SKETCHES = [
  { id: "hello", name: "Hello world" },
  { id: "endless", name: "Endless loop without delay()" },
  { id: "flood", name: "Printing without a pause" },
  { id: "crash", name: "A crash" },
] as const;
type SketchId = (typeof SKETCHES)[number]["id"];

/** The newest text is kept; a browser gets slow with more. */
const MAX_TEXT = 20_000;

type State = "stopped" | "running" | "error";

export function Esp32Preview() {
  const [sketch, setSketch] = useState<SketchId>("hello");
  const [source, setSource] = useState("");
  const [state, setState] = useState<State>("stopped");
  const [text, setText] = useState("");
  const [timeUs, setTimeUs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const run = useRef<Esp32Run | null>(null);
  /** Counts the starts, so that a program that arrives after Stop is not started any more. */
  const attempt = useRef(0);
  const output = useRef<HTMLPreElement>(null);

  useEffect(() => {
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
      attempt.current++;
      run.current?.stop();
    },
    [],
  );

  useEffect(() => {
    output.current?.scrollTo({ top: output.current.scrollHeight });
  }, [text]);

  const stop = () => {
    attempt.current++;
    run.current?.stop();
    run.current = null;
    setState("stopped");
  };

  const start = async () => {
    stop();
    const mine = attempt.current;
    setState("running");
    setText("");
    setTimeUs(0);
    setError(null);
    const fail = (message: string) => {
      setError(message);
      setState("error");
    };
    let program: Uint8Array;
    try {
      const response = await fetch(`/esp32/${sketch}.wasm`);
      if (!response.ok) throw new Error();
      program = new Uint8Array(await response.arrayBuffer());
    } catch {
      if (mine === attempt.current) fail("The program could not be loaded.");
      return;
    }
    if (mine !== attempt.current) return;
    run.current = startEsp32(program, (report) => {
      if (report.text) setText((before) => (before + report.text).slice(-MAX_TEXT));
      setTimeUs(report.timeUs);
      if (report.error !== null) fail(report.error);
    });
  };

  const running = state === "running";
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
        {running ? (
          <Button variant="secondary" onClick={stop}>
            <Square /> Stop
          </Button>
        ) : (
          <Button onClick={() => void start()}>
            <Play /> Run
          </Button>
        )}
        <span className="font-mono text-sm text-muted-foreground" data-testid="esp32-status">
          {running ? "Running" : state === "error" ? "Ended" : "Stopped"} ·{" "}
          {(timeUs / 1e6).toFixed(1)} s
        </span>
      </div>
      {error !== null && (
        <p role="alert" className="rounded-md border border-danger px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="sketch-title" className="flex flex-col gap-2">
          <h2 id="sketch-title" className="text-sm font-semibold">
            Sketch
          </h2>
          <pre
            tabIndex={0}
            className="h-96 overflow-auto rounded-lg bg-surface-1 p-4 font-mono text-xs shadow-panel"
          >
            {source}
          </pre>
        </section>
        <section aria-labelledby="serial-title" className="flex flex-col gap-2">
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
