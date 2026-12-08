import { describe, expect, it } from "vitest";
import { visualTurnRate } from "./output-devices";

const RPM = (2 * Math.PI) / 60;

describe("visualTurnRate (ADR 019 §4)", () => {
  it("stays still below 1 rpm and follows the direction", () => {
    expect(visualTurnRate(0)).toBe(0);
    expect(visualTurnRate(0.5 * RPM)).toBe(0);
    expect(visualTurnRate(600 * RPM)).toBeGreaterThan(0);
    expect(visualTurnRate(-600 * RPM)).toBe(-visualTurnRate(600 * RPM));
  });

  it("turns faster for a faster shaft but never more than 2 turns a second", () => {
    let previous = 0;
    for (const rpm of [10, 100, 1000, 3000, 9000, 30_000, 1e6]) {
      const rate = visualTurnRate(rpm * RPM);
      expect(rate).toBeGreaterThan(previous);
      expect(rate).toBeLessThanOrEqual(2);
      previous = rate;
    }
    expect(visualTurnRate(9000 * RPM)).toBeGreaterThan(1.5);
  });

  it("is never NaN", () => {
    expect(visualTurnRate(Number.NaN)).toBe(0);
  });
});
