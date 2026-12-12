import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import type { CircuitInput } from "./netlist";
import { testCircuit } from "./testing";
import { createCircuitTransient } from "./transient";

/** Day 24: power parts (ADR 020) — battery, linear regulators. */

function dc(input: CircuitInput) {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const part = (designator: string) => result.parts.find((p) => p.designator === designator);
  const value = (designator: string, key: string) =>
    part(designator)?.readouts.find((r) => r.key === key)?.value ?? Number.NaN;
  return { value, part, issues: result.issues.map((i) => i.message) };
}

describe("battery (EMF + internal resistance)", () => {
  const loaded = (load: number, props: Record<string, number> = {}) =>
    testCircuit(
      [
        ["BT1", "source.battery", props],
        ["R1", "resistor", { resistance: load, powerRating: 100 }],
      ],
      [
        ["BT1.+", "R1.1"],
        ["BT1.-", "R1.2", "0"],
      ],
    );

  it("a 9 V block (1.7 Ω) into 100 Ω: 88.50 mA, 8.850 V at its terminals", () => {
    const r = dc(loaded(100));
    const current = 9 / 101.7;
    expect(r.value("BT1", "current")).toBeCloseTo(current, 9);
    expect(r.value("BT1", "voltage")).toBeCloseTo(9 - 1.7 * current, 9);
    expect(r.value("R1", "voltage")).toBeCloseTo(8.8496, 4);
    expect(r.value("BT1", "loss")).toBeCloseTo(current * current * 1.7, 9);
    expect(r.value("BT1", "power")).toBeCloseTo(current * (9 - 1.7 * current), 9);
    // 550 mAh at 88.5 mA: 6.215 h.
    expect(r.value("BT1", "runtime") / 3600).toBeCloseTo(0.55 / current, 6);
    expect(r.issues).toEqual([]);
    // Current leaves at + and comes back at − (the current-flow dots).
    expect(r.part("BT1")?.pinCurrents[0]).toBeCloseTo(-current, 9);
    expect(r.part("BT1")?.pinCurrents[1]).toBeCloseTo(current, 9);
  });

  it("with no load it shows its full voltage and no time to empty", () => {
    const input = testCircuit(
      [
        ["BT1", "source.battery"],
        ["R1", "resistor", { resistance: 1e12 }],
      ],
      [
        ["BT1.+", "R1.1"],
        ["BT1.-", "R1.2", "0"],
      ],
    );
    const r = dc(input);
    expect(r.value("BT1", "voltage")).toBeCloseTo(9, 6);
    expect(r.value("BT1", "runtime")).toBeNaN();
  });

  it("short-circuited, its own resistance limits the current: 5.26 A, over its 1 A rating", () => {
    const r = dc(loaded(0.001));
    expect(r.value("BT1", "current")).toBeCloseTo(9 / 1.701, 6);
    expect(r.value("BT1", "voltage")).toBeLessThan(0.01);
    expect(r.issues).toEqual(["BT1 is beyond its rating: 5.29 A of 1 A."]);
  });

  it("two batteries in parallel are allowed: 9 V and 8 V share a 0.294 A circulating current", () => {
    const input = testCircuit(
      [
        ["BT1", "source.battery"],
        ["BT2", "source.battery", { voltage: 8 }],
      ],
      [
        ["BT1.+", "BT2.+"],
        ["BT1.-", "BT2.-", "0"],
      ],
    );
    const r = dc(input);
    expect(r.value("BT1", "current")).toBeCloseTo(1 / 3.4, 9);
    expect(r.value("BT2", "current")).toBeCloseTo(-1 / 3.4, 9); // being charged
    expect(r.value("BT1", "voltage")).toBeCloseTo(8.5, 9);
  });

  it("a LiPo cell (3.7 V, 50 mΩ) hardly sags at 1 A: 3.65 V", () => {
    const r = dc(loaded(3.65, { voltage: 3.7, internalResistance: 0.05, maxCurrent: 20 }));
    expect(r.value("BT1", "current")).toBeCloseTo(1, 9);
    expect(r.value("BT1", "voltage")).toBeCloseTo(3.65, 9);
  });

  it("Run gives the same values as DC", () => {
    const started = createCircuitTransient(loaded(100), componentFor);
    if (!started.ok) throw new Error("did not start");
    expect(started.run.advanceTo(0.01).ok).toBe(true);
    const voltage = started.run
      .sample()
      .parts.find((p) => p.designator === "BT1")
      ?.readouts.find((r) => r.key === "voltage")?.value;
    expect(voltage).toBeCloseTo(9 - (1.7 * 9) / 101.7, 6);
  });
});

