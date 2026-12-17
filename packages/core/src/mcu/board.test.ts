import { describe, expect, it } from "vitest";
import { findBoardPin, parseBoard, pinsWith, type BoardDefinition } from "./board";
import { BOARDS, boardById } from "./boards";
import arduinoUno from "./boards/arduino-uno.json";

const uno = boardById("arduino-uno") as BoardDefinition;

describe("Arduino Uno R3 board file", () => {
  it("includes the parts soldered on the board that change pin behaviour", () => {
    expect(uno.onboard).toEqual([
      // The "L" LED hangs off an LMV358 buffer: it does not load pin 13.
      { kind: "led", pin: "D13", label: "L", color: "yellow", buffered: true, seriesOhms: 1000 },
      // D0 / D1 reach the USB-serial chip through 1 kΩ: a circuit there fights Serial and uploads.
      { kind: "usb-serial", pin: "D0", signal: "rx", seriesOhms: 1000 },
      { kind: "usb-serial", pin: "D1", signal: "tx", seriesOhms: 1000 },
      { kind: "pull-up", pin: "RESET", ohms: 10000 },
      { kind: "capacitor", pin: "AREF", farads: 1e-7 },
    ]);
  });

  it("power: VIN 7–12 V recommended (6–20 V limits), USB 5 V with a 500 mA fuse", () => {
    expect(uno.power).toEqual({
      vin: { recommended: [7, 12], limits: [6, 20] },
      usb: { volts: 5, maxAmps: 0.5 },
    });
  });

  it("is valid and listed", () => {
    expect(parseBoard(arduinoUno).ok).toBe(true);
    expect(BOARDS.map((b) => b.id)).toContain("arduino-uno");
  });

  it("matches the real board: ATmega328P at 16 MHz, 5 V, 20 io pins", () => {
    expect(uno.mcu).toMatchObject({ part: "ATmega328P", clockHz: 16e6, flashBytes: 32768 });
    expect(uno.logicVolts).toBe(5);
    expect(uno.pins.filter((p) => p.kind === "io")).toHaveLength(20);
    expect(uno.pins.filter((p) => p.kind === "ground")).toHaveLength(3);
  });

  it("PWM on 3, 5, 6, 9, 10, 11 at the Arduino core's frequencies", () => {
    const pwm = pinsWith(uno, "pwm").map((p) => [p.arduinoPin, p.pwm?.frequencyHz]);
    expect(pwm).toEqual([
      [3, 490.1961],
      [5, 976.5625],
      [6, 976.5625],
      [9, 490.1961],
      [10, 490.1961],
      [11, 490.1961],
    ]);
  });

  it("A0–A5 are ADC 0–5 and digital 14–19; A4/A5 are I2C, also on the SDA/SCL header pins", () => {
    expect(pinsWith(uno, "adc").map((p) => [p.id, p.adc?.channel, p.arduinoPin])).toEqual(
      [0, 1, 2, 3, 4, 5].map((i) => [`A${i}`, i, 14 + i]),
    );
    expect(findBoardPin(uno, "SDA")?.id).toBe("A4");
    expect(findBoardPin(uno, "SCL")?.id).toBe("A5");
  });

  it("finds pins as a sketch names them", () => {
    expect(findBoardPin(uno, 13)?.port).toEqual({ name: "B", bit: 5 });
    expect(findBoardPin(uno, "LED_BUILTIN")?.id).toBe("D13");
    expect(findBoardPin(uno, "A0")?.arduinoPin).toBe(14);
    expect(findBoardPin(uno, 2)?.interrupt).toBe(0);
    expect(findBoardPin(uno, 3)?.interrupt).toBe(1);
    expect(findBoardPin(uno, 99)).toBeUndefined();
  });
});

type RawBoard = Record<string, unknown> & { pins: Record<string, unknown>[] };
type Case = readonly [string, (board: RawBoard) => unknown, RegExp];

describe("board file checks", () => {
  const broken = (change: (board: RawBoard) => unknown): string[] => {
    const board = JSON.parse(JSON.stringify(arduinoUno)) as RawBoard;
    change(board);
    const result = parseBoard(board);
    return result.ok ? [] : [...result.errors];
  };
  const pin = (board: RawBoard, i: number): Record<string, unknown> => board.pins[i] ?? {};

  const cases: Case[] = [
    ["a pin listed twice", (b) => b.pins.push({ ...pin(b, 0) }), /listed twice/],
    ["a PWM pin without its timer", (b) => delete pin(b, 3).pwm, /pwm needs its timer/],
    ["two pins on one port bit", (b) => (pin(b, 1).port = { name: "D", bit: 0 }), /port D0/],
    [
      "a same-as pin to nowhere",
      (b) => b.pins.push({ id: "X1", label: "X", kind: "same-as", sameAs: "NOPE" }),
      /real pin/,
    ],
    ["an alias that is a pin id", (b) => (pin(b, 0).aliases = ["A0"]), /also a pin id/],
    ["an unknown field", (b) => (b.colour = "blue"), /colour/],
    ["another format", (b) => (b.format = "robosim.board/9"), /format/],
    ["a built-in LED on a power pin", (b) => (b.builtinLed = "V5"), /builtinLed/],
    [
      "an on-board LED on a pin that does not exist",
      (b) =>
        (b.onboard as unknown[]).push({
          kind: "led",
          pin: "D99",
          label: "X",
          color: "red",
          buffered: false,
          seriesOhms: 220,
        }),
      /no such io pin/,
    ],
    [
      "a VIN range outside its limits",
      (b) => ((b.power as { vin: { recommended: number[] } }).vin.recommended = [5, 12]),
      /within the limits/,
    ],
  ];

  it.each(cases)("rejects %s", (_name, change, message) => {
    expect(broken(change).join("\n")).toMatch(message);
  });
});
