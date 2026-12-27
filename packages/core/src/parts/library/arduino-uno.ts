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
 * Every I/O pin is the ATmega328P's pin as ADR 028 §2 describes it: an output is the saturating
 * driver (25 Ω, at most ≈ 100 mA into a short), INPUT_PULLUP the 35 kΩ pull-up, and in every mode
 * the two clamp diodes hold a pin driven past 5 V or below 0 V about 0.6 V outside the rails.
 */
import {
  ATMEGA328P,
  clampBranch,
  clampCurrentSlope,
  driveCurrentSlope,
  pinDrive,
  type PinMode,
} from "../../mcu/electrical";
import type { Solution } from "../../circuit/mna";
import type { PinText, Primitive } from "../../schematic/symbols";
import { line } from "../draw";
import { definePart } from "../part";

/**
 * Voltage of an I/O pin with nothing wired to it, in `mode` (against GND): where its driver, clamp
 * diodes and leak add up to no current (bisection; the current falls as the voltage rises). Kept
 * per mode: it depends on nothing else.
 */
const openVoltsByMode = new Map<PinMode, number>();
function openVolts(mode: PinMode): number {
  const known = openVoltsByMode.get(mode);
  if (known !== undefined) return known;
  const drive = pinDrive(mode, ATMEGA328P);
  const clamp = clampBranch(ATMEGA328P);
  const vcc = ATMEGA328P.vcc;
  const out = (v: number) =>
    driveCurrentSlope(drive, v).i - clampCurrentSlope(v, clamp, vcc).i - v / LEAK_OHMS;
  let low = -1;
  let high = vcc + 1;
  for (let k = 0; k < 200 && high - low > 1e-15; k++) {
    const middle = (low + high) / 2;
    if (out(middle) > 0) low = middle;
    else high = middle;
  }
  const volts = (low + high) / 2;
  openVoltsByMode.set(mode, volts);
  return volts;
}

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
        options: [
          "sketch",
          "blink",
          "button",
          "serial",
          "plotter",
          "fade",
          "melody",
          "potentiometer",
          "night-light",
          "button-interrupt",
          "oled",
          "oled-spi",
          "servo-knob",
          "lcd",
          "file",
          "none",
        ],
        optionLabels: {
          sketch: "Sketch (Code panel)",
          blink: "Blink (built-in)",
          button: "Button (built-in)",
          serial: "Serial echo (built-in)",
          plotter: "Serial plotter (built-in)",
          fade: "Fade, PWM on pin 9 (built-in)",
          melody: "Melody, tone() on pin 8 (built-in)",
          potentiometer: "Potentiometer on A0 (built-in)",
          "night-light": "Night light, sensor on A0 (built-in)",
          "button-interrupt": "Button interrupt on pin 2 (built-in)",
          oled: "OLED text over I2C (built-in)",
          "oled-spi": "OLED text over SPI (built-in)",
          "servo-knob": "Servo knob, A0 to pin 9 (built-in)",
          lcd: "LCD text over I2C (built-in)",
          file: "From file (.hex or .ino)",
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
    // A pin's mean voltage under PWM, for the Inspector (ADR 034 §4): as a meter would read it.
    averaged: Object.fromEntries(UNO_IO_PINS.map((pin) => [`v_${pin}`, 0.1])),
    // In a circuit with no ground, the board's GND is 0 V. Every pin conducts to GND (default
    // dcPaths: all pins joined).
    referencePin: 0,
    create({ props, nodes, open = [] }) {
      const drive = typeof props.drive === "number" ? props.drive : 0;
      const at = (i: number) => nodes[i] ?? 0;
      const vcc = ATMEGA328P.vcc;
      const gnd = at(0);
      /**
       * An unwired pin (ADR 034 §3) is solved here, once per drive: its voltage is where its own
       * current is zero, the same value the circuit would find. It is stamped as that voltage on
       * its own (1 S to 0 V), not against GND: two dozen pin nodes joined to the GND node made
       * every Newton step's matrix fill in. The run says so only while GND is the circuit's 0 V.
       */
      const alone = (i: number) => open[i] === true;
      /** The power pins (after GND) as Norton sources to GND, in pin order. */
      const power: { node: number; g: number; i: number; open: boolean }[] = [
        { node: at(1), g: 1 / RAIL_5V_OHMS, i: vcc / RAIL_5V_OHMS, open: alone(1) },
        { node: at(2), g: 1 / RAIL_3V3_OHMS, i: 3.3 / RAIL_3V3_OHMS, open: alone(2) },
        { node: at(3), g: 1 / LEAK_OHMS, i: 0, open: alone(3) },
        { node: at(4), g: 1 / RAIL_5V_OHMS, i: vcc / RAIL_5V_OHMS, open: alone(4) },
        { node: at(5), g: 1 / LEAK_OHMS, i: 0, open: alone(5) },
        { node: at(6), g: 1 / RESET_PULLUP_OHMS, i: vcc / RESET_PULLUP_OHMS, open: alone(6) },
      ];
      const clamp = clampBranch(ATMEGA328P);
      const io = UNO_IO_PINS.map((id, k) => {
        const mode = driveMode(drive, k);
        const index = POWER_PINS.length + k;
        return {
          id,
          mode,
          node: at(index),
          drive: pinDrive(mode, ATMEGA328P),
          open: alone(index),
        };
      });
      /**
       * Current out of an I/O pin at `v` volts (above the board's GND) and its slope: driver or
       * pull-up, minus what flows into the clamp diodes, minus the input's leak.
       */
      const ioOut = (pin: (typeof io)[number], v: number) => {
        const driver = driveCurrentSlope(pin.drive, v);
        const clamped = clampCurrentSlope(v, clamp, vcc);
        return {
          i: driver.i - clamped.i - v / LEAK_OHMS,
          slope: driver.slope - clamped.slope - 1 / LEAK_OHMS,
        };
      };
      const pinVolts = (solution: Solution, node: number) =>
        solution.voltage(node) - solution.voltage(gnd);
      /** Current out of the board at every pin but GND, in pin order. */
      const outs = (solution: Solution): number[] => [
        ...power.map(({ node, g, i }) => i - g * pinVolts(solution, node)),
        ...io.map((pin) => ioOut(pin, pinVolts(solution, pin.node)).i),
      ];
      return {
        stamp(ctx) {
          for (const { node, g, i, open: unwired } of power) {
            // Unwired: its open voltage i / g on its own node (the same equation, minus GND).
            ctx.conductance(node, unwired ? 0 : gnd, g);
            if (i !== 0) ctx.current(unwired ? 0 : gnd, node, i);
          }
          for (const pin of io) {
            if (!pin.open) continue;
            ctx.conductance(pin.node, 0, 1);
            ctx.current(0, pin.node, openVolts(pin.mode));
          }
        },
        stampNonlinear(ctx, guess) {
          for (const pin of io) {
            if (pin.open) continue;
            const v0 = pinVolts(guess, pin.node);
            const { i, slope } = ioOut(pin, v0);
            // Out of the pin: I(v) ≈ i + slope·(v − v0); the slope is never positive.
            ctx.conductance(pin.node, gnd, -slope);
            ctx.current(gnd, pin.node, i - slope * v0);
          }
        },
        report(solution) {
          return io.flatMap((pin) => {
            // Only the pins the program drives (an input's value is the circuit's, shown on its net).
            if (pin.mode === "input") return [];
            const v = pinVolts(solution, pin.node);
            const volts = {
              key: `v_${pin.id}`,
              label: `${pin.id} voltage`,
              quantity: "voltage" as const,
              value: v,
            };
            if (pin.mode === "input-pullup") return [volts];
            return [
              volts,
              {
                key: `i_${pin.id}`,
                label: `${pin.id} current (out)`,
                quantity: "current" as const,
                value: ioOut(pin, v).i,
              },
            ];
          });
        },
        pinCurrents(solution) {
          // Into each pin = −(out of it); GND takes back the sum, so they add up to zero.
          const out = outs(solution);
          return [out.reduce((sum, i) => sum + i, 0), ...out.map((i) => -i)];
        },
      };
    },
  },
});
