import { describe, expect, it } from "vitest";
import type { PinMode } from "../mcu/electrical";
import { accuracyFor } from "../mcu/cosim";
import { ioPinsOf } from "../mcu/board";
import { boardById } from "../mcu/boards";
import { driveProps, encodePins } from "../parts/pin-drive";
import { componentFor } from "../parts/registry";
import { circuit } from "./testing";
import { createCircuitTransient } from "./transient";

/** ADR 046 §4: an edge of a board's pin that came before is looked up. It must never show. */
const io = ioPinsOf(boardById("arduino-uno")!);

function start(parts: unknown[][], wires: string[][]) {
  const input = circuit(
    [["A1", "board.arduino-uno", { program: "none" }], ...parts] as never,
    [["A1.GND", "0"], ...wires] as never,
  );
  const begun = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!begun.ok) throw new Error(begun.issues.map((i) => i.message).join());
  const { run } = begun;
  let time = 0;
  return {
    run,
    drive(modes: Record<string, PinMode>) {
      time += 1e-4;
      expect(run.advanceTo(time).ok).toBe(true);
      const drive = encodePins(io, new Map(Object.entries(modes)));
      expect(run.setProps(driveProps(drive).map((p) => ({ part: "a1", ...p }))).ok).toBe(true);
    },
    set: (part: string, key: string, value: number | boolean) =>
      expect(run.setProps([{ part, key, value }]).ok).toBe(true),
    read: (name: string, key: string) =>
      run
        .sample()
        .parts.find((p) => p.designator === name)
        ?.readouts.find((r) => r.key === key)?.value ?? Number.NaN,
  };
}

const LED = [
  ["R1", "resistor", { resistance: 220 }],
  ["D1", "led", { color: "red" }],
  ["RV1", "resistor", { resistance: 1000 }],
  ["SW1", "switch.push-button", {}],
];
const LED_WIRES = [
  ["A1.D9", "R1.1"],
  ["R1.2", "D1.a"],
  ["D1.k", "A1.GND"],
  ["A1.D9", "RV1.1"],
  ["RV1.2", "SW1.1"],
  ["SW1.2", "A1.GND"],
];

describe("a pin that goes to and fro", () => {
  it("gives the same values at each edge as a fresh circuit", () => {
    const pwm = start(LED, LED_WIRES);
    for (let i = 0; i < 50; i++) {
      pwm.drive({ D9: i % 2 ? "output-low" : "output-high" });
      const fresh = start(LED, LED_WIRES);
      fresh.drive({ D9: i % 2 ? "output-low" : "output-high" });
      for (const [part, key] of [
        ["D1", "current"],
        ["A1", "v_D9"],
        ["A1", "i_D9"],
      ] as const) {
        expect(pwm.read(part, key)).toBeCloseTo(fresh.read(part, key), 9);
      }
    }
  });

  it("notices what a person changes between two edges", () => {
    const pwm = start(LED, LED_WIRES);
    const high = () => {
      pwm.drive({ D9: "output-low" });
      pwm.drive({ D9: "output-high" });
      return pwm.read("A1", "i_D9");
    };
    high();
    const open = high();
    pwm.set("sw1", "pressed", true);
    const pressed = high();
    expect(pressed - open).toBeGreaterThan(4e-3);
    expect(high()).toBeCloseTo(pressed, 9);
    pwm.set("sw1", "pressed", false);
    expect(high()).toBeCloseTo(open, 9);
  });

  it("two transistors that hold each other keep the side they were put on", () => {
    // Set with D4, reset with D5; with both pins let go the same circuit has two states.
    const latch = start(
      [
        ["Q1", "transistor.2n3904", {}],
        ["Q2", "transistor.2n3904", {}],
        ["RC1", "resistor", { resistance: 1000 }],
        ["RC2", "resistor", { resistance: 1000 }],
        ["RB1", "resistor", { resistance: 10_000 }],
        ["RB2", "resistor", { resistance: 10_000 }],
        ["RS", "resistor", { resistance: 1000 }],
        ["RR", "resistor", { resistance: 1000 }],
      ],
      [
        ["A1.V5", "RC1.1"],
        ["A1.V5", "RC2.1"],
        ["RC1.2", "Q1.c"],
        ["RC2.2", "Q2.c"],
        ["Q1.e", "A1.GND"],
        ["Q2.e", "A1.GND"],
        ["Q1.c", "RB2.1"],
        ["RB2.2", "Q2.b"],
        ["Q2.c", "RB1.1"],
        ["RB1.2", "Q1.b"],
        ["A1.D4", "RS.1"],
        ["RS.2", "Q1.b"],
        ["A1.D5", "RR.1"],
        ["RR.2", "Q2.b"],
      ],
    );
    const held: boolean[] = [];
    for (const pin of ["D4", "D5", "D4", "D4", "D5", "D5", "D4", "D5", "D4"]) {
      latch.drive({ [pin]: "output-high" });
      latch.drive({});
      const [on1, on2] = [latch.read("RC1", "current"), latch.read("RC2", "current")].map(
        (i) => Math.abs(i) > 3e-3,
      );
      expect(on1).toBe(!on2);
      held.push(on1!);
    }
    expect(held).toEqual([true, false, true, true, false, false, true, false, true]);
  });
});