describe("linear regulators (7805, AMS1117-3.3)", () => {
  /** V1 → U1 IN; U1 OUT → R1 → ground; U1 GND to ground. */
  const regulator = (
    type: string,
    input: number,
    load: number | null,
    extra: [string, string, Record<string, number>][] = [],
  ) =>
    testCircuit(
      [
        ["V1", "source.dc-voltage", { voltage: input }],
        ["U1", type],
        ["R1", "resistor", { resistance: load ?? 1e12, powerRating: 100 }],
        ...extra,
      ],
      [
        ["V1.+", "U1.in"],
        ["U1.out", "R1.1"],
        ["V1.-", "U1.gnd", "R1.2", "0"],
      ],
    );
  const U7805 = "regulator.7805";
  const AMS = "regulator.ams1117-3v3";

  it("7805: 5.000 V with no load, 9 V in; ground current 5 mA", () => {
    const r = dc(regulator(U7805, 9, null));
    expect(r.value("U1", "vout")).toBeCloseTo(5, 4);
    expect(r.value("U1", "ground")).toBeCloseTo(0.005, 4);
    expect(r.value("V1", "current")).toBeCloseTo(-0.005, 4);
    expect(r.issues).toEqual([]);
  });

  it("7805 at 100 mA: 4.999 V (10 mΩ), 105 mA from the supply, 0.445 W of heat", () => {
    const r = dc(regulator(U7805, 9, 50));
    expect(r.value("U1", "vout")).toBeCloseTo(5 - 0.1 / 100, 3);
    expect(r.value("U1", "current")).toBeCloseTo(0.09998, 4);
    expect(r.value("V1", "current")).toBeCloseTo(-0.105, 4);
    // The pass element carries the load and the 1 mA divider.
    expect(r.value("U1", "power")).toBeCloseTo(4 * 0.101 + 9 * 0.004 + 5 * 0.001, 3);
    expect(r.issues).toEqual([]);
  });

  it("line regulation: the same 5 V from 7.5 V and from 25 V in", () => {
    const low = dc(regulator(U7805, 7.5, 50)).value("U1", "vout");
    const high = dc(regulator(U7805, 25, 50)).value("U1", "vout");
    expect(Math.abs(high - low)).toBeLessThan(1e-4);
  });

  it("7805 in dropout (6 V in): the output follows the input 1.7 V lower, and it warns", () => {
    const r = dc(regulator(U7805, 6, 50));
    const out = r.value("U1", "vout");
    // (6 − 1.7 − V)/0.3 Ω = V/50 Ω + 1 mA·V/5 V  →  V ≈ 4.27 V
    expect(out).toBeCloseTo(4.3 / (1 + 0.3 / 50 + 0.3 * 0.0002), 2);
    expect(r.issues).toEqual(["U1 cannot hold 5 V: IN is 6 V, it needs at least 7 V."]);
  });

  it("7805 short-circuited: its current limit holds 2.2 A and it overheats", () => {
    const r = dc(regulator(U7805, 9, 0.01));
    expect(r.value("U1", "current")).toBeCloseTo(2.2, 1);
    expect(r.value("U1", "power")).toBeGreaterThan(19);
    expect(r.issues[0]).toMatch(/^U1 is beyond its rating: 19\.\d W of 2 W\.$/);
  });

  it("with no input it gives nothing (and says why)", () => {
    const r = dc(regulator(U7805, 0, 50));
    expect(Math.abs(r.value("U1", "vout"))).toBeLessThan(0.01);
    expect(r.issues).toEqual(["U1 cannot hold 5 V: IN is 0 V, it needs at least 7 V."]);
  });

  it("AMS1117-3.3: 3.3 V at 500 mA from 5 V (an ESP32 rail), 0.87 W", () => {
    const r = dc(regulator(AMS, 5, 6.6));
    expect(r.value("U1", "vout")).toBeCloseTo(3.3 - 0.5 / 100, 3);
    expect(r.value("U1", "power")).toBeCloseTo(1.705 * 0.5 + 5 * 0.004 + 3.3 * 0.001, 2);
    expect(r.issues).toEqual([]);
  });

  it("AMS1117-3.3 from 4 V at 500 mA: in dropout (needs 4.4 V)", () => {
    const r = dc(regulator(AMS, 4, 6.6));
    // (4 − 0.95 − V)/0.19 Ω = V/6.6 Ω + 0.3 mA  →  V ≈ 2.96 V
    expect(r.value("U1", "vout")).toBeCloseTo(3.05 / (1 + 0.19 / 6.6 + 0.19 / 3300), 2);
    expect(r.issues).toEqual(["U1 cannot hold 3.3 V: IN is 4 V, it needs at least 4.4 V."]);
  });

  it("AMS1117-3.3 on 20 V warns about its 15 V input rating", () => {
    const r = dc(regulator(AMS, 20, null));
    expect(r.value("U1", "vout")).toBeCloseTo(3.3, 3);
    expect(r.issues).toEqual(["U1 is beyond its rating: 20 V of 15 V."]);
  });

  it("an external voltage pushed onto OUT draws nothing back (it only sources)", () => {
    const input = testCircuit(
      [
        ["V1", "source.dc-voltage", { voltage: 9 }],
        ["U1", U7805],
        ["V2", "source.dc-voltage", { voltage: 6 }],
        ["R1", "resistor", { resistance: 10, powerRating: 100 }],
      ],
      [
        ["V1.+", "U1.in"],
        ["U1.out", "R1.1"],
        ["V2.+", "R1.2"],
        ["V1.-", "U1.gnd", "V2.-", "0"],
      ],
    );
    const r = dc(input);
    // 6 V through 10 Ω into OUT: only the feedback divider (1 mA at 5 V) takes current.
    expect(r.value("R1", "current")).toBeCloseTo(-0.0012, 4);
  });

  it("Run gives the same 3.3 V rail as DC", () => {
    const started = createCircuitTransient(regulator(AMS, 5, 33), componentFor);
    if (!started.ok) throw new Error("did not start");
    expect(started.run.advanceTo(0.01).ok).toBe(true);
    const vout = started.run
      .sample()
      .parts.find((p) => p.designator === "U1")
      ?.readouts.find((r) => r.key === "vout")?.value;
    expect(vout).toBeCloseTo(3.299, 3);
  });
});

