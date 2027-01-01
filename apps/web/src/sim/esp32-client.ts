"use client";

/** Starts a compiled ESP32 sketch in a worker of its own and watches over it (ADR 045 §5). */
import type { Esp32Report, Esp32Request } from "./esp32-protocol";

/** The worker reports about 60 times a second. After this many checks without one, it is ended. */
const CHECK_MS = 1_000;
const MISSED_CHECKS = 3;

export type Esp32Run = {
  /** Ends the sketch at once, whatever it is doing. */
  stop(): void;
};

export function startEsp32(
  program: Uint8Array,
  onReport: (report: Esp32Report) => void,
  startWorker: () => Worker = () =>
    new Worker(new URL("./esp32-worker.ts", import.meta.url), {
      type: "module",
      name: "robosim-esp32",
    }),
): Esp32Run {
  const worker = startWorker();
  let timeUs = 0;
  let missed = 0;

  const stop = () => {
    clearInterval(watchdog);
    worker.onmessage = null;
    worker.onerror = null;
    worker.terminate();
  };
  const fail = (error: string) => {
    stop();
    onReport({ text: "", timeUs, led: 0, error });
  };
  // Counted in checks, not in time: after the computer slept, the worker gets its chance to report.
  const watchdog = setInterval(() => {
    if (++missed >= MISSED_CHECKS) fail("The sketch did not answer any more and was stopped.");
  }, CHECK_MS);

  worker.onmessage = ({ data }: MessageEvent<Esp32Report>) => {
    missed = 0;
    timeUs = data.timeUs;
    if (data.error !== null) stop();
    onReport(data);
  };
  worker.onerror = () => fail("The virtual ESP32 could not be started.");
  worker.postMessage({ type: "start", program } satisfies Esp32Request);
  return { stop };
}
