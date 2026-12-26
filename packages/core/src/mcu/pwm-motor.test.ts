import { describe, expect, it } from "vitest";
import { createCircuitTransient, type TransientAccuracy } from "../circuit/transient";
import { circuit } from "../circuit/testing";
import { inputWithSettings } from "../examples/check";
import { exampleById, exampleProject } from "../examples/examples";
import { componentFor } from "../parts/registry";
import { accuracyFor, createCosim, startBoards } from "./cosim";

/** The *Motor speed (PWM)* example (ADR 036 §1): a PWM pin, a MOSFET, a coil, a flyback diode. */
const motorInput = () => inputWithSettings(exampleProject(exampleById("arduino-motor-pwm")!));

/** Runs it to `from`, then records M1 for ten PWM periods. */
function measure(accuracy: TransientAccuracy, from = 0.25) {
  const input = motorInput();
  const started = createCircuitTransient(input, componentFor, accuracy);
  if (!started.ok) throw new Error(JSON.stringify(started.issues));
  const boards = startBoards(input);
  if (!boards.ok) throw new Error(boards.message);
  const { run } = started;
  const cosim = createCosim(run, boards.boards);
  expect(cosim.advanceTo(from)).toEqual({ ok: true });
  const steps = run.stats.accepted + run.stats.rejected;
  run.trace(["m1"]);
  expect(cosim.advanceTo(from + 0.0204)).toEqual({ ok: true });
  const { times, parts } = run.takeTrace();
  const current = parts[0]!.values.current!;
  const voltage = parts[0]!.values.voltage!;
  let charge = 0;
  for (let i = 1; i < times.length; i++)
    charge += ((times[i]! - times[i - 1]!) * (current[i]! + current[i - 1]!)) / 2;
  const speed = run
    .sample()
    .parts.find((p) => p.id === "m1")!
    .readouts.find((r) => r.key === "speed")!.value;
  return { steps, times, voltage, speed, mean: charge / 0.0204, peak: Math.max(...current) };
}

describe("interactive accuracy", { timeout: 60_000 }, () => {
  it("turns the PWM motor at the same speed and current in at least 4× fewer steps", () => {
    const strict = measure("reference");
    const quick = measure("interactive");
    expect(Math.abs(quick.speed / strict.speed - 1)).toBeLessThan(0.005);
    expect(Math.abs(quick.mean / strict.mean - 1)).toBeLessThan(0.002);
    expect(Math.abs(quick.peak / strict.peak - 1)).toBeLessThan(0.002);
    expect(quick.steps).toBeLessThan(strict.steps / 4);
  });

  it("leaves no step-to-step ringing on the coil after the diode has let go", () => {
    const { times, voltage } = measure("interactive");
    // The coil's own ringing (≈ 0.3 µs a swing) is real; on steps longer than 1 µs it is the
    // solver's, and must stop as soon as it is noticed.
    let row = 0;
    let longest = 0;
    for (let i = 2; i < times.length; i++) {
      const before = voltage[i - 1]! - voltage[i - 2]!;
      const now = voltage[i]! - voltage[i - 1]!;
      const visible = Math.min(Math.abs(before), Math.abs(now)) > 0.01;
      row = before * now < 0 && visible && times[i]! - times[i - 1]! > 1e-6 ? row + 1 : 0;
      longest = Math.max(longest, row);
    }
    expect(longest).toBeLessThanOrEqual(2);
    // Between pulses the open coil shows the back-EMF, not a kick beyond the supply.
    expect(Math.max(...voltage)).toBeLessThan(6.01);
    expect(Math.min(...voltage)).toBeGreaterThan(-0.9);
  });

  it("charges a capacitor to the textbook curve within one ADC step (the chip's own is good to two)", () => {
    const started = createCircuitTransient(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["R1", "resistor", { resistance: 1000 }],
          ["C1", "capacitor", { capacitance: 1e-6 }],
        ],
        [
          ["V1.+", "R1.1"],
          ["R1.2", "C1.1"],
          ["C1.2", "0"],
          ["V1.-", "0"],
        ],
      ),
      componentFor,
      "interactive",
    );
    if (!started.ok) throw new Error(JSON.stringify(started.issues));
    for (const t of [0.2e-3, 1e-3, 3e-3]) {
      expect(started.run.advanceTo(t)).toEqual({ ok: true });
      const v = started.run
        .sample()
        .parts.find((p) => p.id === "c1")!
        .readouts.find((r) => r.key === "voltage")!.value;
      expect(Math.abs(v - 5 * (1 - Math.exp(-t / 1e-3)))).toBeLessThan(5 / 1024);
    }
  });

  it("is chosen only for circuits with a board, and never trips over bad input", () => {
    expect(accuracyFor(motorInput())).toBe("interactive");
    expect(accuracyFor(circuit([["R1", "resistor"]], []))).toBe("reference");
    for (const bad of [null, {}, { parts: "nope" }, { parts: [null, 3] }])
      expect(accuracyFor(bad as never)).toBe("reference");
  });
});
