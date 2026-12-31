/**
 * Golden traces (ADR 044): what the pins of a board did while a sketch ran, small enough to keep and
 * plain enough to review, and the comparison of a later run with it. The times are microseconds.
 */
import { screenPixel, type DeviceScreen } from "./devices/device";
import type { LogicRecording } from "./logic";

/**
 * Level changes of one pin, in order. A number is one change; `[first, a, b, count]` are `count` changes
 * that alternate at the distances a and b, as PWM and tones do.
 */
export type GoldenEdges = readonly (number | readonly [number, number, number, number])[];

export type GoldenTrace = {
  /** How long the sketch ran (s). */
  readonly seconds: number;
  /** Every pin that changed at all. Each begins LOW: one that is HIGH from the start changes at 0. */
  readonly pins: Readonly<Record<string, GoldenEdges>>;
  /** What it wrote to the serial port. */
  readonly serial: string;
  /**
   * What a display showed at some moments. The bits of the I2C and SPI ports are not on the pins (ADR 040
   * §4); a wrong one is seen here.
   */
  readonly screens?: readonly GoldenScreen[];
};

export type GoldenScreen = { readonly at: number; readonly rows: readonly string[] };

/**
 * How far a change may be from the recording. The emulator repeats itself to the cycle; a new version of
 * the compiler may move an instruction, and that is no fault of the sketch. A wrong delay is far more.
 */
export const GOLDEN_TOLERANCE_US = 20;
/** Changes that belong to one rhythm may be this far from it: an interrupt starts a few cycles late. */
const RHYTHM_US = 1;
/** Shorter rows are written one by one. */
const SHORTEST_ROW = 8;
/** Differences told per pin; more of them say nothing new. */
const MOST_TOLD = 3;

const round = (us: number) => Math.round(us * 1000) / 1000;

/** Rows of a rhythm in short form. */
export function packEdges(times: readonly number[]): GoldenEdges {
  const out: (number | [number, number, number, number])[] = [];
  let i = 0;
  while (i < times.length) {
    const first = times[i]!;
    const a = round((times[i + 1] ?? first) - first);
    const b = round((times[i + 2] ?? first) - (times[i + 1] ?? first));
    let n = 0;
    while (i + n < times.length) {
      const expected = first + Math.ceil(n / 2) * a + Math.floor(n / 2) * b;
      if (Math.abs(times[i + n]! - expected) > RHYTHM_US) break;
      n++;
    }
    if (n >= SHORTEST_ROW) {
      out.push([round(first), a, b, n]);
      i += n;
    } else {
      out.push(round(first));
      i++;
    }
  }
  return out;
}

export function unpackEdges(edges: GoldenEdges): number[] {
  return edges.flatMap((edge) => {
    if (typeof edge === "number") return [edge];
    const [first, a, b, count] = edge;
    return Array.from(
      { length: count },
      (_, n) => first + Math.ceil(n / 2) * a + Math.floor(n / 2) * b,
    );
  });
}

/**
 * A display as lines of text, to be read by people too: its characters, or its pixels, two rows of them in
 * a line of half blocks. Empty lines are kept, spaces at the end are not.
 */
export function screenRows(screen: DeviceScreen): string[] {
  if (screen.text) return screen.text.map((row) => row.trimEnd());
  return Array.from({ length: Math.ceil(screen.height / 2) }, (_, line) => {
    let row = "";
    for (let x = 0; x < screen.width; x++) {
      const upper = screenPixel(screen, x, 2 * line);
      const lower = 2 * line + 1 < screen.height && screenPixel(screen, x, 2 * line + 1);
      row += upper ? (lower ? "█" : "▀") : lower ? "▄" : " ";
    }
    return row.trimEnd();
  });
}

