import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import type { CircuitInput } from "./netlist";
import { circuit } from "./testing";
import { createCircuitTransient, type TransientRun } from "./transient";

/**
 * Day 22 "done when": the transistor switch and op-amp amplifier examples pass. These are the
 * example circuits of the Circuit Lab, run in time with a function generator as the signal, and
 * checked against the textbook result at many instants.
 */

const GEN = "source.function-generator";

function start(input: CircuitInput): TransientRun {
  const started = createCircuitTransient(input, componentFor);
  if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
  return started.run;
}

function read(run: TransientRun, designator: string, key: string): number {
  const value = run
    .sample()
    .parts.find((p) => p.designator === designator)
    ?.readouts.find((r) => r.key === key)?.value;
  if (value === undefined) throw new Error(`no ${key} for ${designator}`);
  return value;
}

/** Steps to each of `count` equal instants in [from, to] and returns what `measure` saw. */
function sweep(
  run: TransientRun,
  from: number,
  to: number,
  count: number,
  measure: () => number,
): { t: number; v: number }[] {
  const out: { t: number; v: number }[] = [];
  for (let k = 0; k <= count; k++) {
    const t = from + ((to - from) * k) / count;
    const advanced = run.advanceTo(t);
    if (!advanced.ok) throw new Error(advanced.issue.message);
    out.push({ t, v: measure() });
  }
  return out;
}

const dcValue = (input: CircuitInput, designator: string, key: string): number => {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const value = result.parts
    .find((p) => p.designator === designator)
    ?.readouts.find((r) => r.key === key)?.value;
  if (value === undefined) throw new Error(`no ${key} for ${designator}`);
  return value;
};

describe("example: transistor switch drives an LED from a 1 kHz square wave", () => {
  // 0 → 5 V square on the base through 10 kΩ; LED + 330 Ω from 5 V into the collector.
  const input = circuit(
    [
      ["V1", "source.dc-voltage", { voltage: 5 }],
      ["XFG1", GEN, { waveform: "square", frequency: 1000, amplitude: 2.5, offset: 2.5 }],
      ["RB", "resistor", { resistance: 10_000 }],
      ["R1", "resistor", { resistance: 330 }],
      ["D1", "led"],
      ["Q1", "transistor.2n3904"],
    ],
    [
      ["XFG1.+", "RB.1"],
      ["RB.2", "Q1.b"],
      ["V1.+", "R1.1"],
      ["R1.2", "D1.a"],
      ["D1.k", "Q1.c"],
      ["V1.-", "XFG1.-", "Q1.e", "0"],
    ],
  );

  it("the LED is on (≈ 9 mA, saturated) while the input is high and off while it is low", () => {
    const run = start(input);
    // Mid-high (0.25 ms) and mid-low (0.75 ms) of each of three periods.
    for (const period of [0, 1, 2]) {
      const t0 = period * 1e-3;
      expect(run.advanceTo(t0 + 0.25e-3).ok).toBe(true);
      const on = read(run, "D1", "current");
      expect(on).toBeGreaterThan(8e-3);
      expect(on).toBeLessThan(10e-3);
      expect(read(run, "Q1", "vce")).toBeLessThan(0.2);
      expect(run.advanceTo(t0 + 0.75e-3).ok).toBe(true);
      expect(Math.abs(read(run, "D1", "current"))).toBeLessThan(1e-6);
    }
  });
});

describe("example: common-emitter amplifier (2N3904, R_C 4.7 kΩ, R_E 1 kΩ)", () => {
  // Bias set by the generator offset (1.7 V → I_E ≈ 1 mA); 100 mV, 1 kHz sine on top.
  const VCC = 12;
  const RC = 4700;
  const RE = 1000;
  const make = (props: Record<string, number | string>) =>
    circuit(
      [
        ["V1", "source.dc-voltage", { voltage: VCC }],
        ["XFG1", GEN, props],
        ["RC", "resistor", { resistance: RC }],
        ["RE", "resistor", { resistance: RE }],
        ["Q1", "transistor.2n3904"],
      ],
      [
        ["XFG1.+", "Q1.b"],
        ["V1.+", "RC.1"],
        ["RC.2", "Q1.c"],
        ["Q1.e", "RE.1"],
        ["V1.-", "XFG1.-", "RE.2", "0"],
      ],
    );
  const collector = (run: TransientRun) => VCC - Math.abs(read(run, "RC", "voltage"));

  it("gain ≈ −R_C/(R_E + r_e) ≈ −4.5, inverted, and every instant equals the DC transfer", () => {
    const run = start(make({ waveform: "sine", frequency: 1000, amplitude: 0.1, offset: 1.7 }));
    // No capacitors: the circuit follows its input instantly, so each sample must match a DC solve.
    const samples = sweep(run, 0, 1e-3, 40, () => collector(run));
    for (const { t, v } of samples.filter((_, k) => k % 8 === 0)) {
      const vin = 1.7 + 0.1 * Math.sin(2 * Math.PI * 1000 * t);
      const dc =
        VCC - dcValue(make({ waveform: "sine", amplitude: 0, offset: vin }), "RC", "voltage");
      expect(v).toBeCloseTo(dc, 3);
    }
    const high = samples.find((s) => Math.abs(s.t - 0.25e-3) < 1e-9)?.v ?? NaN; // input at peak
    const low = samples.find((s) => Math.abs(s.t - 0.75e-3) < 1e-9)?.v ?? NaN; // input at trough
    const gain = (high - low) / 0.2;
    // r_e = V_T / I_E ≈ 26 Ω; α ≈ 0.995: −4700/(1000 + 26)·α ≈ −4.56.
    expect(gain).toBeLessThan(-4.3);
    expect(gain).toBeGreaterThan(-4.7);
    // Quiescent point mid-supply-ish: V_C ≈ 12 − 4.7 kΩ·1 mA ≈ 7.3 V.
    const quiescent = samples[0]?.v ?? NaN;
    expect(quiescent).toBeGreaterThan(6.8);
    expect(quiescent).toBeLessThan(7.6);
  });
});

