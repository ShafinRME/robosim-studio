/**
 * Microcontroller boards (ADR 029, ADR 039 §2, ADR 041 §5): a board as one schematic part, its pins
 * wired into the circuit like any other part's. What each I/O pin does comes from the program
 * running on the emulated chip (`McuChip`): the simulation sets the driven properties
 * (`pin-drive.ts`) whenever the program changes a pin, and the pin then drives the circuit as the
 * datasheet says (ADR 028 §2): an output through its 25 Ω driver, INPUT_PULLUP through 35 kΩ, an
 * input not at all.
 *
 * The board is powered over USB: every pin is driven against the board's own GND, 5V comes from
 * USB and 3V3 from the on-board regulator. GND has to be wired to the circuit like on a real
 * board (an LED from D13 to a ground symbol stays dark until the board's GND joins that ground);
 * in a circuit with no ground symbol, the board's GND is its 0 V (like a meter's COM, ADR 015).
 *
 * Every I/O pin is the chip's pin as ADR 028 §2 describes it: an output is the saturating driver
 * (25 Ω, at most ≈ 100 mA into a short), INPUT_PULLUP the 35 kΩ pull-up, and in every mode the two
 * clamp diodes hold a pin driven past 5 V or below 0 V about 0.6 V outside the rails.
 */
import type { Solution } from "../circuit/mna";
import { ioPinsOf } from "../mcu/board";
import { boardById } from "../mcu/boards";
import {
  clampBranch,
  clampCurrentSlope,
  driveCurrentSlope,
  electricalProfile,
  pinDrive,
  type ElectricalProfile,
  type PinMode,
} from "../mcu/electrical";
import type { PinText, Primitive } from "../schematic/symbols";
import { line } from "./draw";
import { definePart, type PartDefinition } from "./part";
import { PINS_PER_DRIVE, driveKey, driveMax, driveWords, pinModeOf } from "./pin-drive";

/** USB 5 V rail and the 3.3 V regulator, as sources with a small resistance (no source loops). */
const RAIL_5V_OHMS = 0.1;
const RAIL_3V3_OHMS = 1;
/** RESET pull-up on the board. */
const RESET_PULLUP_OHMS = 10e3;
/** A pin with nothing driving it: a leak far below any real one, so no node ever floats. */
const LEAK_OHMS = 1e9;

/** A pin that is not I/O, as on the headers: a source behind a resistance, or just a leak. */
export type BoardPowerPin = {
  readonly id: string;
  readonly name: string;
  readonly type: "power-out" | "power-in" | "input";
  readonly ohms: number;
  readonly volts: number;
};
/** Those of an Arduino; GND comes first on every board. */
const ARDUINO_POWER: readonly BoardPowerPin[] = [
  { id: "GND", name: "GND (0 V)", type: "power-out", ohms: 0, volts: 0 },
  { id: "V5", name: "5V", type: "power-out", ohms: RAIL_5V_OHMS, volts: 5 },
  { id: "V3V3", name: "3.3V", type: "power-out", ohms: RAIL_3V3_OHMS, volts: 3.3 },
  { id: "VIN", name: "VIN (7–12 V in)", type: "power-in", ohms: LEAK_OHMS, volts: 0 },
  { id: "IOREF", name: "IOREF", type: "power-out", ohms: RAIL_5V_OHMS, volts: 5 },
  { id: "AREF", name: "AREF (analog reference)", type: "input", ohms: LEAK_OHMS, volts: 0 },
  { id: "RESET", name: "RESET", type: "input", ohms: RESET_PULLUP_OHMS, volts: 5 },
];

const PROGRAM_LABELS = {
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
  python: "Python files (Code panel)",
  "py-blink": "Blink, LED and GP15 (built-in)",
  "py-button": "Button on GP14 (built-in)",
  "esp-blink": "Blink, LED and GPIO 4 (built-in)",
  "esp-button": "Button on GPIO 13 (built-in)",
  "esp-fade": "Fade, PWM on GPIO 4 (built-in)",
  "esp-sweep": "Servo sweep on GPIO 18 (built-in)",
  none: "No program",
} as const;
export type BoardProgramId = keyof typeof PROGRAM_LABELS;
/** Every program for the Uno's chip. */
export const ALL_PROGRAMS = (Object.keys(PROGRAM_LABELS) as BoardProgramId[]).filter(
  (id) => !/^(?:py|esp)/.test(id),
);

/**
 * Voltage of an I/O pin with nothing wired to it, in `mode` (against GND): where its driver, clamp
 * diodes and leak add up to no current (bisection; the current falls as the voltage rises). Kept
 * per chip and mode: it depends on nothing else.
 */
const openVoltsByMode = new Map<string, number>();
function openVolts(mode: PinMode, profile: ElectricalProfile): number {
  const key = `${profile.id} ${mode}`;
  const known = openVoltsByMode.get(key);
  if (known !== undefined) return known;
  const drive = pinDrive(mode, profile);
  const clamp = clampBranch(profile);
  const vcc = profile.vcc;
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
  openVoltsByMode.set(key, volts);
  return volts;
}

