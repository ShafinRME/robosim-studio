/**
 * Frame rate from frame times (Day 31, ADR 027 §3): frames per second over a window and the
 * slowest frame in it. Pure, so it is unit-tested; the status bar feeds it requestAnimationFrame
 * times.
 */
export type FrameRate = { fps: number; slowestMs: number };

/** `times`: frame timestamps (ms, increasing). Null until there are two frames. */
export function frameRate(times: readonly number[]): FrameRate | null {
  if (times.length < 2) return null;
  const span = (times[times.length - 1] as number) - (times[0] as number);
  if (!(span > 0)) return null;
  let slowest = 0;
  for (let i = 1; i < times.length; i++) {
    slowest = Math.max(slowest, (times[i] as number) - (times[i - 1] as number));
  }
  return { fps: Math.round(((times.length - 1) * 1000) / span), slowestMs: Math.round(slowest) };
}
