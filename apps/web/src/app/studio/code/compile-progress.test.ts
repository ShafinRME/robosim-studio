import { describe, expect, it } from "vitest";
import {
  FIRST_ESTIMATE_MS,
  compilePercent,
  expectedCompileMs,
  learnCompileTime,
} from "./compile-progress";

describe("compile progress", () => {
  it("rises to 90 % at the expected time and never says it is done", () => {
    expect([0, 5_000, 10_000].map((t) => compilePercent(t, 10_000))).toEqual([0, 45, 90]);
    expect(compilePercent(3_600_000, 10_000)).toBe(99);
    let last = 0;
    for (let t = 0; t < 100_000; t += 250) {
      const now = compilePercent(t, 10_000);
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
  });

  it("learns from the last compile", () => {
    expect(expectedCompileMs()).toBe(FIRST_ESTIMATE_MS);
    learnCompileTime(20_000);
    expect(expectedCompileMs()).toBe(20_000);
    learnCompileTime(10);
    expect(expectedCompileMs()).toBe(2_000);
  });
});
