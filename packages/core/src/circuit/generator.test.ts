import { describe, expect, it } from "vitest";
import {
  nextEdge,
  waveAverage,
  waveValue,
  type WaveSettings,
} from "../parts/library/function-generator";
import { checkPart } from "../parts/part";
import { componentFor, requireComponent, requirePart } from "../parts/registry";
import { connectivityOf } from "../schematic/connectivity";
import type { Part } from "../project";
import { solveCircuitDc } from "./dc";
import { checkCircuit } from "./issues";
import { buildNetlist, type CircuitInput, type CircuitPart, type PinRef } from "./netlist";
import { PERIODS_ON_SCREEN, createCircuitTransient, settlingSpan, timeScaleFor } from "./transient";

/**
 * Day 20 (ADR 016): the function generator's waveforms, its edges hit exactly by the transient, and
 * the oscilloscope's recording. Circuit results are checked against the textbook RC formulas.
 */

const wave = (w: Partial<WaveSettings> = {}): WaveSettings => ({
  waveform: "square",
  frequency: 1000,
  amplitude: 1,
  offset: 0,
  dutyCycle: 0.5,
  ...w,
});

describe("waveforms", () => {
  it("are valid parts", () => {
    expect(checkPart(requirePart("source.function-generator"))).toEqual([]);
    expect(checkPart(requirePart("instrument.oscilloscope"))).toEqual([]);
  });

  it("sine: offset + A·sin(2πft)", () => {
    const w = wave({ waveform: "sine", amplitude: 2, offset: 1 });
    expect(waveValue(w, 0)).toBeCloseTo(1, 12);
    expect(waveValue(w, 0.25e-3)).toBeCloseTo(3, 12);
    expect(waveValue(w, 0.75e-3)).toBeCloseTo(-1, 12);
    expect(nextEdge(w, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it("square: low at t = 0, high for the first half period, the old level exactly at an edge", () => {
    const w = wave();
    expect(waveValue(w, 0)).toBe(-1); // left limit: the generator was low before t = 0
    expect(waveValue(w, 1e-9)).toBe(1);
    expect(waveValue(w, 0.25e-3)).toBe(1);
    expect(waveValue(w, 0.5e-3)).toBe(1); // at the edge: still the level from before it
    expect(waveValue(w, 0.5e-3 + 1e-9)).toBe(-1);
    expect(waveValue(w, 1e-3)).toBe(-1);
    expect(nextEdge(w, 0)).toBeCloseTo(0.5e-3, 15);
    expect(nextEdge(w, 0.5e-3)).toBeCloseTo(1e-3, 15);
    expect(nextEdge(w, 0.7e-3)).toBeCloseTo(1e-3, 15);
  });

  it("PWM: offset → offset + amplitude for the duty cycle; a constant PWM has no edges", () => {
    const w = wave({ waveform: "pwm", amplitude: 5, dutyCycle: 0.25 });
    expect(waveValue(w, 0.1e-3)).toBe(5);
    expect(waveValue(w, 0.3e-3)).toBe(0);
    expect(nextEdge(w, 0)).toBeCloseTo(0.25e-3, 15);
    expect(nextEdge(w, 0.25e-3)).toBeCloseTo(1e-3, 15);
    expect(waveAverage(w)).toBeCloseTo(1.25, 12);
    expect(nextEdge({ ...w, dutyCycle: 1 }, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it("triangle: from the offset up to +A at T/4, down to −A at 3T/4, corners are edges", () => {
    const w = wave({ waveform: "triangle", amplitude: 2 });
    expect(waveValue(w, 0)).toBeCloseTo(0, 9);
    expect(waveValue(w, 0.125e-3)).toBeCloseTo(1, 6);
    expect(waveValue(w, 0.25e-3)).toBeCloseTo(2, 6);
    expect(waveValue(w, 0.75e-3)).toBeCloseTo(-2, 6);
    expect(nextEdge(w, 0)).toBeCloseTo(0.25e-3, 15);
    expect(nextEdge(w, 0.25e-3)).toBeCloseTo(0.75e-3, 15);
  });
});

type Spec = readonly [designator: string, type: string, props?: Record<string, number | string>];

function circuit(parts: readonly Spec[], nets: readonly (readonly string[])[]): CircuitInput {
  const circuitParts: CircuitPart[] = parts.map(([designator, type, props = {}]) => ({
    id: designator.toLowerCase(),
    type,
    designator,
    pins: requireComponent(type).pins.map((p) => p.id),
    props,
  }));
  circuitParts.push({ id: "gnd", type: "ground", designator: "GND1", pins: ["1"], props: {} });
  const ref = (text: string): PinRef => {
    if (text === "0") return { part: "gnd", pin: "1" };
    const [designator = "", pin = ""] = text.split(".");
    return { part: designator.toLowerCase(), pin };
  };
  const connections: [PinRef, PinRef][] = [];
  for (const net of nets) {
    const [first, ...rest] = net.map(ref);
    for (const other of rest) connections.push([first as PinRef, other]);
  }
  return { parts: circuitParts, connections, labels: [] };
}

/** XFG1 (square ±1 V, 1 kHz) → R1 1 kΩ → C1 100 nF to ground (τ = 0.1 ms); scope A on C1. */
const squareRc = (generator: Record<string, number | string> = {}) =>
  circuit(
    [
      ["XFG1", "source.function-generator", { waveform: "square", ...generator }],
      ["R1", "resistor", { resistance: 1e3 }],
      ["C1", "capacitor", { capacitance: 100e-9 }],
      ["XSC1", "instrument.oscilloscope"],
    ],
    [
      ["XFG1.+", "R1.1"],
      ["R1.2", "C1.1", "XSC1.a"],
      ["XFG1.-", "C1.2", "XSC1.com", "0"],
    ],
  );

/** Capacitor voltage of the square-wave RC (from 0 V; ±1 V, τ = 0.1 ms, edges every 0.5 ms). */
function squareRcExact(t: number): number {
  const tau = 1e-4;
  const half = 0.5e-3;
  let v = 0;
  let start = 0;
  let level = 1;
  while (start + half < t) {
    v = level + (v - level) * Math.exp(-half / tau);
    start += half;
    level = -level;
  }
  return level + (v - level) * Math.exp(-(t - start) / tau);
}

describe("function generator in a circuit", () => {
  it("DC results use the average: PWM 5 V at 25 % across a resistor reads 1.25 V", () => {
    const result = solveCircuitDc(
      circuit(
        [
          ["XFG1", "source.function-generator", { waveform: "pwm", amplitude: 5, dutyCycle: 0.25 }],
          ["R1", "resistor"],
        ],
        [
          ["XFG1.+", "R1.1"],
          ["XFG1.-", "R1.2", "0"],
        ],
      ),
      componentFor,
    );
    if (!result.ok) throw new Error("not solved");
    const r1 = result.parts.find((p) => p.designator === "R1");
    expect(r1?.readouts.find((r) => r.key === "voltage")?.value).toBeCloseTo(1.25, 9);
  });

  it("a target a rounding error past an edge is reached, not a stuck run (Day 23)", () => {
    const started = createCircuitTransient(squareRc(), componentFor);
    if (!started.ok) throw new Error("did not start");
    // 0.1 ms added six times is not exactly 0.6 ms (rounding), and 0.5 ms + 1e-19 s is a sliver.
    let t = 0;
    for (let k = 0; k < 6; k++) t += 0.1e-3;
    expect(t).not.toBe(0.6e-3);
    expect(started.run.advanceTo(0.5e-3).ok).toBe(true);
    expect(started.run.advanceTo(0.5e-3 + 1e-19).ok).toBe(true);
    expect(started.run.advanceTo(t).ok).toBe(true);
    expect(started.run.time).toBe(t);
    expect(started.run.advanceTo(1.2e-3).ok).toBe(true);
  });

  it("a square wave into RC follows the exponential edges within 1 mV, edges hit exactly", () => {
    const started = createCircuitTransient(squareRc(), componentFor);
    if (!started.ok) throw new Error("did not start");
    const { run } = started;
    run.trace(["xsc1"]);
    for (const t of [0.05e-3, 0.25e-3, 0.5e-3, 0.55e-3, 0.8e-3, 1e-3, 1.3e-3, 2.5e-3]) {
      expect(run.advanceTo(t).ok).toBe(true);
      const c1 = run.sample().parts.find((p) => p.designator === "C1");
      const v = c1?.readouts.find((r) => r.key === "voltage")?.value ?? NaN;
      expect(Math.abs(v - squareRcExact(t)), `t = ${t}`).toBeLessThan(1e-3);
    }
    // Every edge is an accepted time point (not stepped over).
    const { times, parts } = run.takeTrace();
    for (const edge of [0.5e-3, 1e-3, 1.5e-3, 2e-3]) {
      expect(
        times.some((t) => Math.abs(t - edge) < 1e-15),
        `edge ${edge}`,
      ).toBe(true);
    }
    // The scope recorded channel A at every step, matching the capacitor.
    const a = parts[0]?.values["a"] ?? [];
    expect(a.length).toBe(times.length);
    times.forEach((t, i) => {
      if (t > 0.01e-3) expect(Math.abs((a[i] as number) - squareRcExact(t))).toBeLessThan(2e-3);
    });
    // Recording again starts fresh.
    expect(run.takeTrace().times).toEqual([]);
  });

  it("a sine into a resistor follows offset + A·sin(2πft) at every step", () => {
    const started = createCircuitTransient(
      circuit(
        [
          ["XFG1", "source.function-generator", { waveform: "sine", amplitude: 3, offset: 1 }],
          ["R1", "resistor"],
          ["XSC1", "instrument.oscilloscope"],
        ],
        [
          ["XFG1.+", "R1.1", "XSC1.a"],
          ["XFG1.-", "R1.2", "XSC1.com", "0"],
        ],
      ),
      componentFor,
    );
    if (!started.ok) throw new Error("did not start");
    started.run.trace(["xsc1"]);
    expect(started.run.advanceTo(2e-3).ok).toBe(true);
    const { times, parts } = started.run.takeTrace();
    expect(times.length).toBeGreaterThan(40);
    times.forEach((t, i) => {
      const expected = 1 + 3 * Math.sin(2 * Math.PI * 1000 * t);
      expect(Math.abs((parts[0]?.values["a"]?.[i] as number) - expected)).toBeLessThan(1e-6);
    });
  });

  it("Run shows about five periods of a generator", () => {
    const begin = () => createCircuitTransient(squareRc({ frequency: 50 }), componentFor);
    const span = settlingSpan(begin);
    expect(span).toBeCloseTo(PERIODS_ON_SCREEN / 50, 12);
    expect(timeScaleFor(span)).toBeCloseTo(0.02, 12); // 100 ms over 5 s
  });
});

describe("oscilloscope", () => {
  it("unused channels are not a warning; display settings never reach the solver", () => {
    const issues = checkCircuit(buildNetlist(squareRc()), componentFor);
    expect(issues.filter((i) => i.code === "unconnected-pin")).toEqual([]);
    const scope: Part = {
      id: "s",
      type: "instrument.oscilloscope",
      name: "XSC1",
      x: 0,
      y: 0,
      rotation: 0,
      flip: false,
      props: { timePerDiv: 0.002, voltsPerDiv1: 2, inputResistance: 1e6 },
    };
    const input = connectivityOf({ parts: [scope], wires: [], labels: [] }).input;
    expect(input.parts[0]?.props).toEqual({ inputResistance: 1e6 });
  });

  it("solves a square wave into resistors once per edge, exactly at the edge (ADR 036 §3)", () => {
    const started = createCircuitTransient(
      circuit(
        [
          ["XFG1", "source.function-generator", { waveform: "square", frequency: 1000 }],
          ["R1", "resistor", { resistance: 1000 }],
        ],
        [
          ["XFG1.+", "R1.1"],
          ["XFG1.-", "R1.2", "0"],
        ],
      ),
      componentFor,
    );
    if (!started.ok) throw new Error("did not start");
    const { run } = started;
    run.trace(["r1"]);
    expect(run.advanceTo(0.5e-3)).toEqual({ ok: true }); // on the edge: still the old level
    expect(run.sample().parts.find((p) => p.id === "r1")?.readouts[0]?.value).toBeCloseTo(1, 9);
    expect(run.advanceTo(10.2e-3)).toEqual({ ok: true });
    expect(run.stats.accepted).toBeLessThan(50);
    const { times, parts } = run.takeTrace();
    const v = parts[0]!.values["voltage"]!;
    const jumps = times.filter((_, i) => i > 0 && Math.abs(v[i]! - v[i - 1]!) > 1);
    expect(jumps).toHaveLength(21);
    jumps.forEach((t, n) => expect(t).toBeCloseTo(n * 0.5e-3, 12));
  });

  it("never loses an edge when it is advanced in screen frames that meet the edges", () => {
    const started = createCircuitTransient(
      circuit(
        [
          ["XFG1", "source.function-generator", { waveform: "square", frequency: 100 }],
          ["R1", "resistor", { resistance: 1000 }],
        ],
        [
          ["XFG1.+", "R1.1"],
          ["XFG1.-", "R1.2", "0"],
        ],
      ),
      componentFor,
    );
    if (!started.ok) throw new Error("did not start");
    const { run } = started;
    let wrong = 0;
    // Added up like a clock, so a frame lands a rounding error before or after an edge.
    for (let n = 1, t = 0; n <= 20_000; n++) {
      t += 1e-3;
      expect(run.advanceTo(t)).toEqual({ ok: true });
      if (n % 5 === 0) continue; // on the edge itself either level is right
      const v = run.sample().parts.find((p) => p.id === "r1")!.readouts[0]!.value;
      if (Math.sign(v) !== (n % 10 < 5 ? 1 : -1)) wrong++;
    }
    expect(wrong).toBe(0);
  });

  it("steps over a square wave's jump however short the first advance is (ADR 036 §2)", () => {
    for (const frequency of [0.001, 1, 333, 1e6]) {
      for (const span of [1e-7, 1e-6, 1e-5]) {
        const started = createCircuitTransient(squareRc({ frequency }), componentFor);
        if (!started.ok) throw new Error("did not start");
        for (const t of [span, 2 * span, 1e-4])
          expect(started.run.advanceTo(t), `${frequency} Hz, ${span} s`).toEqual({ ok: true });
      }
    }
  });

  it("reads each channel to COM, and runs with no ground (COM is the reference)", () => {
    const input = squareRc();
    const noGround = {
      ...input,
      parts: input.parts.filter((p) => p.id !== "gnd"),
      connections: input.connections.filter((c) => c.every((r) => r.part !== "gnd")),
    };
    const started = createCircuitTransient(noGround, componentFor);
    expect(started.ok).toBe(true);
  });
});

describe("AC through an RC low-pass (Step 5)", () => {
  it("a 1 kHz sine through 1 kΩ / 100 nF: amplitude 1/√(1 + (ωRC)²) and phase −atan(ωRC)", () => {
    const started = createCircuitTransient(squareRc({ waveform: "sine" }), componentFor);
    if (!started.ok) throw new Error("did not start");
    const { run } = started;
    expect(run.advanceTo(10e-3).ok).toBe(true); // 100 time constants: steady state
    run.trace(["xsc1"]);
    expect(run.advanceTo(12e-3).ok).toBe(true); // two whole periods
    const { times, parts } = run.takeTrace();
    const a = parts[0]?.values["a"] ?? [];
    const wrc = 2 * Math.PI * 1000 * 1e3 * 100e-9;
    const amplitude = 1 / Math.sqrt(1 + wrc * wrc);
    const phase = -Math.atan(wrc);
    expect(Math.max(...a)).toBeCloseTo(amplitude, 2);
    expect(-Math.min(...a)).toBeCloseTo(amplitude, 2);
    times.forEach((t, i) => {
      const expected = amplitude * Math.sin(2 * Math.PI * 1000 * t + phase);
      expect(Math.abs((a[i] as number) - expected)).toBeLessThan(3e-3);
    });
  });
});