/** A pin of the symbol: its place along the edge (mils), and the text inside the body. */
export type EdgePin = { readonly id: string; readonly at: number; readonly text: string };

/** `ids` from `first` on, one every 100 mils. */
export const edge = (ids: readonly string[], first: number): EdgePin[] =>
  ids.map((id, i) => ({ id, at: first + i * 100, text: id }));

export type McuBoardPart = {
  readonly type: string;
  /** Its board file. */
  readonly board: string;
  readonly name: string;
  readonly description: string;
  readonly keywords: readonly string[];
  /** The two lines in the middle of the body. */
  readonly title: readonly [string, string];
  /** Half the width of the body; pins stand 200 mils outside it. */
  readonly bodyX: number;
  readonly left: readonly EdgePin[];
  readonly right: readonly EdgePin[];
  /** Pins above and below the body: a board with more pins than its two sides can show. */
  readonly top?: readonly EdgePin[];
  readonly bottom?: readonly EdgePin[];
  /** Where the designator stands along the top edge (default the middle). */
  readonly designatorX?: number;
  readonly programs: readonly BoardProgramId[];
  /** What a new board runs (default `blink`). */
  readonly defaultProgram?: BoardProgramId;
  readonly programLabels?: Partial<Record<BoardProgramId, string>>;
  /** Half the height of the body. */
  readonly bodyY?: number;
  readonly designatorPrefix?: string;
  /** Default: an Arduino's. */
  readonly power?: readonly BoardPowerPin[];
  readonly ioName?: (id: string) => string;
  /** An LED on the board, on a pin of the chip that has no header pin. */
  readonly led?: { readonly pin: string; readonly x: number; readonly y: number };
};

const DEFAULT_BODY_Y = 800;
const STUB = 200;
/** Shorter above and below, so that the drawing stays low enough for a laptop's canvas. */
const SHORT_STUB = 100;

