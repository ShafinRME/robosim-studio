import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { speedBudget } from "../speed-budget";
import { solveCircuitDc } from "./dc";
import type { CircuitInput } from "./netlist";
import { circuit } from "./testing";
import { createCircuitTransient } from "./transient";

/**
 * Day 22 performance: transistor and op-amp circuits stay quick enough for the worker on an 8 GB
 * laptop (Low-end mode only sends fewer snapshots; the solver work is the same).
 */

/** `stages` NPN inverters in a chain: each collector drives the next base through 10 kΩ. */
function inverterChain(stages: number): CircuitInput {
  const parts: [string, string, Record<string, number>?][] = [
    ["V1", "source.dc-voltage", { voltage: 5 }],
  ];
  const nets: string[][] = [["V1.-", "0"]];
  const supply = ["V1.+"];
  let drive = "V1.+";
  for (let s = 1; s <= stages; s++) {
    parts.push(
      [`RB${s}`, "resistor", { resistance: 10_000 }],
      [`RC${s}`, "resistor", { resistance: 1_000 }],
      [`Q${s}`, "transistor.2n3904"],
    );
    nets.push([drive, `RB${s}.1`], [`RB${s}.2`, `Q${s}.b`], [`RC${s}.2`, `Q${s}.c`]);
    nets[0]?.push(`Q${s}.e`);
    supply.push(`RC${s}.1`);
    drive = `Q${s}.c`;
  }
  nets.push(supply);
  return circuit(parts, nets);
}

describe("speed: transistor and op-amp circuits", () => {
  it("40 chained NPN inverters solve in DC in well under a second, alternating on/off", () => {
    const input = inverterChain(40);
    const start = Date.now();
    const result = solveCircuitDc(input, componentFor);
    const elapsed = Date.now() - start;
    if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
    expect(elapsed).toBeLessThan(speedBudget(500));
    const vce = (n: number) =>
      result.parts.find((p) => p.designator === `Q${n}`)?.readouts.find((r) => r.key === "vce")
        ?.value ?? NaN;
    // Q1 is driven high → saturated; Q2 sees ≈ 0.1 V → off; and so on down the chain.
    expect(vce(1)).toBeLessThan(0.2);
    expect(vce(2)).toBeGreaterThan(4.5);
    expect(vce(39)).toBeLessThan(0.2);
    expect(vce(40)).toBeGreaterThan(4.5);
  });

  it("an LM358 amplifier and a CE stage run 20 ms of a 1 kHz sine in under a second", () => {
    const started = createCircuitTransient(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 12 }],
          [
            "XFG1",
            "source.function-generator",
            { waveform: "sine", frequency: 1000, amplitude: 0.1, offset: 1.7 },
          ],
          ["RF", "resistor", { resistance: 100_000 }],
          ["RG", "resistor", { resistance: 10_000 }],
          ["U1", "opamp.lm358"],
          ["RC", "resistor", { resistance: 4_700 }],
          ["RE", "resistor", { resistance: 1_000 }],
          ["Q1", "transistor.2n3904"],
        ],
        [
          ["XFG1.+", "Q1.b"],
          ["V1.+", "RC.1", "U1.v+"],
          ["RC.2", "Q1.c", "U1.+"],
          ["Q1.e", "RE.1"],
          ["U1.-", "RF.1", "RG.1"],
          ["RF.2", "U1.out"],
          ["V1.-", "XFG1.-", "RE.2", "RG.2", "U1.v-", "0"],
        ],
      ),
      componentFor,
    );
    if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
    const begin = Date.now();
    for (let k = 1; k <= 20; k++) expect(started.run.advanceTo(k * 1e-3).ok).toBe(true);
    expect(Date.now() - begin).toBeLessThan(speedBudget(1_000));
    // A few hundred steps per period is plenty for a smooth trace, never tens of thousands.
    expect(started.run.stats.accepted / 20).toBeLessThan(2_000);
  });
});
