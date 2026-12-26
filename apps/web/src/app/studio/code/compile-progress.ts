/**
 * Progress of a compile (owner request, Day 42). The service answers once, at the end, so the
 * percentage is an estimate from how long the last compile took; it says 100 % only when done.
 */

/** Before the first compile of the visit: a warm one on the free server. */
export const FIRST_ESTIMATE_MS = 12_000;
const LEAST_MS = 2_000;

/** Up to 90 % at the expected time, then ever slower; never above 99 %. */
export function compilePercent(elapsedMs: number, expectedMs: number): number {
  const part = Math.max(0, elapsedMs) / Math.max(1, expectedMs);
  const percent = part <= 1 ? 90 * part : 90 + 9.9 * (1 - Math.exp(1 - part));
  return Math.floor(percent);
}

let expected = FIRST_ESTIMATE_MS;

export const expectedCompileMs = () => expected;

/** A compile just took this long, from the click to the answer (not one from the cache). */
export function learnCompileTime(ms: number): void {
  expected = Math.max(LEAST_MS, ms);
}
