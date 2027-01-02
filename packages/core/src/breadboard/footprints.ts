/**
 * Breadboard footprints (ADR 021 §3): where each pin of a part goes, in pitches (100 mil) from the
 * footprint origin, and which body the view draws. Real packages and pinouts; along a row no two
 * pins share a strip. Parts that live off the board (supplies, instruments, motor) have leads: their
 * pins are lead ends, and the body is drawn beside them (`body` extends above the leads).
 */
import { BREADBOARD_PITCH, type BoardPlacement, type Part } from "../project";

export type BodyKind =
  | "axial-resistor"
  | "axial-diode"
  | "axial-glass-diode"
  | "axial-inductor"
  | "axial-fuse"
  | "ceramic-capacitor"
  | "led"
  | "led-rgb"
  | "ldr"
  | "ntc"
  | "trimmer"
  | "tactile-button"
  | "slide-switch"
  | "to92"
  | "to220"
  | "sot223-breakout"
  | "dip"
  | "relay"
  | "seven-segment"
  | "buzzer"
  | "oled-module"
  | "lcd-module"
  | "servo"
  | "nano-board"
  | "pico-board"
  | "esp32-board"
  | "leads";

export interface Footprint {
  readonly body: BodyKind;
  /** Pin id → offset in pitches (rotation 0). */
  readonly pins: Readonly<Record<string, readonly [number, number]>>;
  /** More holes of a pin that comes out twice (a Nano's GND and RESET): joined inside the part. */
  readonly also?: readonly { readonly pin: string; readonly at: readonly [number, number] }[];
  /** Body outline in pitches (rotation 0), around the pins. */
  readonly bounds: {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
  };
  /** Text printed on the body ("2N3904", "LM358", "7805"). */
  readonly marking?: string;
  /** Leads only: what is at the other end (drawn as a small box). */
  readonly device?:
    | "battery"
    | "supply"
    | "current-source"
    | "generator"
    | "meter"
    | "scope"
    | "motor"
    | "ground"
    | "board";
}

const row = (ids: readonly string[], dx = 1): Record<string, [number, number]> =>
  Object.fromEntries(ids.map((id, i) => [id, [i * dx, 0] as [number, number]]));

const numbered = (letter: string, from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => `${letter}${from + i}`);

/** The Pico's two rows of twenty pins, from the USB end (its datasheet, figure 4). */
const PICO_NEAR = [
  ...["GP0", "GP1", "GND", "GP2", "GP3", "GP4", "GP5", "GND", "GP6", "GP7"],
  ...["GP8", "GP9", "GND", "GP10", "GP11", "GP12", "GP13", "GND", "GP14", "GP15"],
];
const PICO_FAR = [
  ...["VBUS", "VSYS", "GND", "EN3V3", "V3V3", "AREF", "GP28", "GND", "GP27", "GP26"],
  ...["RUN", "GP22", "GND", "GP21", "GP20", "GP19", "GP18", "GND", "GP17", "GP16"],
];

/**
 * The ESP32 board's two rows of nineteen pins from the USB end, in the order of Espressif's DevKitC
 * (its user guide, headers J3 and J2).
 */
const ESP32_NEAR = [
  ...["IO6", "IO7", "IO8", "IO15", "IO2", "IO0", "IO4", "IO16", "IO17", "IO5"],
  ...["IO18", "IO19", "GND", "IO21", "IO3", "IO1", "IO22", "IO23", "GND"],
];
const ESP32_FAR = [
  ...["V5", "IO11", "IO10", "IO9", "IO13", "GND", "IO12", "IO14", "IO27", "IO26"],
  ...["IO25", "IO33", "IO32", "IO35", "IO34", "IO39", "IO36", "EN", "V3V3"],
];

/** A board that lies across the channel on two rows of pins: GND is its first one in the near row. */
const twoRows = (near: readonly string[], far: readonly string[], span: number) => {
  const first = near.indexOf("GND");
  const all = [near, far].flatMap((ids, side) =>
    ids.map((id, i) => ({
      id,
      at: [i, side * -span] as const,
      main: id !== "GND" || (side === 0 && i === first),
    })),
  );
  return {
    pins: Object.fromEntries(all.filter((pin) => pin.main).map(({ id, at }) => [id, at])),
    also: all.filter((pin) => !pin.main).map(({ id, at }) => ({ pin: id, at })),
  };
};

