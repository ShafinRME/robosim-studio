/**
 * What an oscilloscope screen shows (ADR 016), as pure functions: where the sweep starts (the
 * trigger), and the points of each trace thinned to the screen's width. The studio calls these about
 * 30 times a second on the recorded samples; tests call them directly.
 *
 * Screen: 10 divisions across, the trigger point 1 division from the left (so the edge and what
 * follows are both visible), 8 divisions up.
 */
export const SWEEP_DIVISIONS = 10;
export const PRE_TRIGGER_DIVISIONS = 1;

export type TriggerSlope = "rising" | "falling";
export type TriggerMode = "auto" | "normal" | "single";

/** Search state kept between `sweepStart` calls (see there). */
export interface TriggerMemo {
  first: number;
  searchedTo: number;
  edge: number | null;
}

export const newTriggerMemo = (): TriggerMemo => ({ first: NaN, searchedTo: NaN, edge: null });

/** Index of the first sample at or after `time` (binary search over ascending times). */
export function indexAtOrAfter(times: ArrayLike<number>, time: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] as number) < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The latest time in [from, to] where `values` pass through `level` on the given slope (linear
 * interpolation between samples), or null. Rising: from at-or-below the level to above it.
 */
export function triggerTime(
  times: ArrayLike<number>,
  values: ArrayLike<number>,
  level: number,
  slope: TriggerSlope,
  from: number,
  to: number,
): number | null {
  const first = Math.max(1, indexAtOrAfter(times, from));
  for (let i = Math.min(times.length - 1, indexAtOrAfter(times, to)); i >= first; i--) {
    const a = values[i - 1] as number;
    const b = values[i] as number;
    const crosses = slope === "rising" ? a <= level && b > level : a >= level && b < level;
    if (!crosses) continue;
    const t0 = times[i - 1] as number;
    const t1 = times[i] as number;
    const t = t0 + ((level - a) / (b - a)) * (t1 - t0);
    if (t >= from && t <= to) return t;
  }
  return null;
}

/**
 * Start time of the sweep. With a trigger, the latest edge that still has a full sweep after it
 * (or the latest edge at all while the run is younger than a sweep); without one, Auto free-runs
 * (the newest sweep, or from t = 0 while the first one fills) and Normal waits (null: keep showing
 * the last sweep). Single is Normal that the studio freezes after the first sweep.
 */
export function sweepStart(
  times: ArrayLike<number>,
  trigger: ArrayLike<number>,
  options: {
    readonly timePerDiv: number;
    readonly level: number;
    readonly slope: TriggerSlope;
    readonly mode: TriggerMode;
    /**
     * Trigger hysteresis (V): the signal must pass the level by this much, as on a real scope, so
     * noise or a start a hair above the level (a solver's 5 nV at t = 0) does not hide the edge.
     */
    readonly hysteresis?: number;
  },
  /**
   * Remembered between calls on a growing recording (the studio's ~60 redraws a second): where
   * the search got to and the latest edge found, so each call only looks at the new samples
   * instead of the whole recording. Reset it when the recording or the settings change.
   */
  memo?: TriggerMemo,
): { start: number; triggered: boolean } | null {
  if (times.length === 0) return null;
  const div = options.timePerDiv;
  const first = times[0] as number;
  const last = times[times.length - 1] as number;
  const sweep = SWEEP_DIVISIONS * div;
  const after = (SWEEP_DIVISIONS - PRE_TRIGGER_DIVISIONS) * div;
  const band = Math.abs(options.hysteresis ?? 0);
  const level = options.slope === "rising" ? options.level + band : options.level - band;
  // An edge with a complete sweep after it; while the run is younger than one sweep, any edge.
  const latestComplete = last - after;
  let edge: number | null = null;
  if (latestComplete >= first) {
    const reusable = memo && memo.first === first && memo.searchedTo <= latestComplete;
    const from = reusable ? Math.max(first, memo.searchedTo - 2 * div) : first;
    edge = triggerTime(times, trigger, level, options.slope, from, latestComplete);
    if (reusable && edge === null) edge = memo.edge;
    if (memo) {
      memo.first = first;
      memo.searchedTo = latestComplete;
      memo.edge = edge;
    }
  }
  const young = last - first < sweep;
  const early = young ? triggerTime(times, trigger, level, options.slope, first, last) : null;
  const found = edge ?? early;
  if (found !== null) return { start: found - PRE_TRIGGER_DIVISIONS * div, triggered: true };
  if (options.mode !== "auto") return null;
  return { start: young ? first : last - sweep, triggered: false };
}

/**
 * Points of several traces sampled at the same times, between `start` and `end`, thinned for a
 * screen `columns` wide: in each column the samples where any trace is lowest or highest are kept
 * (in time order, shared by all traces, as a chart with one time axis needs). The samples just
 * outside the window are kept too, so lines run to the screen's edges. `x` is the time after
 * `start` (s).
 */
export function thinTraces(
  times: ArrayLike<number>,
  traces: readonly ArrayLike<number>[],
  start: number,
  end: number,
  columns: number,
): { x: number[]; ys: number[][] } {
  const x: number[] = [];
  const ys: number[][] = traces.map(() => []);
  if (times.length === 0 || !(end > start)) return { x, ys };
  const from = Math.max(0, indexAtOrAfter(times, start) - 1);
  const to = Math.min(times.length - 1, indexAtOrAfter(times, end));
  const keep = (i: number) => {
    x.push((times[i] as number) - start);
    traces.forEach((trace, t) => (ys[t] as number[]).push(trace[i] as number));
  };
  if (to - from + 1 <= 2 * columns) {
    for (let i = from; i <= to; i++) keep(i);
    return { x, ys };
  }
  const width = (end - start) / columns;
  let i = from;
  for (let column = -1; column <= columns && i <= to; column++) {
    const limit = start + (column + 1) * width;
    const picked = new Set<number>();
    const lows = traces.map(() => i);
    const highs = traces.map(() => i);
    const begin = i;
    while (i <= to && ((times[i] as number) < limit || column === columns)) {
      traces.forEach((trace, t) => {
        if ((trace[i] as number) < (trace[lows[t] as number] as number)) lows[t] = i;
        if ((trace[i] as number) > (trace[highs[t] as number] as number)) highs[t] = i;
      });
      i++;
    }
    if (i === begin) continue; // no sample in this column
    picked.add(begin);
    for (const k of [...lows, ...highs]) picked.add(k);
    for (const k of [...picked].sort((a, b) => a - b)) keep(k);
  }
  return { x, ys };
}

/** One trace thinned for the screen (see `thinTraces`). */
export function thinTrace(
  times: ArrayLike<number>,
  values: ArrayLike<number>,
  start: number,
  end: number,
  columns: number,
): { x: number[]; y: number[] } {
  const { x, ys } = thinTraces(times, [values], start, end, columns);
  return { x, y: ys[0] ?? [] };
}
