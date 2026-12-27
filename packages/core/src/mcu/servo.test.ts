import { describe, expect, it } from "vitest";
import type { DcPart } from "../circuit/dc";
import { circuit } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { accuracyFor, createCosim, startBoards } from "./cosim";

/** The servo (ADR 038 §2): its pulses measured in the circuit, its speed, its supply. */

type Part = Parameters<typeof circuit>[0][number];
type Join = Parameters<typeof circuit>[1][number];

function start(parts: Part[], joins: Join[], hex?: string) {
  const input = circuit(parts, joins);
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input, new Map(hex ? [["a1", hex]] : []));
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  const to = (time: number) => {
    const moved = cosim.advanceTo(time);
    if (!moved.ok) throw new Error(moved.message);
    const shown: readonly DcPart[] = cosim.withChipReadouts(started.run.sample().parts);
    return (id: string, key: string) =>
      shown.find((p) => p.designator === id)?.readouts.find((r) => r.key === key)?.value ?? NaN;
  };
  return { run: started.run, cosim, to };
}
const degrees = (rad: number) => (rad * 180) / Math.PI;

/** A square wave of `pulse` seconds 50 times a second on the signal wire, and a supply. */
const generator = (pulse: number, props = {}, volts = 4.8) =>
  start(
    [
      ["V1", "source.dc-voltage", { voltage: volts }],
      [
        "XFG1",
        "source.function-generator",
        { waveform: "pwm", frequency: 50, amplitude: 5, offset: 0, dutyCycle: pulse / 0.02 },
      ],
      ["M1", "motor.servo", props],
    ],
    [
      ["V1.+", "M1.vcc"],
      ["V1.-", "0"],
      ["M1.gnd", "0"],
      ["XFG1.+", "M1.sig"],
      ["XFG1.-", "0"],
    ],
  );

describe("a servo on a pulse generator", () => {
  it.each([
    [544e-6, 0],
    [1008e-6, 45],
    [1472e-6, 90],
    [2400e-6, 180],
    [2900e-6, 180],
  ])("a pulse of %f s means %f°", (pulse, angle) => {
    const value = generator(pulse).to(0.6);
    expect(value("M1", "pulse")).toBeCloseTo(pulse, 6);
    expect(degrees(value("M1", "angle"))).toBeCloseTo(angle, 0);
  });

  it("turns 60° in its rated time, faster with more volts, and draws its running current", () => {
    const { to } = generator(2400e-6);
    // The first pulse ends at 2.4 ms; 0.06 s later it has turned 30° of the 90° to go.
    const moving = to(0.0624);
    expect(degrees(moving("M1", "angle"))).toBeCloseTo(120, 0);
    expect(moving("M1", "current")).toBeCloseTo(0.156, 3);
    const there = to(0.4);
    expect(there("M1", "current")).toBeCloseTo(6e-3, 4);
    expect(degrees(generator(2400e-6, {}, 6).to(0.0624)("M1", "angle"))).toBeCloseTo(127.5, 0);
  });

  it("does not move without enough supply, or for a pulse that is no command", () => {
    expect(degrees(generator(2400e-6, {}, 3).to(0.3)("M1", "angle"))).toBeCloseTo(90, 5);
    expect(degrees(generator(5e-3).to(0.3)("M1", "angle"))).toBeCloseTo(90, 5);
  });
});

describe("the servo knob program", { timeout: 20_000 }, () => {
  const wired = (position: number, supply: Join = ["A1.V5", "M1.vcc"]) =>
    start(
      [
        ["A1", "board.arduino-uno", { program: "servo-knob" }],
        ["RV1", "resistor.potentiometer", { position }],
        ["M1", "motor.servo", {}],
      ],
      [
        ["A1.V5", "RV1.1"],
        ["A1.GND", "RV1.2"],
        ["A1.A0", "RV1.w"],
        ["A1.D9", "M1.sig"],
        ["A1.GND", "M1.gnd"],
        supply,
      ],
    );

  it("follows the knob, 0° to 180°", () => {
    const { to, run, cosim } = wired(0);
    const ends = [degrees(to(0.6)("M1", "angle"))];
    run.setProps([{ part: "rv1", key: "position", value: 0.5 }]);
    const half = to(1.2);
    expect(degrees(half("M1", "angle"))).toBeCloseTo(90, 0);
    expect(half("M1", "pulse")).toBeCloseTo(1472e-6, 5);
    expect(half("A1", "frequency_D9")).toBeCloseTo(50, 3);
    expect(half("A1", "analogWrite_D9")).toBeNaN();
    run.setProps([{ part: "rv1", key: "position", value: 1 }]);
    ends.push(degrees(to(1.8)("M1", "angle")));
    expect(ends.sort((a, b) => a - b).map(Math.round)).toEqual([0, 180]);
    expect(cosim.warnings()).toEqual([]);
  });
});