const axial = (body: BodyKind, a: string, b: string, span: number): Footprint => ({
  body,
  pins: { [a]: [0, 0], [b]: [span, 0] },
  bounds: { minX: 0, minY: -0.5, maxX: span, maxY: 0.5 },
});
const radial = (body: BodyKind, a: string, b: string): Footprint => ({
  body,
  pins: { [a]: [0, 0], [b]: [1, 0] },
  bounds: { minX: -0.5, minY: -1, maxX: 1.5, maxY: 0.5 },
});
const to92 = (ids: readonly string[], marking: string): Footprint => ({
  body: "to92",
  pins: row(ids),
  bounds: { minX: -0.5, minY: -1.2, maxX: 2.5, maxY: 0.5 },
  marking,
});
const leads = (
  ids: readonly string[],
  device: NonNullable<Footprint["device"]>,
  marking?: string,
): Footprint => ({
  body: "leads",
  pins: row(ids),
  bounds: { minX: -1, minY: -5, maxX: Math.max(ids.length - 1, 1) + 1, maxY: 0.5 },
  device,
  ...(marking ? { marking } : {}),
});
/** DIP-like: pins on the bottom row (y 0) and the top row (y −span) across the channel. */
const straddle = (
  body: BodyKind,
  bottom: Record<string, number>,
  top: Record<string, number>,
  span: number,
  width: number,
  marking?: string,
): Footprint => ({
  body,
  pins: {
    ...Object.fromEntries(Object.entries(bottom).map(([id, x]) => [id, [x, 0] as const])),
    ...Object.fromEntries(Object.entries(top).map(([id, x]) => [id, [x, -span] as const])),
  },
  bounds: { minX: -0.5, minY: -span + 0.3, maxX: width - 0.5, maxY: -0.3 },
  ...(marking ? { marking } : {}),
});

