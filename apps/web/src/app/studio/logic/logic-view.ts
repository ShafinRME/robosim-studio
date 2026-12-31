/**
 * The Logic Analyzer's view of time (ADR 040 §3): which stretch is on screen, zooming and moving it,
 * the ticks of its axis, and the words of its readouts. Pure, so it is tested without a browser.
 */
import {
  type LogicRecording,
  formatSI,
  measure,
  pulseAt,
  type Measurement,
  type PinMode,
  type PinTrace,
} from "@robosim/core";

/** Shortest and longest stretch on screen (s). */
export const MIN_SPAN = 2e-6;
export const MAX_SPAN = 120;
export const DEFAULT_SPAN = 0.02;

/** `right`: the time at the right edge (s), or null to follow the present. */
export type View = { readonly span: number; readonly right: number | null };

const clampSpan = (span: number) => Math.min(MAX_SPAN, Math.max(MIN_SPAN, span));

/** Following the present leaves this share free on the right, so that its last change is seen. */
const MARGIN = 0.04;
const latest = (span: number, until: number) => Math.max(until + MARGIN * span, span);

/** What is on screen. A recording shorter than the view begins at the left edge. */
export function windowOf(view: View, until: number): { from: number; to: number } {
  const to = view.right === null ? latest(view.span, until) : Math.max(view.right, view.span);
  return { from: to - view.span, to };
}

/** Zooms by `factor` (< 1: closer) with the time at `at` (0…1 across) staying where it is. */
export function zoomed(view: View, factor: number, at: number, until: number): View {
  const span = clampSpan(view.span * factor);
  if (view.right === null) return { span, right: null };
  const { from } = windowOf(view, until);
  const still = from + at * view.span;
  return { span, right: Math.max(span, still + (1 - at) * span) };
}

/** Moves the view by `seconds` (> 0: later) and holds it there. */
export function moved(view: View, seconds: number, until: number): View {
  const { to } = windowOf(view, until);
  const right = Math.min(latest(view.span, until), Math.max(view.span, to + seconds));
  return { span: view.span, right };
}

/** The distance between ticks: 1, 2 or 5 × 10ⁿ s, at least `minPixels` apart. */
export function tickStep(span: number, width: number, minPixels = 90): number {
  const least = (span / Math.max(1, width)) * minPixels;
  const power = 10 ** Math.floor(Math.log10(least));
  return power * ([1, 2, 5, 10].find((m) => m * power >= least * (1 - 1e-9)) ?? 10);
}

/** A time with as many digits as the step needs to tell it from its neighbour ("1.2345 s"). */
export function timeLabel(time: number, step: number): string {
  if (Math.abs(time) < step / 1000) return "0 s";
  const digits = Math.ceil(Math.log10(Math.abs(time) / step) - 1e-9) + 1;
  return formatSI(time, "s", Math.min(12, Math.max(3, digits)));
}

const percent = (share: number) => `${Number((share * 100).toPrecision(3))} %`;

/** "490 Hz · 25.1 %" of a repeating signal. */
export const measurementText = (m: Measurement): string =>
  `${formatSI(m.frequency, "Hz", 4)} · ${percent(m.duty)}`;

/** What is under the pointer: "D9 HIGH for 512 µs · period 2.04 ms · 490.2 Hz · 25.1 % HIGH". */
export function pulseText(pin: string, trace: PinTrace, time: number): string {
  const { level, start, end, period, duty } = pulseAt(trace, time);
  const parts = [
    `${pin} ${level ? "HIGH" : "LOW"}${start !== null && end !== null ? ` for ${formatSI(end - start, "s", 3)}` : ""}`,
  ];
  if (period !== null && duty !== null) {
    parts.push(
      `period ${formatSI(period, "s", 3)}`,
      formatSI(1 / period, "Hz", 4),
      `${percent(duty)} HIGH`,
    );
  }
  return parts.join(" · ");
}

/** The two cursors: where they are, and the time between them as a frequency too. */
export function cursorText(a: number | null, b: number | null, span: number): string {
  const step = span / 1000;
  if (a !== null && b !== null) {
    const apart = Math.abs(b - a);
    return apart === 0
      ? `A = B = ${timeLabel(a, step)}`
      : `A–B ${formatSI(apart, "s", 4)} · ${formatSI(1 / apart, "Hz", 4)}`;
  }
  if (a !== null) return `A at ${timeLabel(a, step)} · Shift+click places B`;
  if (b !== null) return `B at ${timeLabel(b, step)} · click places A`;
  return "";
}

const IDLE: ReadonlySet<PinMode> = new Set(["input", "input-pulldown"]);

/** "D9 went HIGH at 1.234567 s": where a step to the next change stopped. */
export const changeText = (change: { pin: string; level: boolean; time: number }): string =>
  `${change.pin} went ${change.level ? "HIGH" : "LOW"} at ${timeLabel(change.time, 1e-5)}`;

/**
 * The pins worth a line: those the program drives or pulls up, and those that changed. Pulled down is
 * no sign of use: every pin of a Pico is, from its reset on.
 */
export function pinsInUse(recording: LogicRecording | null): string[] {
  if (!recording) return [];
  return recording.pins.filter(
    (_, i) => !IDLE.has(recording.modes[i] ?? "input") || recording.traces[i]!.changes > 0,
  );
}

/** What a pin's row says on its right, over the stretch on screen. */
export function rowText(
  trace: PinTrace,
  from: number,
  to: number,
): { readonly text: string; readonly measured: boolean } {
  const found = measure(trace, from, to);
  if (found) return { text: measurementText(found), measured: true };
  const edges = trace.after(to) - trace.after(from);
  if (edges > 0) return { text: `${edges} ${edges === 1 ? "change" : "changes"}`, measured: false };
  return { text: trace.levelAt(to) ? "HIGH" : "LOW", measured: false };
}