/** The recording as a golden trace, without the pins in `leave` (the serial port has its text). */
export function goldenTrace(
  recording: LogicRecording,
  serial: string,
  screens: readonly GoldenScreen[] = [],
  leave: readonly string[] = ["D0", "D1"],
): GoldenTrace {
  if (recording.gaps.length > 0) throw new Error("the recording has gaps: run for a shorter time");
  const pins: Record<string, GoldenEdges> = {};
  recording.pins.forEach((pin, i) => {
    const trace = recording.traces[i]!;
    if (trace.length === 0 || leave.includes(pin)) return;
    if (trace.changes !== trace.length)
      throw new Error(`${pin}: too many changes to keep them all`);
    const times = Array.from({ length: trace.length }, (_, k) => trace.time(k)! * 1e6);
    pins[pin] = packEdges(times);
  });
  const seconds = round(recording.until);
  return { seconds, pins, serial, ...(screens.length > 0 && { screens }) };
}

const ms = (us: number) => `${(us / 1000).toFixed(3)} ms`;

/** What differs from the golden trace, in sentences; none: they match. */
export function compareTraces(
  golden: GoldenTrace,
  actual: GoldenTrace,
  tolerance = GOLDEN_TOLERANCE_US,
): readonly string[] {
  const said: string[] = [];
  if (Math.abs(golden.seconds - actual.seconds) > 1e-3) {
    said.push(`ran for ${actual.seconds} s, the golden trace for ${golden.seconds} s`);
  }
  const names = [...new Set([...Object.keys(golden.pins), ...Object.keys(actual.pins)])].sort(
    (a, b) => a.localeCompare(b, "en", { numeric: true }),
  );
  for (const name of names) {
    const [was, is] = [golden.pins[name], actual.pins[name]];
    if (!is) {
      said.push(`${name} never changed; it should at ${ms(unpackEdges(was!)[0]!)}`);
      continue;
    }
    if (!was) {
      said.push(`${name} changed at ${ms(unpackEdges(is)[0]!)}; it should not at all`);
      continue;
    }
    const [expected, found] = [unpackEdges(was), unpackEdges(is)];
    const level = (i: number) => (i % 2 === 0 ? "HIGH" : "LOW");
    let told = 0;
    // A change just before the end of one run may be just after the end of the other.
    const end = Math.min(golden.seconds, actual.seconds) * 1e6 - tolerance;
    for (let i = 0; i < Math.max(expected.length, found.length) && told < MOST_TOLD; i++) {
      const [e, f] = [expected[i], found[i]];
      if (e !== undefined && f !== undefined && Math.abs(e - f) <= tolerance) continue;
      if ((e ?? end) >= end && (f ?? end) >= end) continue;
      told++;
      if (e === undefined) said.push(`${name} went ${level(i)} at ${ms(f!)}: one change too many`);
      else if (f === undefined) said.push(`${name} should go ${level(i)} at ${ms(e)}, and did not`);
      else {
        const late = f - e;
        said.push(
          `${name} went ${level(i)} at ${ms(f)}, ${ms(Math.abs(late))} too ${late > 0 ? "late" : "early"} (change ${i + 1} of ${expected.length})`,
        );
      }
    }
  }
  if (golden.serial !== actual.serial) {
    let at = 0;
    while (golden.serial[at] !== undefined && golden.serial[at] === actual.serial[at]) at++;
    const part = (text: string) => JSON.stringify(text.slice(Math.max(0, at - 10), at + 20));
    said.push(
      `wrote ${part(actual.serial)} instead of ${part(golden.serial)} (character ${at + 1})`,
    );
  }
  for (const { at, rows } of golden.screens ?? []) {
    const shown = actual.screens?.find((screen) => screen.at === at)?.rows ?? [];
    const line = Array.from({ length: Math.max(rows.length, shown.length) }).findIndex(
      (_, i) => rows[i] !== shown[i],
    );
    if (line < 0) continue;
    const quote = (row: string | undefined) =>
      row === undefined ? "nothing" : JSON.stringify(row);
    said.push(
      `the display at ${at} s shows ${quote(shown[line])} instead of ${quote(rows[line])} (line ${line + 1})`,
    );
  }
  return said;
}
