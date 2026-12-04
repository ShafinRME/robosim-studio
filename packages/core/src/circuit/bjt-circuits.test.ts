import { describe, expect, it } from "vitest";
import { componentFor, requireComponent } from "../parts/registry";
import { bjtRegion } from "./bjt";
import type { PropValue } from "./component";
import { solveCircuitDc, type DcResult } from "./dc";
import type { CircuitInput, CircuitPart, PinRef } from "./netlist";

/** ADR 018: transistor circuits against the hand calculations of a textbook. */

type Spec = readonly [designator: string, type: string, props?: Record<string, PropValue>];

export function circuit(parts: readonly Spec[], nets: readonly (readonly string[])[]): CircuitInput {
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

describe("NPN 2N3904 circuits", () => {
  it("transistor switch: 5 V through 10 kΩ into the base saturates it (V_CE ≈ 0.1 V)", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RB", "resistor", { resistance: 10_000 }],
          ["RC", "resistor", { resistance: 1000 }],
          ["Q1", "transistor.2n3904"],
        ],
        [
          ["V1.+", "RB.1", "RC.1"],
          ["RB.2", "Q1.b"],
          ["RC.2", "Q1.c"],
          ["V1.-", "Q1.e", "0"],
        ],
      ),
    );
    const vce = value(result, "q1", "vce");
    const vbe = value(result, "q1", "vbe");
    const ic = value(result, "q1", "current");
    const ib = value(result, "q1", "ib");
    // Hand calculation: I_B ≈ (5 − 0.7)/10k = 0.43 mA ≫ I_C/β = 25 µA → saturated.
    expect(ib).toBeCloseTo((5 - vbe) / 10_000, 9);
    expect(vce).toBeLessThan(0.2);
    expect(ic).toBeCloseTo((5 - vce) / 1000, 9);
    expect(ic / ib).toBeLessThan(200); // forced β, far below hFE
    expect(bjtRegion(vbe, vbe - vce, 1)).toBe("saturation");
  });

  it("common-emitter bias: 12 V, R_B 1 MΩ, R_C 2.2 kΩ → I_B ≈ 11.3 µA, I_C ≈ β·I_B, V_CE ≈ 6.6 V", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 12 }],
          ["RB", "resistor", { resistance: 1e6 }],
          ["RC", "resistor", { resistance: 2200 }],
          ["Q1", "transistor.2n3904"],
        ],
        [
          ["V1.+", "RB.1", "RC.1"],
          ["RB.2", "Q1.b"],
          ["RC.2", "Q1.c"],
          ["V1.-", "Q1.e", "0"],
        ],
      ),
    );
    const vbe = value(result, "q1", "vbe");
    const vce = value(result, "q1", "vce");
    const ib = value(result, "q1", "ib");
    const ic = value(result, "q1", "current");
    // V_T·ln(I_C/IS) with the published IS: ≈ 0.69 V at 2.3 mA.
    expect(vbe).toBeGreaterThan(0.6);
    expect(vbe).toBeLessThan(0.72);
    expect(ib).toBeCloseTo((12 - vbe) / 1e6, 10);
    // β = 200 raised by the Early effect: (1 + V_CB/VAF), V_CB = V_CE − V_BE.
    expect(ic / ib).toBeCloseTo(200 * (1 + (vce - vbe) / 74.03), 1);
    expect(vce).toBeCloseTo(12 - 2200 * ic, 9);
    expect(vce).toBeGreaterThan(5.5); // ≈ 6.6 V by hand with β = 200 (6.2 V with the Early gain)
    expect(vce).toBeLessThan(7);
    expect(bjtRegion(vbe, vbe - vce, 1)).toBe("active");
  });

  it("emitter follower: 3 V on the base, 1 kΩ to ground → V_E = 3 V − V_BE", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["V2", "source.dc-voltage", { voltage: 3 }],
          ["RE", "resistor", { resistance: 1000 }],
          ["Q1", "transistor.2n3904"],
        ],
        [
          ["V1.+", "Q1.c"],
          ["V2.+", "Q1.b"],
          ["Q1.e", "RE.1"],
          ["V1.-", "V2.-", "RE.2", "0"],
        ],
      ),
    );
    const vbe = value(result, "q1", "vbe");
    const emitter = result.nets.find((n) => n.pins.some((p) => p.part === "re" && p.pin === "1"));
    expect(emitter?.voltage).toBeCloseTo(3 - vbe, 9);
    expect(vbe).toBeGreaterThan(0.6);
    expect(vbe).toBeLessThan(0.7);
  });
});

describe("PNP 2N3906 circuits", () => {
  it("high-side switch: base pulled to ground through 10 kΩ turns the load on (V_EC ≈ 0.1 V)", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RB", "resistor", { resistance: 10_000 }],
          ["RL", "resistor", { resistance: 1000 }],
          ["Q1", "transistor.2n3906"],
        ],
        [
          ["V1.+", "Q1.e"],
          ["Q1.b", "RB.1"],
          ["Q1.c", "RL.1"],
          ["V1.-", "RB.2", "RL.2", "0"],
        ],
      ),
    );
    const vce = value(result, "q1", "vce");
    const ic = value(result, "q1", "current");
    expect(vce).toBeGreaterThan(-0.2); // V_CE of a saturated PNP: about −0.1 V
    expect(vce).toBeLessThan(0);
    // Collector current flows out of the collector into the load: negative into the pin.
    expect(-ic).toBeCloseTo((5 + vce) / 1000, 9);
  });

  it("with the base tied to the emitter it is off: only leakage flows", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RL", "resistor", { resistance: 1000 }],
          ["Q1", "transistor.2n3906"],
        ],
        [
          ["V1.+", "Q1.e", "Q1.b"],
          ["Q1.c", "RL.1"],
          ["V1.-", "RL.2", "0"],
        ],
      ),
    );
    expect(Math.abs(value(result, "q1", "current"))).toBeLessThan(1e-9);
  });
});

describe("ratings", () => {
  it("a collector current above 200 mA warns", () => {
    const result = solve(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RB", "resistor", { resistance: 100 }],
          ["RC", "resistor", { resistance: 10 }],
          ["Q1", "transistor.2n3904"],
        ],
        [
          ["V1.+", "RB.1", "RC.1"],
          ["RB.2", "Q1.b"],
          ["RC.2", "Q1.c"],
          ["V1.-", "Q1.e", "0"],
        ],
      ),
    );
    expect(result.issues.some((i) => i.parts.includes("q1") && i.severity === "warning")).toBe(true);
  });
});
