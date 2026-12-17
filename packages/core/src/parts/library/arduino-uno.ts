/**
 * Arduino Uno R3 (ADR 029): the board as one schematic part, its pins wired into the circuit like
 * any other part's. What each I/O pin does comes from the program running on the emulated
 * ATmega328P (`mcu/avr-chip.ts`): the simulation sets the driven property `drive` whenever the
 * program changes a pin, and the pin then drives the circuit as the datasheet says (ADR 028 §2):
 * an output through its 25 Ω driver, INPUT_PULLUP through 35 kΩ, an input not at all.
 *
 * The board is powered over USB: every pin is driven against the board's own GND, 5V comes from
 * USB and 3V3 from the on-board regulator. GND has to be wired to the circuit like on a real
 * board (an LED from D13 to a ground symbol stays dark until the board's GND joins that ground);
 * in a circuit with no ground symbol, the board's GND is its 0 V (like a meter's COM, ADR 015). Pins and positions follow the board's
 * headers: power and analog on the left, digital 0–13 on the right.
 *
 * Day 34 drives outputs linearly (25 Ω); the saturating driver, input thresholds, clamp diodes and
 * current warnings of ADR 028 §2 join on Day 35 (pin bridge).
 */
import { ATMEGA328P, type PinMode } from "../../mcu/electrical";
import type { PinText, Primitive } from "../../schematic/symbols";
import { line } from "../draw";
import { definePart } from "../part";

/** The board's I/O pins in `drive` order (two bits each, D0 lowest). */
export const UNO_IO_PINS = [
  ...Array.from({ length: 14 }, (_, i) => `D${i}`),
  ...Array.from({ length: 6 }, (_, i) => `A${i}`),
] as const;

/** Pin mode ↔ its two bits in `drive`. 0 = input, the state after reset. */
const MODE_CODES: readonly PinMode[] = ["input", "input-pullup", "output-low", "output-high"];

/** The `drive` value for a set of pin modes (pins not named are inputs). */
export function encodeDrive(modes: ReadonlyMap<string, PinMode>): number {
  let value = 0;
  UNO_IO_PINS.forEach((pin, i) => {
    const code = MODE_CODES.indexOf(modes.get(pin) ?? "input");
    value += code * 4 ** i;
  });
  return value;
}

/** The mode of I/O pin `index` in a `drive` value. */
export function driveMode(drive: number, index: number): PinMode {
  return MODE_CODES[Math.floor(drive / 4 ** index) % 4] ?? "input";
}

/** Pins that are not I/O, as on the headers. */
const POWER_PINS = [
  { id: "GND", name: "GND (0 V)", type: "power-out" },
  { id: "V5", name: "5V", type: "power-out" },
  { id: "V3V3", name: "3.3V", type: "power-out" },
  { id: "VIN", name: "VIN (7–12 V in)", type: "power-in" },
  { id: "IOREF", name: "IOREF", type: "power-out" },
  { id: "AREF", name: "AREF (analog reference)", type: "input" },
  { id: "RESET", name: "RESET", type: "input" },
] as const;

/** USB 5 V rail and the 3.3 V regulator, as sources with a small resistance (no source loops). */
const RAIL_5V_OHMS = 0.1;
const RAIL_3V3_OHMS = 1;
/** RESET pull-up on the board. */
const RESET_PULLUP_OHMS = 10e3;
/** A pin with nothing driving it: a leak far below any real one, so no node ever floats. */
const LEAK_OHMS = 1e9;

// ─── Symbol: body, header pins left (power, analog) and right (digital 0–13) ─────────────────────
const LEFT: readonly { id: string; y: number; text: string }[] = [
  { id: "RESET", y: -700, text: "RESET" },
  { id: "IOREF", y: -600, text: "IOREF" },
  { id: "AREF", y: -500, text: "AREF" },
  { id: "V3V3", y: -400, text: "3V3" },
  { id: "V5", y: -300, text: "5V" },
  { id: "VIN", y: -200, text: "VIN" },
  ...Array.from({ length: 6 }, (_, i) => ({ id: `A${i}`, y: i * 100, text: `A${i}` })),
  { id: "GND", y: 700, text: "GND" },
];
const RIGHT: readonly { id: string; y: number; text: string }[] = Array.from(
  { length: 14 },
  (_, i) => ({ id: `D${i}`, y: -700 + i * 100, text: `D${i}` }),
);
const BODY_X = 500;
const PIN_X = 700;

const BODY: Primitive[] = [
  { kind: "rect", x: -BODY_X, y: -800, width: 2 * BODY_X, height: 1600 },
  ...LEFT.map((p) => line(-PIN_X, p.y, -BODY_X, p.y)),
  ...RIGHT.map((p) => line(BODY_X, p.y, PIN_X, p.y)),
];

const PIN_TEXT: PinText[] = [
  ...LEFT.map((p) => ({ text: p.text, x: -390, y: p.y })),
  ...RIGHT.map((p) => ({ text: p.text, x: 410, y: p.y })),
  { text: "ARDUINO", x: 0, y: -60 },
  { text: "UNO R3", x: 0, y: 40 },
];

