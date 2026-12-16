import { describe, expect, it } from "vitest";
import { frameRate } from "./frame-rate";

describe("frameRate (Day 31)", () => {
  it("60 frames a second, every frame 16.7 ms", () => {
    const times = Array.from({ length: 61 }, (_, i) => i * (1000 / 60));
    expect(frameRate(times)).toEqual({ fps: 60, slowestMs: 17 });
  });

  it("one slow frame shows as the slowest", () => {
    expect(frameRate([0, 16, 32, 132, 148])).toEqual({ fps: 27, slowestMs: 100 });
  });

  it("needs two frames", () => {
    expect(frameRate([])).toBeNull();
    expect(frameRate([5])).toBeNull();
    expect(frameRate([5, 5])).toBeNull();
  });
});