export function mcuBoardPart(spec: McuBoardPart): PartDefinition {
  const board = boardById(spec.board);
  const profile = board && electricalProfile(board.mcu.electrical);
  if (!board || !profile) throw new Error(`${spec.type}: unknown board or chip`);
  /** Every I/O pin the program can drive, and those of them with a header pin. */
  const ioPins = ioPinsOf(board);
  const headerPins = ioPins.filter(
    (id) => board.pins.find((pin) => pin.id === id)?.header !== false,
  );
  const BODY_Y = spec.bodyY ?? DEFAULT_BODY_Y;
  /** Inputs of the ADC that are no port pins (Nano A6, A7): they only ever take a voltage. */
  const analogPins = board.pins.filter((pin) => pin.kind === "analog").map((pin) => pin.id);
  const has = new Set(
    [...spec.left, ...spec.right, ...(spec.top ?? []), ...(spec.bottom ?? [])].map((pin) => pin.id),
  );
  const powerPins = (spec.power ?? ARDUINO_POWER).filter((pin) => has.has(pin.id));
  const words = driveWords(ioPins.length);
  const bodyX = spec.bodyX;
  const pinX = bodyX + STUB;
  const bottom = spec.bottom ?? [];
  const top = spec.top ?? [];
  const pinY = BODY_Y + SHORT_STUB;

  const body: Primitive[] = [
    { kind: "rect", x: -bodyX, y: -BODY_Y, width: 2 * bodyX, height: 2 * BODY_Y },
    ...spec.left.map((p) => line(-pinX, p.at, -bodyX, p.at)),
    ...spec.right.map((p) => line(bodyX, p.at, pinX, p.at)),
    ...top.map((p) => line(p.at, -pinY, p.at, -BODY_Y)),
    ...bottom.map((p) => line(p.at, BODY_Y, p.at, pinY)),
  ];
  const pinText: PinText[] = [
    ...spec.left.map((p) => ({ text: p.text, x: -bodyX + 110, y: p.at })),
    ...spec.right.map((p) => ({ text: p.text, x: bodyX - 90, y: p.at })),
    ...top.map((p) => ({ text: p.text.replace(/^D/, ""), x: p.at, y: -BODY_Y + 60 })),
    ...bottom.map((p) => ({ text: p.text.replace(/^D/, ""), x: p.at, y: BODY_Y - 60 })),
    { text: spec.title[0], x: 0, y: -60 },
    { text: spec.title[1], x: 0, y: 40 },
    ...(spec.led ? [{ text: "LED", x: spec.led.x, y: spec.led.y + 80 }] : []),
  ];
  if (spec.led) {
    body.push({ kind: "circle", cx: spec.led.x, cy: spec.led.y, r: 24 });
  }
  const ioName = (id: string) => {
    if (spec.ioName) return spec.ioName(id);
    const number = board.pins.find((pin) => pin.id === id)?.arduinoPin;
    return id.startsWith("A") ? `Pin ${id} (analog in, digital ${number})` : `Pin ${id.slice(1)}`;
  };

  return definePart({
    type: spec.type,
    name: spec.name,
    description: spec.description,
    category: "microcontroller",
    keywords: [...spec.keywords],
    designatorPrefix: spec.designatorPrefix ?? "A",
    symbol: {
      bounds: {
        minX: -pinX,
        minY: top.length ? -pinY : -BODY_Y,
        maxX: pinX,
        maxY: bottom.length ? pinY : BODY_Y,
      },
      pins: [
        ...spec.left.map((p) => ({ id: p.id, x: -pinX, y: p.at })),
        ...spec.right.map((p) => ({ id: p.id, x: pinX, y: p.at })),
        ...top.map((p) => ({ id: p.id, x: p.at, y: -pinY })),
        ...bottom.map((p) => ({ id: p.id, x: p.at, y: pinY })),
      ],
      body: { iec: body, ansi: body },
      labels: {
        designator: { x: spec.designatorX ?? 0, y: -BODY_Y - 80 },
        value: { x: 0, y: (bottom.length ? pinY : BODY_Y) + 80 },
      },
      pinText,
    },
    model: {
      // GND must be wired (or the pins drive nothing); the others only when the sketch uses them.
      pins: [
        ...powerPins.map(({ id, name, type }) => ({ id, name, type, optional: id !== "GND" })),
        ...headerPins.map((id) => ({
          id,
          name: ioName(id),
          type: "bidirectional" as const,
          optional: true,
        })),
        ...analogPins.map((id) => ({
          id,
          name: `Pin ${id} (analog in only)`,
          type: "input" as const,
          optional: true,
        })),
      ],
      properties: [
        {
          kind: "choice",
          key: "program",
          label: "Program",
          options: [...spec.programs],
          optionLabels: Object.fromEntries(
            spec.programs.map((id) => [id, spec.programLabels?.[id] ?? PROGRAM_LABELS[id]]),
          ),
          default: spec.defaultProgram ?? "blink",
        },
        // What the program drives on each I/O pin (see `pin-drive.ts`).
        ...Array.from({ length: words }, (_, index) => ({
          kind: "number" as const,
          key: driveKey(index),
          label: "Pin drive",
          quantity: "ratio" as const,
          default: 0,
          min: 0,
          max: driveMax(Math.min(PINS_PER_DRIVE, ioPins.length - index * PINS_PER_DRIVE)),
          live: true,
          driven: true,
        })),
      ],
      branches: 0,
      stateSize: 0,
      // A pin's mean voltage under PWM, for the Inspector (ADR 034 §4): as a meter would read it.
      averaged: {
        ...Object.fromEntries(headerPins.map((pin) => [`v_${pin}`, 0.1])),
        ...(spec.led ? { boardLed: 0.03 } : {}),
      },
      // In a circuit with no ground, the board's GND is 0 V. Every pin conducts to GND (default
      // dcPaths: all pins joined).
      referencePin: 0,
      create({ props, nodes, open = [] }) {
        const drive = Array.from({ length: words }, (_, index) => {
          const value = props[driveKey(index)];
          return typeof value === "number" ? value : 0;
        });
        const at = (i: number) => nodes[i] ?? 0;
        const vcc = profile.vcc;
        const gnd = at(0);
        /**
         * An unwired pin (ADR 034 §3) is solved here, once per drive: its voltage is where its own
         * current is zero, the same value the circuit would find. It is stamped as that voltage on
         * its own (1 S to 0 V), not against GND: two dozen pin nodes joined to the GND node made
         * every Newton step's matrix fill in. The run says so only while GND is the circuit's 0 V.
         */
        const alone = (i: number) => open[i] === true;
        /** The power pins (after GND) as Norton sources to GND, in pin order. */
        const power = powerPins.slice(1).map(({ ohms, volts }, k) => ({
          node: at(1 + k),
          g: 1 / ohms,
          i: volts / ohms,
          open: alone(1 + k),
        }));
        const clamp = clampBranch(profile);
        const io = [...headerPins, ...analogPins].map((id, k) => {
          const mode = k < headerPins.length ? pinModeOf(drive, ioPins.indexOf(id)) : "input";
          const index = powerPins.length + k;
          const open = alone(index);
          const volts = open ? openVolts(mode, profile) : 0;
          return { id, mode, node: at(index), drive: pinDrive(mode, profile), open, volts };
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
              ctx.current(0, pin.node, pin.volts);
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
            const lit =
              spec.led && pinModeOf(drive, ioPins.indexOf(spec.led.pin)) === "output-high" ? 1 : 0;
            const led = {
              key: "boardLed",
              label: "LED on the board",
              quantity: "percent" as const,
              value: lit,
            };
            const pins = io.flatMap((pin) => {
              // Only the pins the program drives (an input's value is the circuit's, on its net).
              if (pin.mode === "input" || (pin.mode === "input-pulldown" && pin.open)) return [];
              const v = pinVolts(solution, pin.node);
              const volts = {
                key: `v_${pin.id}`,
                label: `${pin.id} voltage`,
                quantity: "voltage" as const,
                value: v,
              };
              if (pin.mode === "input-pullup" || pin.mode === "input-pulldown") return [volts];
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
            return spec.led ? [led, ...pins] : pins;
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
}
