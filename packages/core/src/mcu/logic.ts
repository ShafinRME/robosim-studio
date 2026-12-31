/**
 * What a logic analyzer keeps and measures (ADR 040): the level of every I/O pin of a board over
 * time, as the chip sees it (what `digitalRead` would give). A pin has two levels, so its history is
 * a level and the times it changed. Pure: the studio appends what the simulation recorded
 * (`Cosim.takePins`) and draws from here.
 */
import type { PinMode } from "./electrical";

/** Level changes kept for one pin; the oldest go first. PWM at 980 Hz: 25 s. */
export const MAX_PIN_EDGES = 50_000;
/** Stretches without recording kept (the simulation dropped edges); older ones are forgotten. */
const MAX_GAPS = 64;

/** Pin modes as letters, one per pin, in `PinChunk.modes`. */
const MODE_LETTERS: Readonly<Record<PinMode, string>> = {
  input: "i",
  "input-pullup": "p",
  "input-pulldown": "d",
  "output-low": "l",
  "output-high": "h",
};
const MODES = new Map(Object.entries(MODE_LETTERS).map(([mode, k]) => [k, mode as PinMode]));
export const modeLetter = (mode: PinMode): string => MODE_LETTERS[mode];

/** What the pins of one board did since the last chunk. Pins are numbered as `ioPinsOf(board)`. */
export type PinChunk = {
  readonly part: string;
  /** The board's time (s) at the end of the chunk. */
  readonly until: number;
  /** Every pin's level at the beginning of the chunk, "0" or "1". */
  readonly start: string;
  /** Level changes in time order: which pin, and when (s). */
  readonly pins: readonly number[];
  readonly times: readonly number[];
  /** Every pin's mode at the end, one letter each (`modeLetter`). */
  readonly modes: string;
  /** From here (s) on changes were too many to keep; null when all are there. */
  readonly lostFrom: number | null;
};

/** One pin's level over time. */
export class PinTrace {
  private times: number[] = [];
  private base = false;
  /** The level is known from here on (s): the start, or where older changes were dropped. */
  from = 0;

  /** Changes seen in all, dropped ones too. */
  changes = 0;

  get length(): number {
    return this.times.length;
  }

  /** The present level. */
  get level(): boolean {
    return this.base !== (this.times.length % 2 === 1);
  }

  /** The pin changed its level at `time`. */
  toggle(time: number): void {
    this.times.push(time);
    this.changes++;
    // A quarter more, so that the array is not moved for every change.
    if (this.times.length <= MAX_PIN_EDGES * 1.25) return;
    const drop = this.times.length - MAX_PIN_EDGES;
    if (drop % 2) this.base = !this.base;
    this.from = this.times[drop - 1]!;
    this.times.splice(0, drop);
  }

  time(index: number): number | undefined {
    return this.times[index];
  }

  /** Index of the first change after `time`, looking from `low` on. */
  after(time: number, low = 0): number {
    let high = this.times.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.times[middle]! <= time) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  /** The level just before change `index`. */
  before(index: number): boolean {
    return this.base !== (index % 2 === 1);
  }

  levelAt(time: number): boolean {
    return this.before(this.after(time));
  }
}

/** The recording of one board since Run. */
export class LogicRecording {
  readonly traces: readonly PinTrace[];
  modes: readonly PinMode[];
  /** Recorded up to here (s). */
  until = 0;
  readonly gaps: { from: number; to: number }[] = [];

  constructor(readonly pins: readonly string[]) {
    this.traces = pins.map(() => new PinTrace());
    this.modes = pins.map(() => "input");
  }

  append(chunk: PinChunk): void {
    const begin = this.until;
    // After lost changes a pin may start on the other level.
    this.traces.forEach((trace, i) => {
      if ((chunk.start[i] === "1") !== trace.level) trace.toggle(begin);
    });
    chunk.pins.forEach((pin, k) => this.traces[pin]?.toggle(chunk.times[k]!));
    if (chunk.lostFrom !== null) {
      const last = this.gaps.at(-1);
      if (last && last.to >= chunk.lostFrom) last.to = chunk.until;
      else this.gaps.push({ from: chunk.lostFrom, to: chunk.until });
      if (this.gaps.length > MAX_GAPS) this.gaps.shift();
    }
    this.modes = [...chunk.modes].map((letter) => MODES.get(letter) ?? "input");
    this.until = Math.max(this.until, chunk.until);
  }
}

