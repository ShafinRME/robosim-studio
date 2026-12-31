import { describe, expect, it } from "vitest";
import type { CircuitInput } from "../circuit/netlist";
import { circuit } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { driveWords, encodePins, pinModeOf } from "../parts/pin-drive";
import { createAvrChip } from "./avr-chip";
import { findBoardPin, ioPinsOf, pinsWith } from "./board";
import { BOARDS, boardById } from "./boards";
import { BOARD_PARTS, accuracyFor, createCosim, startBoards } from "./cosim";
import type { PinMode } from "./electrical";
import { parseIntelHex } from "./hex";
import { BUILT_IN_PROGRAMS, builtInProgram } from "./programs";

/** Three boards, one engine (ADR 039): the Nano is an Uno with A6 and A7; the Mega has its own chip. */

const nano = boardById("arduino-nano")!;
const mega = boardById("arduino-mega-2560")!;
const TYPES = Object.keys(BOARD_PARTS);

function start(input: CircuitInput) {
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input);
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  return {
    run: started.run,
    cosim,
    to(time: number) {
      const moved = cosim.advanceTo(time);
      if (!moved.ok) throw new Error(moved.message);
    },
    value(name: string, key: string) {
      const part = started.run.sample().parts.find((p) => p.designator === name);
      return part?.readouts.find((r) => r.key === key)?.value ?? Number.NaN;
    },
  };
}

describe("the board files", () => {
  it("Nano: the Uno's 20 io pins, and A6 and A7 for analogRead only", () => {
    expect(ioPinsOf(nano)).toEqual(ioPinsOf(boardById("arduino-uno")!));
    expect(pinsWith(nano, "adc").map((p) => p.id)).toEqual(
      Array.from({ length: 8 }, (_, i) => `A${i}`),
    );
    expect(findBoardPin(nano, "A7")).toMatchObject({ kind: "analog", arduinoPin: 21 });
  });

  it("Mega: 54 digital and 16 analog pins, PWM on 2–13 and 44–46", () => {
    expect(ioPinsOf(mega)).toHaveLength(70);
    expect(pinsWith(mega, "pwm").map((p) => p.arduinoPin)).toEqual([
      ...Array.from({ length: 12 }, (_, i) => i + 2),
      44,
      45,
      46,
    ]);
    expect(pinsWith(mega, "interrupt").map((p) => [p.arduinoPin, p.interrupt])).toEqual([
      [2, 0],
      [3, 1],
      [18, 5],
      [19, 4],
      [20, 3],
      [21, 2],
    ]);
    expect(findBoardPin(mega, "SDA")?.id).toBe("D20");
    expect(findBoardPin(mega, "A0")?.arduinoPin).toBe(54);
    expect(pinsWith(mega, "uart-rx").map((p) => p.arduinoPin)).toEqual([0, 15, 17, 19]);
  });
});

/** The boards with an AVR chip run the Arduino programs; the Pico has tests of its own (`rp2040/`). */
const ARDUINOS = TYPES.filter((type) => boardById(BOARD_PARTS[type]!)?.mcu.emulator === "avr8js");

describe.each(ARDUINOS)("the part %s", { timeout: 60_000 }, (type) => {
  const board = boardById(BOARD_PARTS[type]!)!;
  const part = componentFor(type)!;

  it("has every io and analog pin of its board file, and offers the programs built for it", () => {
    const ids = part.pins.map((p) => p.id);
    const wanted = board.pins.filter((p) => p.kind === "io" || p.kind === "analog");
    expect(ids).toEqual(expect.arrayContaining(wanted.map((p) => p.id)));
    const program = part.properties.find((p) => p.key === "program");
    const offered = program?.kind === "choice" ? program.options : [];
    const builtIn = BUILT_IN_PROGRAMS.filter((p) => p.boards.includes(board.id)).map((p) => p.id);
    expect(offered.filter((id) => !["sketch", "file", "none"].includes(id))).toEqual(builtIn);
  });

  it("blinks an LED on pin 13: 12.6 mA for a second, then off", () => {
    const { to, value } = start(
      circuit(
        [
          ["A1", type, { program: "blink" }],
          ["R1", "resistor", { resistance: 220 }],
          ["D1", "led", {}],
        ],
        [
          ["A1.D13", "R1.1"],
          ["R1.2", "D1.a"],
          ["D1.k", "0"],
          ["A1.GND", "0"],
        ],
      ),
    );
    to(0.1);
    expect(value("D1", "current")).toBeCloseTo(0.0126, 3);
    to(1.02);
    expect(value("D1", "current")).toBeLessThan(1e-6);
  });

  it("reads a button on pin 2, and talks on its serial port", () => {
    const { to, value, run } = start(
      circuit(
        [
          ["A1", type, { program: "button" }],
          ["S1", "switch.push-button", {}],
        ],
        [
          ["A1.D2", "S1.1"],
          ["S1.2", "0"],
          ["A1.GND", "0"],
        ],
      ),
    );
    to(0.02);
    expect(value("A1", "v_D13")).toBeCloseTo(0, 3);
    run.setProps([{ part: "s1", key: "pressed", value: true }]);
    to(0.04);
    expect(value("A1", "v_D13")).toBeCloseTo(5, 1);

    const hex = parseIntelHex(builtInProgram("serial")!.hex(board.id), board.mcu.flashBytes);
    if (!hex.ok) throw new Error(hex.message);
    const chip = createAvrChip(board, hex.image.flash);
    chip.runTo(16e5);
    const said = () => String.fromCharCode(...chip.takeSerial().bytes.map((b) => b.byte));
    // It greets with its own name: Uno, Nano or Mega.
    expect(said()).toContain(`Hello from the ${board.name.split(" ")[1]}!`);
    expect(chip.modes().get("D1")).toBe("output-high");
    chip.writeSerial([65]);
    chip.runTo(chip.cycles + 16e4);
    expect(said()).toBe("A");
  });
});

describe("the drive of many pins", () => {
  it("keeps every pin's mode, 24 pins to a number", () => {
    const pins = ioPinsOf(mega);
    const all: PinMode[] = ["input", "input-pullup", "output-low", "output-high"];
    const modes = new Map(pins.map((pin, i) => [pin, all[(i * 7) % 4]!]));
    const drive = encodePins(pins, modes);
    expect(drive).toHaveLength(driveWords(70));
    expect(drive.every(Number.isSafeInteger)).toBe(true);
    pins.forEach((pin, i) => expect(pinModeOf(drive, i)).toBe(modes.get(pin)));
  });
});

it("every board file has a part", () => {
  expect(new Set(Object.values(BOARD_PARTS))).toEqual(new Set(BOARDS.map((b) => b.id)));
});
