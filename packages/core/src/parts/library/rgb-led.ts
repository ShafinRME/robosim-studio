/**
 * RGB LED (ADR 019 §6): a red, a green and a blue LED in one 5 mm package with a common pin.
 * Common cathode by default (the long leg to ground, each colour driven high through its own
 * resistor), common anode as an option. Typical forward voltages at 20 mA: red 2.0 V, green and
 * blue 3.2 V (InGaN chips, unlike a plain green LED). Each colour is the LED model (ADR 013); the
 * canvas mixes the three brightnesses into one colour of light.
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
import { LED_RATED_CURRENT, ledJunction } from "./led";
import { COMMON_PIN_NAMES } from "./seven-segment";

export const RGB_CHANNELS = ["red", "green", "blue"] as const;
export type RgbChannel = (typeof RGB_CHANNELS)[number];

/** Forward voltage (V) of each colour at 20 mA. */
export const RGB_FORWARD_VOLTAGE: Readonly<Record<RgbChannel, number>> = {
  red: 2.0,
  green: 3.2,
  blue: 3.2,
};

const ROWS: Readonly<Record<RgbChannel, number>> = { red: -200, green: 0, blue: 200 };
const PIN_IDS: Readonly<Record<RgbChannel, string>> = { red: "r", green: "g", blue: "b" };

/** Three diodes from the colour pins (left) to the common bus (right); `anode`: turned around. */
function rgbBody(common: CommonPin, filled: boolean): Primitive[] {
  const primitives: Primitive[] = [];
  for (const channel of RGB_CHANNELS) {
    const y = ROWS[channel];
    // Common cathode: the triangle points right, towards the common pin.
    const tip = common === "cathode" ? 50 : -50;
    const base = -tip;
    const triangle: (readonly [number, number])[] = [
      [base, y - 50],
      [base, y + 50],
      [tip, y],
    ];
    primitives.push(
      line(-300, y, -50, y),
      line(50, y, 200, y),
      filled
        ? { kind: "polygon", points: triangle }
        : { kind: "polyline", points: [...triangle, [base, y - 50]] },
      line(tip, y - 50, tip, y + 50),
    );
  }
  primitives.push(line(200, -200, 200, 200), line(200, 0, 300, 0));
  // The light: two arrows above the red diode.
  for (const dx of [0, 40]) {
    primitives.push(line(-10 + dx, -260, 26 + dx, -296), {
      kind: "polygon",
      points: [
        [34 + dx, -304],
        [12 + dx, -296],
        [26 + dx, -282],
      ],
    });
  }
  return primitives;
}

const PIN_TEXT: PinText[] = [
  ...RGB_CHANNELS.map((c) => ({
    text: PIN_IDS[c].toUpperCase(),
    x: -200,
    y: ROWS[c] - 50,
  })),
  { text: "COM", x: 260, y: -50 },
];

export default definePart({
  type: "led.rgb",
  name: "RGB LED",
  description:
    "A red, a green and a blue LED in one package with a common pin: mix them to make any colour. One resistor per colour.",
  category: "output",
  keywords: ["rgb", "led", "colour", "color", "red", "green", "blue", "light", "mix"],
  designatorPrefix: "LED",
  symbol: {
    bounds: { minX: -300, minY: -310, maxX: 300, maxY: 250 },
    pins: [
      ...RGB_CHANNELS.map((c) => ({ id: PIN_IDS[c], x: -300, y: ROWS[c] })),
      { id: "com", x: 300, y: 0 },
    ],
    body: { iec: rgbBody("cathode", false), ansi: rgbBody("cathode", true) },
    states: [
      {
        key: "common",
        value: "anode",
        body: { iec: rgbBody("anode", false), ansi: rgbBody("anode", true) },
      },
    ],
    labels: { designator: { x: 0, y: -360 }, value: { x: 0, y: 300 } },
    pinText: PIN_TEXT,
  },
  model: {
    pins: [
      // One or two colours may be used on their own: the others are left open without a warning.
      { id: "r", name: "Red", type: "passive", optional: true },
      { id: "g", name: "Green", type: "passive", optional: true },
      { id: "b", name: "Blue", type: "passive", optional: true },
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
        kind: "number",
        key: "maxCurrent",
        label: "Max current per colour",
        quantity: "current",
        default: 0.03,
        min: 0,
        exclusiveMin: true,
        max: 10,
      },
    ],
    branches: 0,
    stateSize: 0,
    averaged: { red: 0.03, green: 0.03, blue: 0.03 },
    dcPaths: [
      [0, 3],
      [1, 3],
      [2, 3],
    ],
    create({ props, nodes }) {
      const common: CommonPin = props.common === "anode" ? "anode" : "cathode";
      void numberProp(props, "maxCurrent"); // a rating only (checked after the solve)
      const channels: LedChannel[] = RGB_CHANNELS.map((c) => ({
        key: c,
        label: c[0]?.toUpperCase() + c.slice(1),
        model: ledJunction(RGB_FORWARD_VOLTAGE[c]),
      }));
      return createLedArrayDevice(nodes, { channels, common, ratedCurrent: LED_RATED_CURRENT });
    },
  },
});