const FOOTPRINTS: Readonly<Record<string, Footprint>> = {
  resistor: axial("axial-resistor", "1", "2", 4),
  capacitor: radial("ceramic-capacitor", "1", "2"),
  inductor: axial("axial-inductor", "1", "2", 3),
  fuse: axial("axial-fuse", "1", "2", 4),
  "diode.1n4007": axial("axial-diode", "a", "k", 4),
  "diode.1n4148": axial("axial-glass-diode", "a", "k", 4),
  "diode.zener": axial("axial-glass-diode", "a", "k", 4),
  led: radial("led", "a", "k"),
  "sensor.ldr": radial("ldr", "1", "2"),
  "sensor.ntc-thermistor": radial("ntc", "1", "2"),
  "led.rgb": {
    body: "led-rgb",
    pins: row(["r", "com", "g", "b"]),
    bounds: { minX: -0.5, minY: -1.2, maxX: 3.5, maxY: 0.5 },
  },
  "resistor.potentiometer": {
    body: "trimmer",
    pins: row(["1", "w", "2"]),
    bounds: { minX: -0.5, minY: -2, maxX: 2.5, maxY: 0.5 },
  },
  "switch.push-button": {
    body: "tactile-button",
    pins: { "1": [0, 0], "2": [2, 0] },
    bounds: { minX: -0.3, minY: -2, maxX: 2.3, maxY: 0.3 },
  },
  "switch.push-button-nc": {
    body: "tactile-button",
    pins: { "1": [0, 0], "2": [2, 0] },
    bounds: { minX: -0.3, minY: -2, maxX: 2.3, maxY: 0.3 },
    marking: "NC",
  },
  "switch.spst": {
    body: "slide-switch",
    pins: { "1": [0, 0], "2": [1, 0] },
    bounds: { minX: -0.6, minY: -1, maxX: 1.6, maxY: 0.4 },
  },
  "transistor.2n3904": to92(["e", "b", "c"], "2N3904"),
  "transistor.2n3906": to92(["e", "b", "c"], "2N3906"),
  "mosfet.2n7000": to92(["s", "g", "d"], "2N7000"),
  "mosfet.bs250": to92(["d", "g", "s"], "BS250"),
  "regulator.7805": {
    body: "to220",
    pins: row(["in", "gnd", "out"]),
    bounds: { minX: -0.6, minY: -3.5, maxX: 2.6, maxY: 0.3 },
    marking: "7805",
  },
  "regulator.ams1117-3v3": {
    body: "sot223-breakout",
    pins: row(["gnd", "out", "in"]),
    bounds: { minX: -0.6, minY: -2.5, maxX: 2.6, maxY: 0.4 },
    marking: "AMS1117",
  },
  // DIP-8: pin 1 OUT A, 2 IN− A, 3 IN+ A, 4 V−, 8 V+ (top row, above pin 1).
  "opamp.lm358": straddle("dip", { out: 0, "-": 1, "+": 2, "v-": 3 }, { "v+": 0 }, 3, 4, "LM358"),
  "opamp.ideal": straddle("dip", { out: 0, "-": 1, "+": 2 }, {}, 3, 4, "IDEAL"),
  "relay.spdt": straddle("relay", { a1: 0, com: 2, a2: 4 }, { no: 0, nc: 4 }, 3, 5),
  // A 0.56" display: rows 600 mil apart (bottom e d com c dp, top g f · a b).
  "display.7seg": straddle(
    "seven-segment",
    { e: 0, d: 1, com: 2, c: 3, dp: 4 },
    { g: 0, f: 1, a: 3, b: 4 },
    6,
    5,
  ),
  // The 0.96" module: 27 × 27 mm, four pins in the middle of one edge (drawn at the bottom, so the
  // glass lies clear of the holes in use).
  "display.oled-ssd1306": {
    body: "oled-module",
    pins: row(["gnd", "vcc", "scl", "sda"]),
    bounds: { minX: -3.8, minY: -9.6, maxX: 6.8, maxY: 0.5 },
  },
  "display.oled-ssd1306-spi": {
    body: "oled-module",
    pins: row(["gnd", "vcc", "clk", "mosi", "res", "dc", "cs"]),
    bounds: { minX: -2.3, minY: -9.6, maxX: 8.3, maxY: 0.5 },
  },
  // The 1602 module with its backpack: 80 × 36 mm, drawn above its four pins.
  "display.lcd-1602-i2c": {
    body: "lcd-module",
    pins: row(["gnd", "vcc", "sda", "scl"]),
    bounds: { minX: -14.2, minY: -14.2, maxX: 17.2, maxY: 0.5 },
  },
  "buzzer.active": {
    body: "buzzer",
    pins: { "+": [0, 0], "-": [3, 0] },
    bounds: { minX: -1, minY: -2.5, maxX: 4, maxY: 0.5 },
  },
  "buzzer.passive": {
    body: "buzzer",
    pins: { "+": [0, 0], "-": [3, 0] },
    bounds: { minX: -1, minY: -2.5, maxX: 4, maxY: 0.5 },
  },
  "source.battery": leads(["+", "-"], "battery"),
  "source.dc-voltage": leads(["+", "-"], "supply"),
  "source.dc-current": leads(["out", "in"], "current-source"),
  "source.function-generator": leads(["+", "-"], "generator"),
  "instrument.multimeter": leads(["+", "com"], "meter"),
  "instrument.oscilloscope": leads(["a", "b", "c", "d", "com"], "scope"),
  // Off the breadboard, wired with jumpers (its own board drawing comes with the board views).
  "board.arduino-uno": leads(
    [
      "GND",
      "V5",
      "V3V3",
      "VIN",
      "IOREF",
      "AREF",
      "RESET",
      ...Array.from({ length: 14 }, (_, i) => `D${i}`),
      ...Array.from({ length: 6 }, (_, i) => `A${i}`),
    ],
    "board",
    "ARDUINO UNO",
  ),
  // 45 × 18 mm, its two rows 600 mil apart across the channel, the USB socket to the left.
  "board.arduino-nano": {
    body: "nano-board",
    pins: {
      ...row(["D13", "V3V3", "AREF", ...numbered("A", 0, 7), "V5", "RESET", "GND", "VIN"]),
      ...Object.fromEntries(
        [...numbered("D", 2, 12).reverse(), null, null, "D0", "D1"].flatMap((id, i) =>
          id === null ? [] : [[id, [i, -6] as const]],
        ),
      ),
    },
    also: [
      { pin: "GND", at: [11, -6] },
      { pin: "RESET", at: [12, -6] },
    ],
    bounds: { minX: -1.4, minY: -6.6, maxX: 15.4, maxY: 0.6 },
    marking: "NANO",
  },
  // 51 × 21 mm, its two rows 700 mil apart across the channel, the USB socket to the left. Eight of
  // its forty pins are GND.
  "board.raspberry-pi-pico": {
    body: "pico-board",
    ...twoRows(PICO_NEAR, PICO_FAR, 7),
    bounds: { minX: -0.6, minY: -7.6, maxX: 19.6, maxY: 0.6 },
    marking: "PICO",
  },
  // 48 × 25.4 mm with its rows 900 mil apart, as the NodeMCU-32S (Espressif's own board is 100 mil wider
  // and leaves free holes on one side only); the module's antenna reaches 6 mm past the board.
  "board.esp32-devkit": {
    body: "esp32-board",
    ...twoRows(ESP32_NEAR, ESP32_FAR, 9),
    bounds: { minX: -0.5, minY: -9.5, maxX: 20.9, maxY: 0.5 },
    marking: "ESP32",
  },
  // Off the breadboard like the Uno; its 77 leads end in two rows, one on each side of the channel.
  "board.arduino-mega-2560": {
    ...leads(numbered("D", 0, 38), "board", "ARDUINO MEGA 2560"),
    pins: {
      ...row(numbered("D", 0, 38)),
      ...Object.fromEntries(
        [
          ...["GND", "V5", "V3V3", "VIN", "IOREF", "AREF", "RESET"],
          ...numbered("A", 0, 15),
          ...numbered("D", 39, 53),
        ].map((id, i) => [id, [i, -3] as const]),
      ),
    },
    bounds: { minX: -1, minY: -8, maxX: 39, maxY: 0.5 },
  },
  "motor.dc": leads(["+", "-"], "motor"),
  // A 9 g servo, 23 × 12 mm, lying above the three wires of its plug.
  "motor.servo": {
    body: "servo",
    pins: row(["gnd", "vcc", "sig"]),
    bounds: { minX: -4, minY: -10.5, maxX: 6, maxY: 0.5 },
  },
  ground: leads(["1"], "ground"),
};

