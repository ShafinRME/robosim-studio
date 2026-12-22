/**
 * 7-segment display, one digit (ADR 019 §6): eight LEDs (segments a–g and the decimal point) with
 * one common pin. Common cathode by default (segments light when their pin is driven high through a
 * resistor), common anode as an option. Each segment is the LED model (ADR 013) of the chosen
 * colour: about 2 V at 20 mA for red, 100 % brightness at 20 mA, 30 mA maximum per segment.
 *
 * Pins follow the usual single-digit package: g f · a b along the top, e d COM c dp along the
 * bottom (the package's second COM pin is the same connection, so it is drawn once).
 */
import { numberProp } from "../../circuit/component";
import {
  COMMON_PINS,
  createLedArrayDevice,
  type CommonPin,
  type LedChannel,
} from "../../circuit/led-array";
import type { PinText, Primitive } from "../../schematic/symbols";
import { line } from "../draw";
import { definePart } from "../part";
import {
  LED_COLORS,
  LED_COLOR_NAMES,
  LED_FORWARD_VOLTAGE,
  LED_RATED_CURRENT,
  ledJunction,
  type LedColor,
} from "./led";

export const SEGMENTS = ["a", "b", "c", "d", "e", "f", "g", "dp"] as const;
export type Segment = (typeof SEGMENTS)[number];

/** Where each segment is drawn (mils, rotation 0): a line, or a dot for the decimal point. */
export const SEGMENT_SHAPES: Readonly<
  Record<Segment, { x1: number; y1: number; x2: number; y2: number }>
> = {
  a: { x1: -100, y1: -340, x2: 100, y2: -340 },
  b: { x1: 130, y1: -310, x2: 130, y2: -130 },
  c: { x1: 130, y1: -70, x2: 130, y2: 110 },
  d: { x1: -100, y1: 140, x2: 100, y2: 140 },
  e: { x1: -130, y1: -70, x2: -130, y2: 110 },
  f: { x1: -130, y1: -310, x2: -130, y2: -130 },
  g: { x1: -100, y1: -100, x2: 100, y2: -100 },
  dp: { x1: 200, y1: 140, x2: 200, y2: 140 },
};

/** Pin positions: four segments on top, four and COM at the bottom (100-mil grid). */
const PIN_AT: Readonly<Record<Segment | "com", { x: number; y: number }>> = {
  g: { x: -200, y: -600 },
  f: { x: -100, y: -600 },
  a: { x: 100, y: -600 },
  b: { x: 200, y: -600 },
  e: { x: -200, y: 500 },
  d: { x: -100, y: 500 },
  com: { x: 0, y: 500 },
  c: { x: 100, y: 500 },
  dp: { x: 200, y: 500 },
};

const BODY_TOP = -500;
const BODY_BOTTOM = 400;

const BODY: Primitive[] = [
  { kind: "rect", x: -300, y: BODY_TOP, width: 600, height: BODY_BOTTOM - BODY_TOP },
  ...SEGMENTS.filter((s) => s !== "dp").map((s) => {
    const { x1, y1, x2, y2 } = SEGMENT_SHAPES[s];
    return line(x1, y1, x2, y2);
  }),
  { kind: "circle", cx: SEGMENT_SHAPES.dp.x1, cy: SEGMENT_SHAPES.dp.y1, r: 16 },
  // Pin leads from the body to the pins.
  ...(["g", "f", "a", "b"] as const).map((p) => line(PIN_AT[p].x, -600, PIN_AT[p].x, BODY_TOP)),
  ...(["e", "d", "com", "c", "dp"] as const).map((p) =>
    line(PIN_AT[p].x, BODY_BOTTOM, PIN_AT[p].x, 500),
  ),
];

const PIN_TEXT: PinText[] = [
  ...(["g", "f", "a", "b"] as const).map((p) => ({ text: p, x: PIN_AT[p].x, y: -440 })),
  ...(["e", "d", "c", "dp"] as const).map((p) => ({ text: p, x: PIN_AT[p].x, y: 330 })),
  { text: "COM", x: 0, y: 330 },
];