describe("3.3 V rail (Day 24 done when)", () => {
  it("a 9 V battery → 7805 (5 V) → AMS1117-3.3 → 66 Ω: 5.00 V and 3.30 V, 50 mA", () => {
    const input = testCircuit(
      [
        ["BT1", "source.battery"],
        ["U1", "regulator.7805"],
        ["U2", "regulator.ams1117-3v3"],
        ["R1", "resistor", { resistance: 66 }],
      ],
      [
        ["BT1.+", "U1.in"],
        ["U1.out", "U2.in"],
        ["U2.out", "R1.1"],
        ["BT1.-", "U1.gnd", "U2.gnd", "R1.2", "0"],
      ],
    );
    const r = dc(input);
    expect(r.value("U1", "vout")).toBeCloseTo(5, 2);
    expect(r.value("U2", "vout")).toBeCloseTo(3.3, 2);
    expect(r.value("R1", "current")).toBeCloseTo(0.05, 3);
    // The battery delivers the load and both ground currents: 50 + 5 + 5 mA.
    expect(r.value("BT1", "current")).toBeCloseTo(0.06, 3);
    expect(r.issues).toEqual([]);
    const started = createCircuitTransient(input, componentFor);
    if (!started.ok) throw new Error("did not start");
    expect(started.run.advanceTo(0.01).ok).toBe(true);
  });
});

describe("fuse (I²t thermal model)", () => {
  /** V1 → F1 → R1 → ground. */
  const fused = (voltage: number, load: number, props: Record<string, number | string> = {}) =>
    testCircuit(
      [
        ["V1", "source.dc-voltage", { voltage }],
        ["F1", "fuse", props],
        ["R1", "resistor", { resistance: load, powerRating: 1000 }],
      ],
      [
        ["V1.+", "F1.1"],
        ["F1.2", "R1.1"],
        ["V1.-", "R1.2", "0"],
      ],
    );
  const run = (input: CircuitInput) => {
    const started = createCircuitTransient(input, componentFor);
    if (!started.ok) throw new Error("did not start");
    return started.run;
  };
  const read = (r: ReturnType<typeof run>, key: string) =>
    r
      .sample()
      .parts.find((p) => p.designator === "F1")
      ?.readouts.find((x) => x.key === key)?.value ?? Number.NaN;

  it("DC: a 1 A fuse is 0.1 Ω; 891 mA flows, 35 % of its melting heat, no warning", () => {
    const r = dc(fused(9, 10));
    const current = 9 / 10.1;
    expect(r.value("F1", "current")).toBeCloseTo(current, 9);
    expect(r.value("F1", "voltage")).toBeCloseTo(current * 0.1, 9);
    expect(r.value("F1", "load")).toBeCloseTo(current, 9);
    expect(r.value("F1", "heat")).toBeCloseTo((current * current) / 2.25, 9);
    expect(r.issues).toEqual([]);
  });

  it("DC: 1.19 A is beyond its rating; 1.78 A would blow it", () => {
    expect(dc(fused(9, 7.5)).issues).toEqual(["F1 is beyond its rating: 1.18 A of 1 A."]);
    expect(dc(fused(9, 5)).issues).toEqual(["F1 would blow: 1.76 A flows, its rating is 1 A."]);
  });

  it("Run: 10 A through a fast 1 A fuse blows it at 5.06 ms; it then stays open", () => {
    const r = run(fused(10, 0.9));
    expect(r.advanceTo(0.005).ok).toBe(true);
    expect(read(r, "blown")).toBe(0);
    expect(read(r, "current")).toBeCloseTo(10, 6);
    // τ = 0.5 s / 2.25; t = τ·ln(100 / (100 − 2.25))
    expect(r.advanceTo(0.0052).ok).toBe(true);
    expect(read(r, "blown")).toBe(1);
    expect(Math.abs(read(r, "current"))).toBeLessThan(1e-7);
    expect(r.advanceTo(0.1).ok).toBe(true);
    expect(read(r, "blown")).toBe(1);
  });

  it("Run: it blows exactly when the I²t model says (breakpoint), fast and slow", () => {
    const blowTime = (voltage: number, speed: string) => {
      const r = run(fused(voltage, 0.9, { speed }));
      let t = 0;
      while (read(r, "blown") === 0 && t < 3) {
        t += 1e-4;
        expect(r.advanceTo(t).ok).toBe(true);
      }
      return t;
    };
    const tauFast = 0.5 / 2.25;
    const tauSlow = 3 / 2.25;
    expect(blowTime(10, "fast")).toBeCloseTo(tauFast * Math.log(100 / 97.75), 3);
    expect(blowTime(2, "fast")).toBeCloseTo(tauFast * Math.log(4 / 1.75), 3);
    expect(blowTime(10, "slow")).toBeCloseTo(tauSlow * Math.log(100 / 97.75), 3);
  });

  it("Run: 1.4 A (under 1.5× its rating) never blows; its heat settles at 87 %", () => {
    const r = run(fused(1.4, 0.9));
    expect(r.advanceTo(3).ok).toBe(true);
    expect(read(r, "blown")).toBe(0);
    expect(read(r, "heat")).toBeCloseTo(1.96 / 2.25, 3);
  });
});

