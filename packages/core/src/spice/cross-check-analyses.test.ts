/**
 * Day 28 "done when", part 2: our DC sweep and AC analysis agree with ngspice-47's `.dc` and `.ac`
 * on the same circuits (ADR 024 §5). Reference values: `scripts/spice-reference.mjs`, re-checked in CI.
 */
import { describe, expect, it } from "vitest";
import { solveCircuitAc } from "../circuit/ac";
import { solveCircuitDcSweep } from "../circuit/sweep";
import { componentFor } from "../parts/registry";
import reference from "./reference/analyses.json";
import {
  ALL_REFERENCE_CIRCUITS,
  REFERENCE_AC,
  REFERENCE_SWEEPS,
  type ReferenceCircuit,
} from "./reference-circuits";

type Sweep = { sweep: number[]; nets: Record<string, number[]> };
type Ac = { frequencies: number[]; nets: Record<string, { re: number[]; im: number[] }> };
const sweeps = reference.dcSweep as Record<string, Sweep>;
const acs = reference.ac as Record<string, Ac>;

/** Same rule as the operating point: 10 µV or 0.001 %, whichever is larger (ADR 024). */
const voltageTolerance = (v: number) => Math.max(10e-6, 1e-5 * Math.abs(v));
/**
 * AC: the phasor difference within 0.001 % of the larger of the two, or 1e-9 (an input of 1 V
 * makes every phasor a gain): far below anything a Bode plot can show (0.0001 dB, 0.0006°).
 */
const acTolerance = (a: number, b: number) => Math.max(1e-9, 1e-5 * Math.max(a, b));

function circuitOf(id: string): ReferenceCircuit {
  const found = ALL_REFERENCE_CIRCUITS.find((c) => c.id === id);
  if (!found) throw new Error(`no circuit ${id}`);
  return found;
}
const idOf = (ref: ReferenceCircuit, designator: string) =>
  ref.input.parts.find((p) => p.designator === designator)?.id ?? "";

describe("our engine vs ngspice: DC sweep (ADR 024 §5)", () => {
  it("covers every reference sweep", () => {
    expect(Object.keys(sweeps).sort()).toEqual(
      REFERENCE_SWEEPS.map((s) => `${s.circuit}--dc-${s.source}`).sort(),
    );
    expect(reference.generatedBy).toMatch(/ngspice-47/);
  });

  for (const s of REFERENCE_SWEEPS) {
    const key = `${s.circuit}--dc-${s.source}`;
    it(key, () => {
      const ref = circuitOf(s.circuit);
      const spice = sweeps[key] as Sweep;
      const result = solveCircuitDcSweep(ref.input, componentFor, {
        source: idOf(ref, s.source),
        start: s.start,
        stop: s.stop,
        points: spice.sweep.length,
      });
      if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
      result.values.forEach((v, k) => expect(v).toBeCloseTo(spice.sweep[k] ?? Number.NaN, 9));
      for (const [net, values] of Object.entries(spice.nets)) {
        const ours = result.nets.find((n) => n.name === net)?.voltages;
        expect(ours, `${key} ${net}`).toBeDefined();
        values.forEach((expected, k) => {
          const diff = Math.abs((ours?.[k] ?? Number.NaN) - expected);
          expect(
            diff,
            `${key} ${net} step ${k}: ours ${ours?.[k]}, ngspice ${expected}`,
          ).toBeLessThanOrEqual(voltageTolerance(expected));
        });
      }
    });
  }
});

describe("our engine vs ngspice: AC analysis (ADR 024 §5)", () => {
  it("covers every reference AC analysis", () => {
    expect(Object.keys(acs).sort()).toEqual(
      REFERENCE_AC.map((a) => `${a.circuit}--ac-${a.input}`).sort(),
    );
  });

  for (const a of REFERENCE_AC) {
    const key = `${a.circuit}--ac-${a.input}`;
    it(key, () => {
      const ref = circuitOf(a.circuit);
      const spice = acs[key] as Ac;
      const result = solveCircuitAc(ref.input, componentFor, {
        input: idOf(ref, a.input),
        start: a.start,
        stop: a.stop,
        pointsPerDecade: a.pointsPerDecade,
      });
      if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
      expect(result.frequencies).toHaveLength(spice.frequencies.length);
      result.frequencies.forEach((f, k) =>
        expect(Math.abs(f - (spice.frequencies[k] ?? 0))).toBeLessThanOrEqual(1e-9 * f),
      );
      for (const [net, { re, im }] of Object.entries(spice.nets)) {
        const ours = result.nets.find((n) => n.name === net);
        expect(ours, `${key} ${net}`).toBeDefined();
        re.forEach((r, k) => {
          const i = im[k] ?? 0;
          const or = ours?.re[k] ?? Number.NaN;
          const oi = ours?.im[k] ?? Number.NaN;
          const diff = Math.hypot(or - r, oi - i);
          expect(
            diff,
            `${key} ${net} at ${spice.frequencies[k]} Hz: ours ${or}${oi >= 0 ? "+" : ""}${oi}j, ngspice ${r}${i >= 0 ? "+" : ""}${i}j`,
          ).toBeLessThanOrEqual(acTolerance(Math.hypot(or, oi), Math.hypot(r, i)));
        });
      }
    });
  }
});