describe("example: inverting amplifier, gain −10, 0.5 V 1 kHz sine", () => {
  const make = (type: "opamp.ideal" | "opamp.lm358") =>
    circuit(
      [
        ["XFG1", GEN, { waveform: "sine", frequency: 1000, amplitude: 0.5, offset: 0 }],
        ["RIN", "resistor", { resistance: 10_000 }],
        ["RF", "resistor", { resistance: 100_000 }],
        ["U1", type],
        ...(type === "opamp.lm358"
          ? ([
              ["VP", "source.dc-voltage", { voltage: 12 }],
              ["VN", "source.dc-voltage", { voltage: 12 }],
            ] as const)
          : []),
      ],
      [
        ["XFG1.+", "RIN.1"],
        ["RIN.2", "RF.1", "U1.-"],
        ["RF.2", "U1.out"],
        ["U1.+", "XFG1.-", "0"],
        ...(type === "opamp.lm358"
          ? [
              ["VP.+", "U1.v+"],
              ["VP.-", "0", "VN.+"],
              ["VN.-", "U1.v-"],
            ]
          : []),
      ],
    );

  it("ideal op-amp: V_out = −10·V_in at every instant (within 0.1 mV)", () => {
    const run = start(make("opamp.ideal"));
    const samples = sweep(run, 0, 2e-3, 64, () => read(run, "U1", "vout"));
    for (const { t, v } of samples) expect(v).toBeCloseTo(-5 * Math.sin(2 * Math.PI * 1000 * t), 3);
  });

  it("LM358 on ±12 V: −5 V peak, inverted; the 91 kHz bandwidth costs < 1 % at 1 kHz", () => {
    const run = start(make("opamp.lm358"));
    // After a few periods: compare one full period with −10·V_in.
    expect(run.advanceTo(3e-3).ok).toBe(true);
    const samples = sweep(run, 3e-3, 4e-3, 80, () => read(run, "U1", "vout"));
    let worst = 0;
    for (const { t, v } of samples)
      worst = Math.max(worst, Math.abs(v + 5 * Math.sin(2 * Math.PI * 1000 * t)));
    // Phase lag atan(1 kHz / 91 kHz) ≈ 0.63° → at most 5 V · 0.011 ≈ 55 mV.
    expect(worst).toBeLessThan(0.06);
    const peak = Math.min(...samples.map((s) => s.v));
    expect(peak).toBeLessThan(-4.95);
    expect(peak).toBeGreaterThan(-5.01);
  });
});

describe("example: LM358 comparator turns a sine into a square wave", () => {
  it("output ≈ 10.5 V while the 1 kHz sine is above 2.5 V and ≈ 0 V below it", () => {
    const run = start(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 12 }],
          ["VREF", "source.dc-voltage", { voltage: 2.5 }],
          ["XFG1", GEN, { waveform: "sine", frequency: 1000, amplitude: 2, offset: 2.5 }],
          ["U1", "opamp.lm358"],
        ],
        [
          ["XFG1.+", "U1.+"],
          ["VREF.+", "U1.-"],
          ["V1.+", "U1.v+"],
          ["V1.-", "VREF.-", "XFG1.-", "U1.v-", "0"],
        ],
      ),
    );
    for (const period of [0, 1]) {
      const t0 = period * 1e-3;
      expect(run.advanceTo(t0 + 0.25e-3).ok).toBe(true);
      expect(read(run, "U1", "vout")).toBeGreaterThan(10.3);
      expect(run.advanceTo(t0 + 0.75e-3).ok).toBe(true);
      expect(read(run, "U1", "vout")).toBeLessThan(0.1);
    }
  });
});

describe("example: 2N7000 PWM low-side switch", () => {
  it("25 % duty at 1 kHz on a 100 Ω load from 5 V: ≈ 49 mA pulses, ≈ 12 mA average", () => {
    const run = start(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          [
            "XFG1",
            GEN,
            { waveform: "pwm", frequency: 1000, amplitude: 5, offset: 0, dutyCycle: 0.25 },
          ],
          ["RL", "resistor", { resistance: 100 }],
          ["Q1", "mosfet.2n7000"],
        ],
        [
          ["XFG1.+", "Q1.g"],
          ["V1.+", "RL.1"],
          ["RL.2", "Q1.d"],
          ["V1.-", "XFG1.-", "Q1.s", "0"],
        ],
      ),
    );
    expect(run.advanceTo(1e-3).ok).toBe(true);
    const samples = sweep(run, 1e-3 + 1e-6, 2e-3 - 1e-6, 400, () =>
      Math.abs(read(run, "RL", "current")),
    );
    const on = Math.max(...samples.map((s) => s.v));
    expect(on).toBeGreaterThan(0.048);
    expect(on).toBeLessThan(0.05);
    const average = samples.reduce((sum, s) => sum + s.v, 0) / samples.length;
    expect(average).toBeGreaterThan(0.25 * 0.048);
    expect(average).toBeLessThan(0.25 * 0.05 + 0.002);
  });
});