describe("fused 3.3 V rail: a short on the 5 V rail blows the fuse (Day 24 example)", () => {
  const rail = (closed: boolean) =>
    testCircuit(
      [
        ["BT1", "source.battery"],
        ["F1", "fuse"],
        ["U1", "regulator.7805"],
        ["U2", "regulator.ams1117-3v3"],
        ["R1", "resistor", { resistance: 66 }],
        ["SW1", "switch.spst", { closed }],
        ["R2", "resistor", { resistance: 1, powerRating: 25 }],
      ],
      [
        ["BT1.+", "F1.1"],
        ["F1.2", "U1.in"],
        ["U1.out", "U2.in", "SW1.1"],
        ["SW1.2", "R2.1"],
        ["U2.out", "R1.1"],
        ["BT1.-", "U1.gnd", "U2.gnd", "R1.2", "R2.2", "0"],
      ],
    );

  it("normal: 60 mA through the fuse, 6 mV across it, no warning", () => {
    const r = dc(rail(false));
    expect(r.value("F1", "current")).toBeCloseTo(0.06, 3);
    expect(r.value("U2", "vout")).toBeCloseTo(3.3, 2);
    expect(r.issues).toEqual([]);
  });

  it("shorted: the 7805 limits at 2.2 A, and the DC result says the fuse would blow", () => {
    const r = dc(rail(true));
    expect(r.value("U1", "current")).toBeCloseTo(2.2, 2);
    expect(r.issues).toContain("F1 would blow: 2.2 A flows, its rating is 1 A.");
  });

  it("Run: the switch closes while it runs; the fuse blows 139 ms later and both rails go dead", () => {
    const started = createCircuitTransient(rail(false), componentFor);
    if (!started.ok) throw new Error("did not start");
    const run = started.run;
    const value = (designator: string, key: string) =>
      run
        .sample()
        .parts.find((p) => p.designator === designator)
        ?.readouts.find((r) => r.key === key)?.value ?? Number.NaN;
    expect(run.advanceTo(0.05).ok).toBe(true);
    expect(value("U2", "vout")).toBeCloseTo(3.3, 2);
    expect(run.setProps([{ part: "sw1", key: "closed", value: true }]).ok).toBe(true);
    expect(run.advanceTo(0.18).ok).toBe(true);
    expect(value("F1", "blown")).toBe(0);
    expect(run.advanceTo(0.2).ok).toBe(true);
    expect(value("F1", "blown")).toBe(1);
    expect(value("U1", "vout")).toBeCloseTo(0, 3);
    expect(value("U2", "vout")).toBeCloseTo(0, 3);
    // Opening the switch again does not mend it.
    expect(run.setProps([{ part: "sw1", key: "closed", value: false }]).ok).toBe(true);
    expect(run.advanceTo(0.3).ok).toBe(true);
    expect(value("F1", "blown")).toBe(1);
  });
});