export function footprintFor(type: string): Footprint | undefined {
  return FOOTPRINTS[type];
}

export const footprintTypes = (): string[] => Object.keys(FOOTPRINTS);

/** Rotates a local offset (pitches) by a quarter-turn placement, clockwise as in the schematic. */
export function rotateOffset(
  [x, y]: readonly [number, number],
  rotation: BoardPlacement["rotation"],
): [number, number] {
  switch (rotation) {
    case 90:
      return [-y || 0, x];
    case 180:
      return [-x || 0, -y || 0];
    case 270:
      return [y, -x || 0];
    default:
      return [x, y];
  }
}

export interface BoardPin {
  readonly part: string;
  readonly pin: string;
  /** World mils. */
  readonly x: number;
  readonly y: number;
}

/** Where a placed part's pins are on the breadboard (world mils); a pin with two holes twice. */
export function boardPinsOf(part: Pick<Part, "id" | "type" | "board">): BoardPin[] {
  const footprint = footprintFor(part.type);
  if (!footprint || !part.board) return [];
  const { x, y, rotation } = part.board;
  const holes = [
    ...Object.entries(footprint.pins),
    ...(footprint.also ?? []).map(({ pin, at }) => [pin, at] as const),
  ];
  return holes.map(([pin, offset]) => {
    const [dx, dy] = rotateOffset(offset, rotation);
    return { part: part.id, pin, x: x + dx * BREADBOARD_PITCH, y: y + dy * BREADBOARD_PITCH };
  });
}

/** A placed footprint's body outline (world mils). */
export function boardBoundsOf(part: Pick<Part, "type" | "board">) {
  const footprint = footprintFor(part.type);
  if (!footprint || !part.board) return null;
  const { x, y, rotation } = part.board;
  const { minX, minY, maxX, maxY } = footprint.bounds;
  const corners = [rotateOffset([minX, minY], rotation), rotateOffset([maxX, maxY], rotation)];
  const xs = corners.map((c) => x + c[0] * BREADBOARD_PITCH);
  const ys = corners.map((c) => y + c[1] * BREADBOARD_PITCH);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}
