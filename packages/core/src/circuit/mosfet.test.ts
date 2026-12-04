import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { circuit } from "./testing";
import { solveCircuitDc, type DcResult } from "./dc";
import type { CircuitInput } from "./netlist";
import { mosfetChannel, mosfetRegion, type MosfetModel } from "./mosfet";

/** ADR 018 §2: level-1 MOSFET against its equations and textbook switch circuits. */

const N: MosfetModel = { polarity: 1, vth: 2.1, k: 0.25, lambda: 0.02 };
const P: MosfetModel = { polarity: -1, vth: 2.2, k: 0.015, lambda: 0.02 };

function solve(input: CircuitInput): Extract<DcResult, { ok: true }> {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  return result;
}
const value = (result: Extract<DcResult, { ok: true }>, part: string, key: string) => {
  const found = result.parts.find((p) => p.id === part)?.readouts.find((r) => r.key === key);
  if (!found) throw new Error(`no ${key} on ${part}`);
  return found.value;
};

describe("level-1 equations", () => {
  it("cut-off, triode and saturation, continuous at the boundary V_DS = V_ov", () => {
    expect(mosfetChannel(1.5, 5, N).i).toBeCloseTo(0, 9);
    expect(mosfetRegion(1.5, 5, N)).toBe("cut-off");
    const vov = 3 - 2.1;
    expect(mosfetChannel(3, 5, N).i).toBeCloseTo((0.25 / 2) * vov * vov * (1 + 0.02 * 5), 9);
    expect(mosfetRegion(3, 5, N)).toBe("saturation");
    expect(mosfetRegion(3, 0.2, N)).toBe("triode");
    const below = mosfetChannel(3, vov - 1e-9, N).i;
    const above = mosfetChannel(3, vov + 1e-9, N).i;
    expect(Math.abs(above - below)).toBeLessThan(1e-9);
  });

  it("drain and source swap when V_DS < 0 (the channel conducts both ways)", () => {
    // V_GS = 5, V_DS = −0.1: as if V_GS' = 5.1 and V_DS' = 0.1, current reversed.
    const reverse = mosfetChannel(5, -0.1, N).i;
    const forward = mosfetChannel(5.1, 0.1, N).i;
    expect(reverse).toBeCloseTo(-forward, 9);
  });

  it("a P-channel part is the N-channel equation mirrored", () => {
    const pOn = mosfetChannel(-5, -1, P).i;
    const asN = mosfetChannel(5, 1, { ...P, polarity: 1 }).i;
    expect(pOn).toBeCloseTo(-asN, 12);
  });

  it("derivatives match numerical ones in every region", () => {
    for (const m of [N, P]) {
      for (const [vgs, vds] of [
        [3, 5],
        [4, 0.5],
        [5, -0.3],
        [1, 3],
      ] as const) {
        const ugs = m.polarity * vgs;
        const uds = m.polarity * vds;
        const op = mosfetChannel(ugs, uds, m);
        const h = 1e-6;
        const dGs = (mosfetChannel(ugs + h, uds, m).i - mosfetChannel(ugs - h, uds, m).i) / (2 * h);
        const dDs = (mosfetChannel(ugs, uds + h, m).i - mosfetChannel(ugs, uds - h, m).i) / (2 * h);
        expect(Math.abs(op.gGs - dGs)).toBeLessThan(1e-6 * Math.abs(dGs) + 1e-9);
        expect(Math.abs(op.gDs - dDs)).toBeLessThan(1e-6 * Math.abs(dDs) + 1e-9);
      }
    }
  });
});

describe("MOSFET circuits", () => {
  it("2N7000 low-side switch: 5 V on the gate, 100 Ω load from 5 V → R_on ≈ 1.4 Ω, ~49 mA", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RL", "resistor", { resistance: 100 }],
          ["Q1", "mosfet.2n7000"],
        ],
        [
          ["V1.+", "RL.1", "Q1.g"],
          ["RL.2", "Q1.d"],
          ["V1.-", "Q1.s", "0"],
        ],
      ),
    );
    const id = value(result, "q1", "current");
    const vds = value(result, "q1", "vds");
    expect(vds).toBeLessThan(0.1);
    expect(id).toBeCloseTo((5 - vds) / 100, 9);
    expect(vds / id).toBeCloseTo(1 / (0.25 * (5 - 2.1)), 1); // R_on = 1/(K·V_ov) ≈ 1.38 Ω
    expect(mosfetRegion(5, vds, N)).toBe("triode");
  });

  it("2N7000 in saturation: V_GS 2.5 V → I_D = (K/2)·V_ov²·(1 + λV_DS)", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 12 }],
          ["V2", "source.dc-voltage", { voltage: 2.5 }],
          ["RD", "resistor", { resistance: 100 }],
          ["Q1", "mosfet.2n7000"],
        ],
        [
          ["V1.+", "RD.1"],
          ["V2.+", "Q1.g"],
          ["RD.2", "Q1.d"],
          ["V1.-", "V2.-", "Q1.s", "0"],
        ],
      ),
    );
    const id = value(result, "q1", "current");
    const vds = value(result, "q1", "vds");
    expect(id).toBeCloseTo(0.125 * 0.4 * 0.4 * (1 + 0.02 * vds), 9);
    expect(id).toBeCloseTo(0.0238, 3); // by hand: ≈ 23.8 mA, V_DS ≈ 9.6 V
    expect(value(result, "q1", "vgs")).toBeCloseTo(2.5, 9);
  });

  it("BS250 high-side switch: gate to ground, source at 5 V → the 1 kΩ load gets ≈ 4.9 mA", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RL", "resistor", { resistance: 1000 }],
          ["Q1", "mosfet.bs250"],
        ],
        [
          ["V1.+", "Q1.s"],
          ["Q1.d", "RL.1"],
          ["V1.-", "Q1.g", "RL.2", "0"],
        ],
      ),
    );
    const id = value(result, "q1", "current");
    // R_on = 1/(K·V_ov) = 1/(0.015·2.8) ≈ 23.8 Ω → 5 V / 1023.8 Ω.
    expect(-id).toBeCloseTo(5 / 1023.8, 4);
  });

  it("the body diode conducts when the drain is pulled below the source", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RL", "resistor", { resistance: 100 }],
          ["Q1", "mosfet.2n7000"],
        ],
        [
          ["Q1.d", "RL.1"],
          ["V1.+", "Q1.s", "Q1.g"],
          ["V1.-", "RL.2", "0"],
        ],
      ),
    );
    // Source at 5 V, drain pulled down through 100 Ω: the diode (≈ 0.75 V) carries ≈ 42 mA.
    const vds = value(result, "q1", "vds");
    expect(vds).toBeGreaterThan(-0.85);
    expect(vds).toBeLessThan(-0.65);
  });

  it("a gate connected to nothing is reported, never a guess or NaN", () => {
    const result = solveCircuitDc(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RL", "resistor", { resistance: 100 }],
          ["Q1", "mosfet.2n7000"],
        ],
        [
          ["V1.+", "RL.1"],
          ["RL.2", "Q1.d"],
          ["V1.-", "Q1.s", "0"],
        ],
      ),
      componentFor,
    );
    expect(result.issues.some((i) => i.parts.includes("q1"))).toBe(true);
    if (result.ok) {
      for (const net of result.nets) expect(Number.isFinite(net.voltage)).toBe(true);
    }
  });
});
