/**
 * Progress of a compile (owner request, Day 42). The service answers once, at the end, so the
 * percentage is an estimate from how long the last compile took; it says 100 % only when done.
 */

/** The Pico has a compiler and a core of its own, and they take longer (ADR 042 §3). */
export type Toolchain = "avr" | "pico" | "esp32";
export const toolchainOf = (emulator: string): Toolchain =>
  emulator === "rp2040js" ? "pico" : emulator === "esp32-wasm" ? "esp32" : "avr";

/** Before the first compile of the visit: a warm one on the free server. */
export const FIRST_ESTIMATE_MS: Readonly<Record<Toolchain, number>> = {
  avr: 12_000,
  pico: 25_000,
  esp32: 5_000,
};
const LEAST_MS = 2_000;

/** Up to 90 % at the expected time, then ever slower; never above 99 %. */
export function compilePercent(elapsedMs: number, expectedMs: number): number {
  const part = Math.max(0, elapsedMs) / Math.max(1, expectedMs);
  const percent = part <= 1 ? 90 * part : 90 + 9.9 * (1 - Math.exp(1 - part));
  return Math.floor(percent);
}

const expected = { ...FIRST_ESTIMATE_MS };

export const expectedCompileMs = (toolchain: Toolchain) => expected[toolchain];

/** A compile just took this long, from the click to the answer (not one from the cache). */
export function learnCompileTime(ms: number, toolchain: Toolchain): void {
  expected[toolchain] = Math.max(LEAST_MS, ms);
}
