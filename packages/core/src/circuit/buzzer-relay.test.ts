import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import type { CircuitInput } from "./netlist";
import { testCircuit, type TestPart } from "./testing";
import { createCircuitTransient, type TransientRun } from "./transient";

/** Day 23: the active buzzer (ADR 019 §3) and the SPDT relay (ADR 019 §5). */

function dc(input: CircuitInput) {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const value = (designator: string, key: string) =>
    result.parts.find((p) => p.designator === designator)?.readouts.find((r) => r.key === key)
      ?.value ?? Number.NaN;
  return { value, issues: result.issues.map((i) => i.message) };
}

function start(input: CircuitInput): TransientRun {
  const started = createCircuitTransient(input, componentFor);
  if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
  return started.run;
}

const read = (run: TransientRun, designator: string, key: string) =>
  run
    .sample()
    .parts.find((p) => p.designator === designator)
    ?.readouts.find((r) => r.key === key)?.value ?? Number.NaN;

describe("active buzzer", () => {
  const across = (voltage: number) =>
    testCircuit(
      [
        ["V1", "source.dc-voltage", { voltage }],
        ["BZ1", "buzzer.active"],
      ],
      [
        ["V1.+", "BZ1.+"],
        ["V1.-", "BZ1.-", "0"],
      ],
    );

  it("draws its rated 30 mA at 5 V and sounds at full loudness", () => {
    const { value, issues } = dc(across(5));
    expect(value("BZ1", "current")).toBeCloseTo(0.03, 12);
    expect(value("BZ1", "sound")).toBeCloseTo(1, 12);
    expect(issues).toEqual([]);
  });

  it("is silent below 3 V although current flows", () => {
    const { value } = dc(across(2.5));
    expect(value("BZ1", "sound")).toBe(0);
    expect(value("BZ1", "current")).toBeCloseTo(0.015, 12);
    expect(dc(across(3)).value("BZ1", "sound")).toBeCloseTo(0.6, 12);
  });

  it("blocks and stays silent when connected the wrong way round", () => {
    const { value } = dc(across(-5));
    expect(value("BZ1", "sound")).toBe(0);
    expect(value("BZ1", "current")).toBeCloseTo(-5e-6, 12);
  });

  it("warns above its 7 V maximum", () => {
    const { issues } = dc(across(9));
    expect(issues).toContain("BZ1 is beyond its rating: 9 V of 7 V.");
  });
});

describe("relay (SPDT)", () => {
  /** Coil from V1 through SW1; V2 12 V on COM; R1 on NO, R2 on NC (100 Ω each). */
  const relay = (coil: number, opts: { closed?: boolean; flyback?: boolean } = {}) => {
    const parts: TestPart[] = [
      ["V1", "source.dc-voltage", { voltage: coil }],
      ["SW1", "switch.spst", { closed: opts.closed ?? true }],
      ["K1", "relay.spdt"],
      ["V2", "source.dc-voltage", { voltage: 12 }],
      ["R1", "resistor", { resistance: 100 }],
      ["R2", "resistor", { resistance: 100 }],
    ];
    if (opts.flyback) parts.push(["D1", "diode.1n4007"]);
    return testCircuit(parts, [
      ["V1.+", "SW1.1"],
      ["SW1.2", "K1.a1", ...(opts.flyback ? ["D1.k"] : [])],
      ["V1.-", "K1.a2", "V2.-", "R1.2", "R2.2", "0", ...(opts.flyback ? ["D1.a"] : [])],
      ["V2.+", "K1.com"],
      ["K1.no", "R1.1"],
      ["K1.nc", "R2.1"],
    ]);
  };

  it("pulls in at its rated coil voltage: COM moves from NC to NO", () => {
    const on = dc(relay(5));
    expect(on.value("K1", "energised")).toBe(1);
    expect(on.value("K1", "coilCurrent")).toBeCloseTo(5 / 70.001, 9); // + SW1's 1 mΩ
    expect(on.value("R1", "current")).toBeCloseTo(12 / 100.1, 6);
    expect(Math.abs(on.value("R2", "current"))).toBeLessThan(1e-6);
    const off = dc(relay(5, { closed: false }));
    expect(off.value("K1", "energised")).toBe(0);
    expect(off.value("R2", "current")).toBeCloseTo(12 / 100.1, 6);
    expect(Math.abs(off.value("R1", "current"))).toBeLessThan(1e-6);
  });

  it("stays at rest below its 75 % pull-in voltage", () => {
    expect(dc(relay(3.7)).value("K1", "energised")).toBe(0);
    expect(dc(relay(3.8)).value("K1", "energised")).toBe(1);
  });

  it("warns when its contact carries more than its 10 A rating", () => {
    const heavy = testCircuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["K1", "relay.spdt"],
        ["V2", "source.dc-voltage", { voltage: 12 }],
        ["R1", "resistor", { resistance: 1, powerRating: 1000 }],
      ],
      [
        ["V1.+", "K1.a1"],
        ["V1.-", "K1.a2", "V2.-", "R1.2", "0"],
        ["V2.+", "K1.com"],
        ["K1.no", "R1.1"],
      ],
    );
    expect(dc(heavy).issues.some((m) => m.startsWith("K1 is beyond its rating"))).toBe(true);
  });

  it("in Run moves its contact the operate time after the coil current reaches pull-in", () => {
    const run = start(relay(5));
    // Coil τ = L/R = 0.1/70; 75 % of the final current after τ·ln 4 ≈ 1.98 ms, + 10 ms operate.
    const moves = (0.1 / 70) * Math.log(4) + 0.01;
    run.advanceTo(moves - 0.5e-3);
    expect(read(run, "K1", "energised")).toBe(0);
    expect(read(run, "R2", "current")).toBeCloseTo(12 / 100.1, 6);
    run.advanceTo(moves + 0.5e-3);
    expect(read(run, "K1", "energised")).toBe(1);
    expect(read(run, "R1", "current")).toBeCloseTo(12 / 100.1, 6);
  });

  it("releases 5 ms after its coil is switched off; a flyback diode makes it later", () => {
    /** Pulled in at each of the times (s after the switch opens). */
    const pulledAt = (flyback: boolean, times: readonly number[]) => {
      const run = start(relay(5, { flyback }));
      run.advanceTo(0.05);
      expect(read(run, "K1", "energised")).toBe(1);
      expect(run.setProps([{ part: "sw1", key: "closed", value: false }]).ok).toBe(true);
      return times.map((t) => {
        expect(run.advanceTo(0.05 + t).ok).toBe(true);
        return read(run, "K1", "energised");
      });
    };
    // Without a diode the coil current is gone within microseconds: 5 ms release time.
    expect(pulledAt(false, [4.9e-3, 5.2e-3])).toEqual([1, 0]);
    // With the diode it dies away over ≈ 2 ms (τ = L/R) before the 5 ms start.
    expect(pulledAt(true, [6.5e-3, 8.5e-3])).toEqual([1, 0]);
  });

});
