/**
 * Day 28 "done when": the same circuit gives the same answers in our engine and in SPICE (ADR 024).
 * The reference values come from real ngspice-47 (`scripts/spice-reference.mjs`, re-checked in CI).
 */
import { describe, expect, it } from "vitest";
import { solveCircuitDc } from "../circuit/dc";
import { componentFor } from "../parts/registry";
import reference from "./reference/dc.json";
import { ALL_REFERENCE_CIRCUITS } from "./reference-circuits";

/**
 * Node voltages agree within 10 µV or 0.001 %, whichever is larger (ADR 024). Measured on Day 28:
 * 1.25 µV at most, once ngspice itself is run with tight tolerances.
 */
const tolerance = (v: number) => Math.max(10e-6, 1e-5 * Math.abs(v));

const circuits = reference.circuits as Record<string, Record<string, number>>;

describe("our engine vs ngspice: DC operating point (ADR 024)", () => {
  it("covers every reference circuit", () => {
    expect(Object.keys(circuits).sort()).toEqual(ALL_REFERENCE_CIRCUITS.map((r) => r.id).sort());
    expect(reference.generatedBy).toMatch(/ngspice-47/);
  });

  for (const ref of ALL_REFERENCE_CIRCUITS) {
    it(`${ref.id}: ${ref.title}`, () => {
      const result = solveCircuitDc(ref.input, componentFor);
      if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
      const spice = circuits[ref.id] ?? {};
      expect(Object.keys(spice).length).toBeGreaterThan(0);
      for (const [net, expected] of Object.entries(spice)) {
        const ours = result.nets.find((n) => n.name === net)?.voltage;
        expect(ours, `${ref.id} ${net}`).toBeDefined();
        const diff = Math.abs((ours ?? Number.NaN) - expected);
        expect(diff, `${ref.id} ${net}: ours ${ours}, ngspice ${expected}`).toBeLessThanOrEqual(
          tolerance(expected),
        );
      }
    });
  }
});
