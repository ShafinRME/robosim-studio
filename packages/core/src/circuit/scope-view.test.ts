import { describe, expect, it } from "vitest";
import { sweepStart, thinTrace, triggerTime } from "./scope-view";

/** Samples of f at `n` evenly spaced times in [0, end]. */
function sampled(f: (t: number) => number, end: number, n: number) {
  const times = Array.from({ length: n }, (_, i) => (end * i) / (n - 1));
  return { times, values: times.map(f) };
}

describe("scope view", () => {
  it("finds the latest rising or falling crossing, interpolated between samples", () => {
    const { times, values } = sampled((t) => Math.sin(2 * Math.PI * 1000 * t), 3e-3, 3001);
    expect(triggerTime(times, values, 0, "rising", 0, 3e-3)).toBeCloseTo(2e-3, 9);
    expect(triggerTime(times, values, 0, "falling", 0, 3e-3)).toBeCloseTo(2.5e-3, 9);
    // sin = 0.5 on the way up at t = 1/12 ms (+ k ms).
    expect(triggerTime(times, values, 0.5, "rising", 0, 1.5e-3)).toBeCloseTo(1e-3 + 1e-3 / 12, 7);
    expect(triggerTime(times, values, 2, "rising", 0, 3e-3)).toBeNull();
  });

  it("RC charging from 0 V triggers at t = 0 on a 0 V rising trigger: the curve stays on screen", () => {
    const { times, values } = sampled((t) => 5 * (1 - Math.exp(-t / 1e-3)), 20e-3, 2001);
    const options = { timePerDiv: 1e-3, level: 0, slope: "rising", mode: "auto" } as const;
    expect(sweepStart(times, values, options)).toEqual({ start: -1e-3, triggered: true });
    // While the run is younger than one sweep it already shows from the edge.
    const young = sampled((t) => 5 * (1 - Math.exp(-t / 1e-3)), 4e-3, 401);
    expect(sweepStart(young.times, young.values, options)?.start).toBeCloseTo(-1e-3, 12);
  });

  it("a square wave: the latest rising edge with a whole sweep after it", () => {
    // ±1 V, 1 kHz, rising right after each whole millisecond.
    const { times, values } = sampled(
      (t) => ((t * 1000) % 1 > 0 && (t * 1000) % 1 <= 0.5 ? 1 : -1),
      5e-3,
      50_001,
    );
    const start = sweepStart(times, values, {
      timePerDiv: 0.1e-3,
      level: 0,
      slope: "rising",
      mode: "auto",
    });
    expect(start?.triggered).toBe(true);
    expect(start?.start).toBeCloseTo(4e-3 - 0.1e-3, 6);
  });

  it("without an edge: Auto free-runs (from 0 while young, then the newest sweep); Normal waits", () => {
    const flat = sampled(() => 1, 30e-3, 301);
    const options = { timePerDiv: 1e-3, level: 2, slope: "rising" } as const;
    const free = sweepStart(flat.times, flat.values, { ...options, mode: "auto" });
    expect(free?.triggered).toBe(false);
    expect(free?.start).toBeCloseTo(20e-3, 12);
    const young = sampled(() => 1, 5e-3, 51);
    expect(sweepStart(young.times, young.values, { ...options, mode: "auto" })?.start).toBe(0);
    expect(sweepStart(flat.times, flat.values, { ...options, mode: "normal" })).toBeNull();
    expect(sweepStart([], [], { ...options, mode: "auto" })).toBeNull();
  });

  it("thins 100 000 points to two per column, keeping the peaks", () => {
    const { times, values } = sampled((t) => Math.sin(2 * Math.PI * 50 * t), 0.1, 100_000);
    const { x, y } = thinTrace(times, values, 0, 0.1, 400);
    expect(x.length).toBeLessThanOrEqual(2 * 402);
    expect(Math.max(...y)).toBeCloseTo(1, 4);
    expect(Math.min(...y)).toBeCloseTo(-1, 4);
    for (let i = 1; i < x.length; i++) expect(x[i]).toBeGreaterThanOrEqual(x[i - 1] as number);
    // Few points: all kept, plus the neighbours just outside the window.
    const few = thinTrace([0, 1, 2, 3, 4], [0, 1, 2, 3, 4], 1.5, 2.5, 100);
    expect(few).toEqual({ x: [-0.5, 0.5, 1.5], y: [1, 2, 3] });
  });
});