export default definePart({
  type: "board.arduino-uno",
  name: "Arduino Uno R3",
  description:
    "A microcontroller board (ATmega328P, 5 V). It runs a program; its pins switch LEDs, read buttons and more.",
  category: "microcontroller",
  keywords: ["arduino", "uno", "atmega328p", "microcontroller", "mcu", "board", "avr"],
  designatorPrefix: "A",
  symbol: {
    bounds: { minX: -PIN_X, minY: -800, maxX: PIN_X, maxY: 800 },
    pins: [
      ...LEFT.map((p) => ({ id: p.id, x: -PIN_X, y: p.y })),
      ...RIGHT.map((p) => ({ id: p.id, x: PIN_X, y: p.y })),
    ],
    body: { iec: BODY, ansi: BODY },
    labels: { designator: { x: 0, y: -880 }, value: { x: 0, y: 880 } },
    pinText: PIN_TEXT,
  },
  model: {
    // A sketch uses a few pins: none of them has to be wired.
    pins: [
      // GND must be wired (or the pins drive nothing); the others only when the sketch uses them.
      ...POWER_PINS.map((pin) => ({ ...pin, optional: pin.id !== "GND" })),
      ...UNO_IO_PINS.map((id) => ({
        id,
        name: id.startsWith("A")
          ? `Pin ${id} (analog in, digital ${14 + Number(id.slice(1))})`
          : `Pin ${id.slice(1)}`,
        type: "bidirectional" as const,
        optional: true,
      })),
    ],
    properties: [
      {
        kind: "choice",
        key: "program",
        label: "Program",
        options: ["blink", "file", "none"],
        optionLabels: {
          blink: "Blink (built-in)",
          file: "Program file (.hex)",
          none: "No program",
        },
        default: "blink",
      },
      // What the program drives on each I/O pin (two bits per pin, see `encodeDrive`).
      {
        kind: "number",
        key: "drive",
        label: "Pin drive",
        quantity: "ratio",
        default: 0,
        min: 0,
        max: 4 ** UNO_IO_PINS.length - 1,
        live: true,
        driven: true,
      },
    ],
    branches: 0,
    stateSize: 0,
    // In a circuit with no ground, the board's GND is 0 V. Every pin conducts to GND (default
    // dcPaths: all pins joined).
    referencePin: 0,
    create({ props, nodes }) {
      const drive = typeof props.drive === "number" ? props.drive : 0;
      const at = (i: number) => nodes[i] ?? 0;
      const vcc = ATMEGA328P.vcc;
      const gnd = at(0);
      /** Each pin as a Norton source to GND, in pin order (GND itself: nothing). */
      const norton: { node: number; g: number; i: number }[] = [
        { node: gnd, g: 0, i: 0 },
        { node: at(1), g: 1 / RAIL_5V_OHMS, i: vcc / RAIL_5V_OHMS },
        { node: at(2), g: 1 / RAIL_3V3_OHMS, i: 3.3 / RAIL_3V3_OHMS },
        { node: at(3), g: 1 / LEAK_OHMS, i: 0 },
        { node: at(4), g: 1 / RAIL_5V_OHMS, i: vcc / RAIL_5V_OHMS },
        { node: at(5), g: 1 / LEAK_OHMS, i: 0 },
        { node: at(6), g: 1 / RESET_PULLUP_OHMS, i: vcc / RESET_PULLUP_OHMS },
        ...UNO_IO_PINS.map((_, k) => {
          const node = at(POWER_PINS.length + k);
          switch (driveMode(drive, k)) {
            case "output-high":
              return {
                node,
                g: 1 / ATMEGA328P.outputOhms.high,
                i: vcc / ATMEGA328P.outputOhms.high,
              };
            case "output-low":
              return { node, g: 1 / ATMEGA328P.outputOhms.low, i: 0 };
            case "input-pullup":
              return { node, g: 1 / ATMEGA328P.pullupOhms.typ, i: vcc / ATMEGA328P.pullupOhms.typ };
            default:
              return { node, g: 1 / LEAK_OHMS, i: 0 };
          }
        }),
      ];
      /** Current flowing out of the board at pin `n` (A); at GND, what flows back in. */
      const out = (n: number, v: (node: number) => number): number => {
        if (n === 0) return -norton.slice(1).reduce((sum, _, k) => sum + out(k + 1, v), 0);
        const pin = norton[n]!;
        return pin.i - pin.g * (v(pin.node) - v(gnd));
      };
      return {
        stamp(ctx) {
          for (const { node, g, i } of norton.slice(1)) {
            ctx.conductance(node, gnd, g);
            if (i !== 0) ctx.current(gnd, node, i);
          }
        },
        report(solution) {
          const v = (node: number) => solution.voltage(node);
          return UNO_IO_PINS.flatMap((id, k) => {
            const n = POWER_PINS.length + k;
            const mode = driveMode(drive, k);
            const volts = {
              key: `v_${id}`,
              label: `${id} voltage`,
              quantity: "voltage" as const,
              value: v(norton[n]!.node) - v(gnd),
            };
            // Only the pins the program drives (an input's value is the circuit's, shown on its net).
            if (mode === "input") return [];
            if (mode === "input-pullup") return [volts];
            return [
              volts,
              {
                key: `i_${id}`,
                label: `${id} current (out)`,
                quantity: "current" as const,
                value: out(n, v),
              },
            ];
          });
        },
        pinCurrents(solution) {
          const v = (node: number) => solution.voltage(node);
          // Into each pin = −(out of it); they add up to zero.
          return norton.map((_, n) => -out(n, v));
        },
      };
    },
  },
});
