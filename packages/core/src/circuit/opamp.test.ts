import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc, type DcResult } from "./dc";
import type { CircuitInput } from "./netlist";
import { softLimit } from "./opamp";
import { circuit } from "./testing";
import { createCircuitTransient } from "./transient";

/** ADR 018 §3: op-amps against the golden rules and the gain–bandwidth product. */

function solve(input: CircuitInput): Extract<DcResult, { ok: true }> {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  return result;
}
const vout = (result: Extract<DcResult, { ok: true }>, part = "u1") =>
  result.parts.find((p) => p.id === part)?.readouts.find((r) => r.key === "vout")?.value ?? NaN;

/** Non-inverting amplifier: gain 1 + RF/RG, input `vin`, the op-amp `type`, supply `vcc`. */
function nonInverting(type: string, vin: number, rf = 100_000, rg = 10_000, vcc = 12) {
  const supplied = type === "opamp.lm358";
  return circuit(
    [
      ["V1", "source.dc-voltage", { voltage: vin }],
      ...(supplied ? ([["V2", "source.dc-voltage", { voltage: vcc }]] as const) : []),
      ["RF", "resistor", { resistance: rf }],
      ["RG", "resistor", { resistance: rg }],
      ["U1", type],
    ],
    [
      ["V1.+", "U1.+"],
      ["U1.-", "RF.1", "RG.1"],
      ["RF.2", "U1.out"],
      ...(supplied
        ? [
            ["V2.+", "U1.v+"],
            ["V2.-", "0"],
            ["U1.v-", "0"],
          ]
        : []),
      ["V1.-", "RG.2", "0"],
    ],
  );
}

describe("soft output limit", () => {
  it("passes x through between the rails and stops smoothly at them", () => {
    expect(softLimit(5, 0, 10).value).toBeCloseTo(5, 9);
    expect(softLimit(1e5, 0, 10).value).toBeCloseTo(10, 9);
    expect(softLimit(-1e5, 0, 10).value).toBeCloseTo(0, 9);
    const at = softLimit(10, 0, 10); // 7 mV short of the rail right at it, slope ½: no corner
    expect(at.value).toBeCloseTo(10 - 0.01 * Math.log(2), 9);
    expect(at.dx).toBeCloseTo(0.5, 9);
  });
});

describe("ideal op-amp", () => {
  it("inverting amplifier: V_out = −(RF/RIN)·V_in = −10 V for 1 V", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 1 }],
          ["RIN", "resistor", { resistance: 10_000 }],
          ["RF", "resistor", { resistance: 100_000 }],
          ["U1", "opamp.ideal"],
        ],
        [
          ["V1.+", "RIN.1"],
          ["RIN.2", "U1.-", "RF.1"],
          ["RF.2", "U1.out"],
          ["V1.-", "U1.+", "0"],
        ],
      ),
    );
    // Gain 10⁶: −10 / (1 + 11/10⁶). The exact finite-gain value also catches swapped inputs
    // (positive feedback gives −10 / (1 − 11/10⁶), indistinguishable at 3 digits).
    expect(vout(result)).toBeCloseTo(-10 / (1 + 11e-6), 7);
    // Virtual ground: the inverting input sits at ~0 V.
    const inverting = result.nets.find((n) => n.pins.some((p) => p.part === "u1" && p.pin === "-"));
    expect(Math.abs(inverting?.voltage ?? 1)).toBeLessThan(1e-4);
  });

  it("non-inverting amplifier: V_out = (1 + RF/RG)·V_in = 5.5 V for 0.5 V", () => {
    // Gain 10⁶: 5.5 / (1 + 11/10⁶).
    expect(vout(solve(nonInverting("opamp.ideal", 0.5)))).toBeCloseTo(5.5 / (1 + 11e-6), 7);
  });
});

