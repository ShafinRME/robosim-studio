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
  },
): { start: number; triggered: boolean } | null {
  if (times.length === 0) return null;
  const div = options.timePerDiv;
  const first = times[0] as number;
  const last = times[times.length - 1] as number;
  const sweep = SWEEP_DIVISIONS * div;
  const after = (SWEEP_DIVISIONS - PRE_TRIGGER_DIVISIONS) * div;
  // An edge with a complete sweep after it; while the run is younger than one sweep, any edge.
  const latestComplete = last - after;
  const edge =
    latestComplete >= first
      ? triggerTime(times, trigger, options.level, options.slope, first, latestComplete)
      : null;
  const young = last - first < sweep;
  const early = young
    ? triggerTime(times, trigger, options.level, options.slope, first, last)
    : null;
  const found = edge ?? early;
  if (found !== null) return { start: found - PRE_TRIGGER_DIVISIONS * div, triggered: true };
  if (options.mode !== "auto") return null;
  return { start: young ? first : last - sweep, triggered: false };
}

/**
 * Points of one trace between `start` and `end`, thinned to at most two per screen column (the
 * lowest and highest value in it, in time order), plus the samples just outside so the line runs
 * to the screen's edges. `x` is the time after `start` (s).
 */
export function thinTrace(
  times: ArrayLike<number>,
  values: ArrayLike<number>,
  start: number,
  end: number,
  columns: number,
): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  if (times.length === 0 || !(end > start)) return { x, y };
  const from = Math.max(0, indexAtOrAfter(times, start) - 1);
  const to = Math.min(times.length - 1, indexAtOrAfter(times, end));
  const count = to - from + 1;
  if (count <= 2 * columns) {
    for (let i = from; i <= to; i++) {
      x.push((times[i] as number) - start);
      y.push(values[i] as number);
    }
    return { x, y };
  }
  const width = (end - start) / columns;
  let i = from;
  for (let column = -1; column <= columns && i <= to; column++) {
    const limit = start + (column + 1) * width;
    let lo = i;
    let hi = i;
    while (i <= to && ((times[i] as number) < limit || column === columns)) {
      if ((values[i] as number) < (values[lo] as number)) lo = i;
      if ((values[i] as number) > (values[hi] as number)) hi = i;
      i++;
    }
    if (i === lo && lo === hi) continue; // empty column
    for (const k of lo <= hi ? [lo, hi] : [hi, lo]) {
      if (x.length && x[x.length - 1] === (times[k] as number) - start) continue;
      x.push((times[k] as number) - start);
      y.push(values[k] as number);
    }
  }
  return { x, y };
}
