import { describe, expect, it } from "vitest";
import { createCircuitTransient } from "../circuit/transient";
import { circuit, type Spec } from "../circuit/testing";
import { componentFor } from "../parts/registry";
import { AvrAssembler } from "./avr-asm";
import { createCosim, startBoards } from "./cosim";
import { toIntelHex } from "./hex";
import { pinWarnings, type PinState } from "./pin-warnings";

const board = { part: "a1", designator: "A1" };
const never = () => 0;

describe("pin warnings (datasheet limits)", () => {
  it("nothing to say about a pin within its ratings", () => {
    const pins: PinState[] = [{ id: "D13", port: "B5", mode: "output-high", volts: 4.68 }];
    expect(pinWarnings(board, pins, never)).toEqual([]);
  });

  it("over 20 mA warns; over 40 mA says a real chip would be damaged (only the worse one)", () => {
    // 4.5 V out: 0.1·tanh(0.5 / 2.5) ≈ 19.7 mA → fine; 4.4 V ≈ 23.5 mA; 3.8 V ≈ 44.6 mA.
    expect(
      pinWarnings(board, [{ id: "D9", port: "B1", mode: "output-high", volts: 4.5 }], never),
    ).toEqual([]);
    const warm = pinWarnings(
      board,
      [{ id: "D9", port: "B1", mode: "output-high", volts: 4.4 }],
      never,
    );
    expect(warm).toHaveLength(1);
    expect(warm[0]).toMatchObject({ severity: "warning", key: "a1:pin:D9:recommended" });
    expect(warm[0]!.message).toMatch(/^A1 pin D9 supplies 23\.\d mA: more than the 20 mA/);
    const hot = pinWarnings(
      board,
      [{ id: "D9", port: "B1", mode: "output-high", volts: 3.8 }],
      never,
    );
    expect(hot.map((w) => w.key)).toEqual(["a1:pin:D9:absolute"]);
    expect(hot[0]!.message).toMatch(/A1 pin D9 supplies 44\.\d mA: above its 40 mA absolute/);
    // Sinking counts the same.
    const sink = pinWarnings(
      board,
      [{ id: "D4", port: "D4", mode: "output-low", volts: 1 }],
      never,
    );
    expect(sink[0]!.message).toMatch(/A1 pin D4 sinks 38 mA/);
  });

  it("adds up a port group: four pins of 34 mA are 138 mA, above the group's 100 mA", () => {
    const pins: PinState[] = ["B0", "B1", "B2", "B3"].map((port, i) => ({
      id: `D${8 + i}`,
      port,
      mode: "output-high",
      volts: 4.1,
    }));
    const warnings = pinWarnings(board, pins, never);
    const group = warnings.find((w) => w.key.startsWith("a1:group:"));
    expect(group?.severity).toBe("error");
    expect(group?.message).toMatch(
      /^A1: pins B0–B5, D5–D7 together carry 13\d mA, above the 100 mA/,
    );
  });

  it("warns about current into a clamp diode (pin driven past the rails)", () => {
    const warnings = pinWarnings(
      board,
      [{ id: "D2", port: "D2", mode: "input", volts: 5.7 }],
      never,
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toMatch(
      /A1 pin D2 is driven above 5 V \(5\.7 V\): its protection diode carries/,
    );
  });

  it("an input in the unreliable band is warned about only after it stays there", () => {
    const pins: PinState[] = [{ id: "D2", port: "D2", mode: "input", volts: 2.4 }];
    expect(pinWarnings(board, pins, () => 0.05)).toEqual([]);
    const late = pinWarnings(board, pins, () => 0.1);
    expect(late[0]!.message).toBe(
      "A1 pin D2 is at 2.4 V, between 1.5 V and 3 V: a real chip may read it as HIGH or LOW. Pull it clearly towards 0 V or 5 V.",
    );
    // An output pin at that voltage is not an input problem.
    expect(
      pinWarnings(board, [{ id: "D2", port: "D2", mode: "output-low", volts: 0.5 }], () => 1),
    ).toEqual([]);
  });
});

/** Button program, D13 → R1 → LED → GND, plus `extra` parts and wires. */
function run(r1: number, extra: { parts?: Spec[]; nets?: string[][]; noGround?: boolean } = {}) {
  const input = circuit(
    [
      ["A1", "board.arduino-uno", { program: "button" }],
      ["R1", "resistor", { resistance: r1 }],
      ["D1", "led", { color: "red" }],
      ...(extra.parts ?? []),
    ],
    [
      ["A1.D13", "R1.1"],
      ["R1.2", "D1.a"],
      ["D1.k", "0"],
      ...(extra.noGround ? [] : [["A1.GND", "0"]]),
      ...(extra.nets ?? []),
    ],
  );
  const started = createCircuitTransient(input, componentFor);
  if (!started.ok) throw new Error(JSON.stringify(started.issues));
  const boards = startBoards(input);
  if (!boards.ok) throw new Error(boards.message);
  return { run: started.run, cosim: createCosim(started.run, boards.boards) };
}

describe("pin warnings while a board runs", { timeout: 60_000 }, () => {
  /** D2 held LOW by a closed switch, so the Button program drives D13 HIGH. */
  const pressed = {
    parts: [["S1", "switch.spst", { closed: true }]] as Spec[],
    nets: [
      ["A1.D2", "S1.1"],
      ["S1.2", "0"],
    ],
  };

  it("a 220 Ω LED is fine; 100 Ω warns once (24.6 mA); 10 Ω says the pin would be damaged", () => {
    const fine = run(220, pressed);
    fine.cosim.advanceTo(0.05);
    expect(fine.cosim.warnings()).toEqual([]);

    const warm = run(100, pressed);
    warm.cosim.advanceTo(0.05);
    warm.cosim.advanceTo(0.2);
    expect(warm.cosim.warnings().map((w) => w.key)).toEqual(["a1:pin:D13:recommended"]);
    expect(warm.cosim.warnings()[0]!.message).toMatch(/^A1 pin D13 supplies 2\d\.\d mA/);

    const hot = run(10, pressed);
    hot.cosim.advanceTo(0.05);
    expect(hot.cosim.warnings().map((w) => [w.key, w.severity])).toEqual([
      ["a1:pin:D13:absolute", "error"],
    ]);
  });

  it("checks a pin against the drive in the circuit, not the chip's later mode (Arduino core order)", () => {
    // pinMode(13, OUTPUT) drives LOW, digitalWrite(13, HIGH) follows a few µs later: inside one
    // input quantum the chip is already HIGH while the circuit still has the LOW edge. Reading the
    // chip's mode there took 0 V for a HIGH driver: a false "96.4 mA, would be damaged" (Day 36).
    for (const gap of [0, 8, 64, 400]) {
      const asm = new AvrAssembler();
      asm.sbi(0x04, 5); // DDRB5: D13 an output, LOW
      for (let i = 0; i < gap; i++) asm.nop();
      asm.sbi(0x05, 5); // PORTB5: HIGH
      asm.label("end");
      asm.rjmp("end");
      const input = circuit(
        [
          ["A1", "board.arduino-uno", { program: "file" }],
          ["R1", "resistor", { resistance: 220 }],
          ["D1", "led", { color: "red" }],
        ],
        [
          ["A1.D13", "R1.1"],
          ["R1.2", "D1.a"],
          ["D1.k", "A1.GND"],
        ],
      );
      const started = createCircuitTransient(input, componentFor);
      if (!started.ok) throw new Error(JSON.stringify(started.issues));
      const boards = startBoards(input, new Map([["a1", toIntelHex(asm.bytes())]]));
      if (!boards.ok) throw new Error(boards.message);
      const cosim = createCosim(started.run, boards.boards);
      cosim.advanceTo(0.01);
      expect({ gap, warnings: cosim.warnings() }).toEqual({ gap, warnings: [] });
    }
  });

  it("a board with GND not wired drives nothing: LED dark, no floating voltages, no pin warning", () => {
    // The circuit check reports the open GND; the run keeps the board's pins as inputs.
    const { run: circuitRun, cosim } = run(10, { ...pressed, noGround: true });
    cosim.advanceTo(0.05);
    expect(cosim.warnings()).toEqual([]);
    const d1 = circuitRun.sample().parts.find((p) => p.id === "d1")!;
    expect(Math.abs(d1.readouts.find((r) => r.key === "current")!.value)).toBeLessThan(1e-9);
    // D13's net sits at 0 V, not at a floating board's −5 V.
    const d13 = componentFor("board.arduino-uno")!.pins.findIndex((pin) => pin.id === "D13");
    expect(Math.abs(circuitRun.pinVoltages("a1")![d13]!)).toBeLessThan(0.01);
  });

  it("12 V through 1 kΩ into D2 warns about its protection diode", () => {
    const { cosim } = run(220, {
      parts: [
        ["V1", "source.dc-voltage", { voltage: 12 }],
        ["R2", "resistor", { resistance: 1000 }],
      ],
      nets: [
        ["V1.+", "R2.1"],
        ["R2.2", "A1.D2"],
        ["V1.-", "0"],
      ],
    });
    cosim.advanceTo(0.01);
    const clamp = cosim.warnings().find((w) => w.key.startsWith("a1:clamp:D2"));
    expect(clamp?.message).toMatch(
      /A1 pin D2 is driven above 5 V \(5\.\d+ V\): its protection diode carries 6\.\d mA/,
    );
  });

  it("an input held at 2.4 V by a divider is warned about after 0.1 s", () => {
    const { cosim } = run(220, {
      parts: [["P1", "resistor.potentiometer", { resistance: 1000, position: 0.48 }]],
      nets: [
        ["P1.1", "0"],
        ["P1.2", "A1.V5"],
        ["P1.w", "A1.D2"],
      ],
    });
    cosim.advanceTo(0.05);
    expect(cosim.warnings()).toEqual([]);
    cosim.advanceTo(0.2);
    expect(cosim.warnings().map((w) => w.key)).toEqual(["a1:level:D2"]);
  });
});