describe("LM358-type op-amp", () => {
  it("non-inverting gain 11 on a 12 V supply: 0.5 V → 5.5 V (A₀ = 10⁵ costs 0.01 %)", () => {
    const out = vout(solve(nonInverting("opamp.lm358", 0.5)));
    expect(out).toBeCloseTo(5.5 / (1 + 11 / 1e5), 4);
  });

  it("the output stops 1.5 V below V+: 1 V × 11 on 12 V gives ≈ 10.5 V, not 11 V", () => {
    const out = vout(solve(nonInverting("opamp.lm358", 1)));
    expect(out).toBeGreaterThan(10.45);
    expect(out).toBeLessThan(10.5);
  });

  it("comparator: open loop, the output goes to whichever rail the inputs point at", () => {
    const comparator = (plus: number, minus: number) =>
      vout(
        solve(
          circuit(
            [
              ["V1", "source.dc-voltage", { voltage: plus }],
              ["V2", "source.dc-voltage", { voltage: minus }],
              ["V3", "source.dc-voltage", { voltage: 12 }],
              ["RL", "resistor", { resistance: 10_000 }],
              ["U1", "opamp.lm358"],
            ],
            [
              ["V1.+", "U1.+"],
              ["V2.+", "U1.-"],
              ["V3.+", "U1.v+"],
              ["U1.out", "RL.1"],
              ["V1.-", "V2.-", "V3.-", "U1.v-", "RL.2", "0"],
            ],
          ),
        ),
      );
    // High: V+ − 1.5 V, less the 50 Ω output resistance into the 10 kΩ load.
    expect(comparator(2.6, 2.5)).toBeCloseTo((10.5 * 10_000) / 10_050, 2);
    expect(comparator(2.4, 2.5)).toBeCloseTo(0.02, 2);
  });

  const stepRun = (vin: number) => {
    const started = createCircuitTransient(nonInverting("opamp.lm358", vin), componentFor);
    if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
    const run = started.run;
    const output = () =>
      run
        .sample()
        .parts.find((p) => p.id === "u1")
        ?.readouts.find((r) => r.key === "vout")?.value ?? NaN;
    return { run, output };
  };

  it("small step: gain 11 has a bandwidth of GBW/11 ≈ 91 kHz, τ ≈ 1.75 µs", () => {
    // 10 mV → 110 mV: at most 0.06 V/µs, well under the slew rate.
    const { run, output } = stepRun(0.01);
    // Closed-loop pole: GBW / (1 + RF/RG) (plus 1/A₀, negligible).
    const tau = 11 / (2 * Math.PI * 1e6);
    const final = 0.11;
    expect(run.advanceTo(tau).ok).toBe(true);
    expect(output() / final).toBeCloseTo(1 - Math.exp(-1), 1);
    expect(run.advanceTo(10 * tau).ok).toBe(true);
    expect(output()).toBeCloseTo(final, 4);
  });

  it("large step: the output slews at 0.3 V/µs (0 → 5.5 V takes ≈ 18 µs, not 4 τ)", () => {
    const { run, output } = stepRun(0.5);
    expect(run.advanceTo(10e-6).ok).toBe(true);
    expect(output()).toBeGreaterThan(2.7); // 0.3 V/µs × 10 µs = 3 V, less the rounded start
    expect(output()).toBeLessThan(3.05);
    expect(run.advanceTo(40e-6).ok).toBe(true);
    expect(output()).toBeCloseTo(5.5, 2);
  });

  it("leaves a rail at once (no wind-up): open loop, the input reversed after 1 ms", () => {
    const comparator = (vin: number) =>
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 12 }],
          [
            "VIN",
            "source.function-generator",
            { waveform: "square", frequency: 500, amplitude: vin, offset: 0 },
          ],
          ["U1", "opamp.lm358"],
        ],
        [
          ["VIN.+", "U1.+"],
          ["V1.+", "U1.v+"],
          ["V1.-", "VIN.-", "U1.-", "U1.v-", "0"],
        ],
      );
    const started = createCircuitTransient(comparator(1), componentFor);
    if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
    const run = started.run;
    const vout = () =>
      run
        .sample()
        .parts.find((p) => p.id === "u1")
        ?.readouts.find((r) => r.key === "vout")?.value ?? NaN;
    expect(run.advanceTo(0.9e-3).ok).toBe(true);
    expect(vout()).toBeCloseTo(10.5, 1);
    // The square goes to −1 V at 1 ms: 10.5 V / 0.3 V/µs ≈ 35 µs later the output is low.
    expect(run.advanceTo(1.05e-3).ok).toBe(true);
    expect(vout()).toBeLessThan(0.1);
  });
});

describe("LM358-type ratings", () => {
  it("an output pulled hard to ground warns: ≈ 10.5 V into 100 Ω is ≈ 70 mA of 40 mA", () => {
    const result = solveCircuitDc(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 12 }],
          ["VIN", "source.dc-voltage", { voltage: 1 }],
          ["RL", "resistor", { resistance: 100 }],
          ["U1", "opamp.lm358"],
        ],
        [
          ["VIN.+", "U1.+"],
          ["U1.out", "RL.1"],
          ["V1.+", "U1.v+"],
          ["V1.-", "VIN.-", "U1.-", "U1.v-", "RL.2", "0"],
        ],
      ),
      componentFor,
    );
    if (!result.ok) throw new Error("not solved");
    const warning = result.issues.find((i) => i.parts.includes("u1") && i.severity === "warning");
    expect(warning?.message).toMatch(/U1/);
    expect(warning?.message).toMatch(/40 mA/);
  });

  it("a normal load does not warn (5.5 V into 10 kΩ = 0.55 mA)", () => {
    const result = solveCircuitDc(nonInverting("opamp.lm358", 0.5), componentFor);
    if (!result.ok) throw new Error("not solved");
    expect(result.issues.filter((i) => i.parts.includes("u1"))).toEqual([]);
  });
});