/** A stretch of the picture: LOW, HIGH, or changes closer together than a pixel. */
export type Stretch = {
  readonly x0: number;
  readonly x1: number;
  readonly kind: "low" | "high" | "busy";
};

/**
 * A pin between `from` and `to` (s) on `width` pixels, left to right without holes. The work grows
 * with the width, not with the number of changes.
 */
export function stretches(trace: PinTrace, from: number, to: number, width: number): Stretch[] {
  const out: Stretch[] = [];
  const add = (x0: number, x1: number, kind: Stretch["kind"]) => {
    const last = out.at(-1);
    if (x1 <= x0) return;
    if (last?.kind === kind) out[out.length - 1] = { ...last, x1 };
    else out.push({ x0, x1, kind });
  };
  const perPixel = (to - from) / width;
  if (!(perPixel > 0)) return out;
  let x = 0;
  let index = trace.after(from);
  while (x < width) {
    const kind = trace.before(index) ? "high" : "low";
    const next = trace.time(index);
    const at = next === undefined ? Infinity : (next - from) / perPixel;
    if (at >= width) {
      add(x, width, kind);
      break;
    }
    const column = Math.max(x, Math.floor(at));
    const end = trace.after(from + (column + 1) * perPixel, index);
    if (end - index <= 1) {
      add(x, at, kind);
      x = Math.max(x, at);
      index++;
    } else {
      add(x, column, kind);
      add(column, Math.min(width, column + 1), "busy");
      x = column + 1;
      index = end;
    }
  }
  return out;
}

/** The pulse (HIGH or LOW) at a moment, and the period it belongs to. */
export type Pulse = {
  readonly level: boolean;
  /** Where it begins and ends (s); null where the recording does not say. */
  readonly start: number | null;
  readonly end: number | null;
  /** From the rising edge before it (or its own) to the next one (s). */
  readonly period: number | null;
  /** HIGH part of that period, 0…1. */
  readonly duty: number | null;
};

export function pulseAt(trace: PinTrace, time: number): Pulse {
  const next = trace.after(time);
  const level = trace.before(next);
  const start = trace.time(next - 1) ?? null;
  const end = trace.time(next) ?? null;
  // Rising, falling, rising: from the pulse's own start when it is HIGH, from the pulse before else.
  const first = level ? next - 1 : next - 2;
  const [rise, fall, again] = [trace.time(first), trace.time(first + 1), trace.time(first + 2)];
  const whole = rise !== undefined && fall !== undefined && again !== undefined && again > rise;
  return {
    level,
    start,
    end,
    period: whole ? again - rise : null,
    duty: whole ? (fall - rise) / (again - rise) : null,
  };
}

/** A repeating signal between two moments, averaged over its whole periods there. */
export type Measurement = {
  readonly frequency: number;
  /** HIGH share, 0…1. */
  readonly duty: number;
  /** Mean HIGH time (s). */
  readonly high: number;
  /** Whole periods measured. */
  readonly periods: number;
};

/** Frequency and duty between `from` and `to`; null with less than one whole period. */
export function measure(trace: PinTrace, from: number, to: number): Measurement | null {
  let first = trace.after(from);
  if (trace.before(first)) first++; // it falls: the next one rises
  let last = trace.after(to) - 1;
  if (last >= 0 && trace.before(last)) last--;
  const periods = (last - first) / 2;
  const begin = trace.time(first);
  const end = trace.time(last);
  if (!(periods >= 1) || begin === undefined || end === undefined || end <= begin) return null;
  let high = 0;
  for (let i = first; i < last; i += 2) high += trace.time(i + 1)! - trace.time(i)!;
  return {
    frequency: periods / (end - begin),
    duty: high / (end - begin),
    high: high / periods,
    periods,
  };
}

/** The level change nearest to `time`, if it is at most `within` (s) away. */
export function nearestEdge(trace: PinTrace, time: number, within: number): number | null {
  const next = trace.after(time);
  const near = [trace.time(next - 1), trace.time(next)]
    .filter((t): t is number => t !== undefined && Math.abs(t - time) <= within)
    .sort((a, b) => Math.abs(a - time) - Math.abs(b - time));
  return near[0] ?? null;
}
