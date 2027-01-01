/// <reference lib="webworker" />
/**
 * Runs one compiled ESP32 sketch (ADR 045 §5). The sketch may come from a stranger: it reaches only what
 * `Esp32Chip` hands it, and whoever started this worker ends it when no report comes any more.
 */
import { ChipError, Esp32Chip } from "@robosim/core";
import type { Esp32Report, Esp32Request } from "./esp32-protocol";
import { PinShare } from "./pin-share";

const FRAME_MS = 16;
/** Computing time for each frame; the rest stays free, so the computer does not run hot. */
const BUSY_MS = 12;
const STEP_US = 1_000;
/** The board's own LED. */
const LED_PIN = 2;
/** Later than this, simulated time does not try to catch up (the computer slept, or is too slow). */
const MAX_LAG_US = 100_000;

function start(program: Uint8Array): void {
  const decoder = new TextDecoder();
  const led = new PinShare();
  let text = "";
  const report = (timeUs: number, error: string | null) => {
    postMessage({ text, timeUs, led: led.take(timeUs), error } satisfies Esp32Report);
    text = "";
  };

  let chip: Esp32Chip;
  try {
    chip = new Esp32Chip(program, {
      onSerial: (bytes) => (text += decoder.decode(bytes, { stream: true })),
      onPin: (pin, level, timeUs) => {
        if (pin === LED_PIN) led.set(level, timeUs);
      },
    });
  } catch (error) {
    report(0, describe(error));
    return;
  }

  let last = performance.now();
  let target = 0;
  const frame = () => {
    const begin = performance.now();
    target = Math.min(target + (begin - last) * 1000, chip.timeUs + MAX_LAG_US);
    last = begin;
    try {
      while (chip.timeUs < target && performance.now() - begin < BUSY_MS) {
        chip.runUntil(Math.min(target, chip.timeUs + STEP_US));
      }
    } catch (error) {
      report(chip.timeUs, describe(error));
      return;
    }
    report(chip.timeUs, null);
    setTimeout(frame, Math.max(0, FRAME_MS - (performance.now() - begin)));
  };
  frame();
}

function describe(error: unknown): string {
  return error instanceof ChipError ? error.message : "The sketch could not be run.";
}

self.onmessage = ({ data, origin }: MessageEvent<Esp32Request>) => {
  // Only the page that started this worker can reach it, and its messages carry no origin.
  if (origin !== "" && origin !== self.location.origin) return;
  self.onmessage = null; // one worker, one sketch
  if (data.type === "start" && data.program instanceof Uint8Array) start(data.program);
};
