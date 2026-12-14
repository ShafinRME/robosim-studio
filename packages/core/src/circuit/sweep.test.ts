import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import { solveCircuitDcSweep, sweepValues } from "./sweep";
import { circuit } from "./testing";

const diodeCircuit = (voltage = 5) =>
  circuit(
    [
      ["V1", "source.dc-voltage", { voltage }],
      ["R1", "resistor", { resistance: 1000 }],
      ["D1", "diode.1n4148"],
    ],
    [
      ["V1.+", "R1.1"],
      ["R1.2", "D1.a"],
      ["V1.-", "D1.k", "0"],
    ],
  );

describe("sweepValues", () => {
  it("is evenly spaced with both ends exact", () => {
    expect(sweepValues(0, 1, 5)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(sweepValues(0.1, 0.3, 3).at(-1)).toBe(0.3);
    expect(sweepValues(5, -5, 3)).toEqual([5, 0, -5]);
  });
});

describe("DC sweep (ADR 024 §5)", () => {
  it("a divider follows the source exactly", () => {
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 1 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["R2", "resistor", { resistance: 3000 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "R2.1"],
        ["V1.-", "R2.2", "0"],
      ],
    );
    const result = solveCircuitDcSweep(input, componentFor, {
      source: "v1",
      start: 0,
      stop: 10,
      points: 11,
    });
    if (!result.ok) throw new Error(result.issues[0]?.message);
    const mid = result.nets.find((n) => n.name === "N_R1_2");
    expect(mid?.voltages.map((v) => Number(v.toFixed(12)))).toEqual(
      result.values.map((v) => v * 0.75),
    );
    // SPICE sign: the source delivers, so its current is negative (V / 4 kΩ).
    expect(result.sourceCurrent[10]).toBeCloseTo(-10 / 4000, 15);
  });

  it("every step equals a DC solve at that value (a diode's knee)", () => {
    const result = solveCircuitDcSweep(diodeCircuit(), componentFor, {
      source: "v1",
      start: -2,
      stop: 5,
      points: 36,
    });
    if (!result.ok) throw new Error(result.issues[0]?.message);
    const anode = result.nets.find((n) => n.name === "N_D1_a");
    for (const k of [0, 10, 14, 20, 35]) {
      const value = result.values[k] ?? 0;
      const single = solveCircuitDc(diodeCircuit(value), componentFor);
      if (!single.ok) throw new Error("dc failed");
      const expected = single.nets.find((n) => n.name === "N_D1_a")?.voltage ?? Number.NaN;
      expect(Math.abs((anode?.voltages[k] ?? 0) - expected)).toBeLessThan(1e-9);
    }
    // Reverse: the anode follows the source; forward: it stops near 0.7 V.
    expect(anode?.voltages[0]).toBeCloseTo(-2, 4); // a few nA of leakage through 1 kΩ
    expect(anode?.voltages[35]).toBeGreaterThan(0.6);
    expect(anode?.voltages[35]).toBeLessThan(0.8);
  });

  it("explains a bad setup in plain words", () => {
    const run = (o: Partial<Parameters<typeof solveCircuitDcSweep>[2]>) =>
      solveCircuitDcSweep(diodeCircuit(), componentFor, {
        source: "v1",
        start: 0,
        stop: 5,
        points: 11,
        ...o,
      });
    const message = (r: ReturnType<typeof solveCircuitDcSweep>) =>
      r.ok ? "" : (r.issues[0]?.message ?? "");
    expect(message(run({ source: "r1" }))).toBe("R1 cannot be swept.");
    expect(message(run({ source: "x" }))).toBe("Choose the source to sweep.");
    expect(message(run({ points: 1 }))).toBe("The sweep needs 2 to 1001 points.");
    expect(message(run({ points: 2.5 }))).toBe("The sweep needs 2 to 1001 points.");
    expect(message(run({ stop: 1e9 }))).toBe("V1 cannot be set to 1000000000.");
    expect(message(run({ start: Number.NaN }))).toBe("V1 cannot be set to that value.");
  });
});