const PIN_NAMES: Readonly<Record<Segment, string>> = {
  a: "Segment a (top)",
  b: "Segment b (top right)",
  c: "Segment c (bottom right)",
  d: "Segment d (bottom)",
  e: "Segment e (bottom left)",
  f: "Segment f (top left)",
  g: "Segment g (middle)",
  dp: "Decimal point (dp)",
};

/** Segments lit for each digit 0–9 (the usual patterns). */
export const DIGIT_SEGMENTS: readonly (readonly Segment[])[] = [
  ["a", "b", "c", "d", "e", "f"],
  ["b", "c"],
  ["a", "b", "d", "e", "g"],
  ["a", "b", "c", "d", "g"],
  ["b", "c", "f", "g"],
  ["a", "c", "d", "f", "g"],
  ["a", "c", "d", "e", "f", "g"],
  ["a", "b", "c"],
  ["a", "b", "c", "d", "e", "f", "g"],
  ["a", "b", "c", "d", "f", "g"],
];

export const COMMON_PIN_NAMES: Readonly<Record<CommonPin, string>> = {
  cathode: "Common cathode",
  anode: "Common anode",
};

export default definePart({
  type: "display.7seg",
  name: "7-segment display",
  description:
    "Eight LEDs shaped as a digit (a–g) and a decimal point, with one common pin. Each segment needs its own resistor.",
  category: "output",
  keywords: ["7-segment", "seven segment", "7seg", "display", "digit", "led", "numeric", "ds"],
  designatorPrefix: "DS",
  symbol: {
    bounds: { minX: -300, minY: -600, maxX: 300, maxY: 500 },
    pins: [...SEGMENTS, "com" as const].map((id) => ({ id, ...PIN_AT[id] })),
    body: { iec: BODY, ansi: BODY },
    labels: { designator: { x: 380, y: -160 }, value: { x: 380, y: -80 } },
    pinText: PIN_TEXT,
  },
  model: {
    pins: [
      // A digit uses only some segments: the others are left open without a warning.
      ...SEGMENTS.map((id) => ({
        id,
        name: PIN_NAMES[id],
        type: "passive" as const,
        optional: true,
      })),
      { id: "com", name: "Common (COM)", type: "passive" },
    ],
    properties: [
      {
        kind: "choice",
        key: "common",
        label: "Common pin",
        options: COMMON_PINS,
        optionLabels: COMMON_PIN_NAMES,
        default: "cathode",
      },
      {
        kind: "choice",
        key: "color",
        label: "Colour",
        options: LED_COLORS,
        optionLabels: LED_COLOR_NAMES,
        default: "red",
      },
      {
        kind: "number",
        key: "maxCurrent",
        label: "Max current per segment",
        quantity: "current",
        default: 0.03,
        min: 0,
        exclusiveMin: true,
        max: 10,
      },
    ],
    branches: 0,
    stateSize: 0,
    averaged: Object.fromEntries(SEGMENTS.map((s) => [`seg.${s}`, 0.03])),
    dcPaths: SEGMENTS.map((_, i) => [i, SEGMENTS.length] as const),
    create({ props, nodes }) {
      const color = (LED_COLORS as readonly string[]).includes(String(props.color))
        ? (props.color as LedColor)
        : "red";
      const common: CommonPin = props.common === "anode" ? "anode" : "cathode";
      void numberProp(props, "maxCurrent"); // a rating only (checked after the solve)
      const model = ledJunction(LED_FORWARD_VOLTAGE[color]);
      const channels: LedChannel[] = SEGMENTS.map((s) => ({
        key: `seg.${s}`,
        label: s === "dp" ? "Decimal point" : `Segment ${s}`,
        model,
      }));
      return createLedArrayDevice(nodes, { channels, common, ratedCurrent: LED_RATED_CURRENT });
    },
  },
});
