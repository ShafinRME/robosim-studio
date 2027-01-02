/**
 * Light-emitting diode (ADR 013): a junction with n = 2 and 10 Ω series resistance whose saturation
 * current is fitted so it has the colour's typical forward voltage at 20 mA. Brightness is the
 * current relative to 20 mA, the usual rated current of a 5 mm LED. No reverse breakdown is
 * modelled (datasheets only allow 5 V reverse; the LED simply blocks).
 */
import { numberProp } from "../../circuit/component";
import { THERMAL_VOLTAGE, createJunctionDevice, type JunctionModel } from "../../circuit/junction";
import { ledBrightness } from "../../circuit/led-array";
import { junctionSpice } from "../../spice/format";
import { DIODE_PINS, diodeBody } from "../draw";
import { definePart } from "../part";

export const LED_COLORS = ["red", "orange", "yellow", "green", "blue", "white"] as const;
export type LedColor = (typeof LED_COLORS)[number];

/** Typical forward voltage at 20 mA (V) of 5 mm LEDs. */
export const LED_FORWARD_VOLTAGE: Readonly<Record<LedColor, number>> = {
  red: 2.0,
  orange: 2.0,
  yellow: 2.1,
  green: 2.2,
  blue: 3.2,
  white: 3.2,
};
/** Names shown in the Inspector. */
export const LED_COLOR_NAMES: Readonly<Record<LedColor, string>> = {
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  white: "White",
};
/**
 * Colour of the light (for the glow on the schematic): typical peak wavelengths 630, 605, 590, 525
 * and 470 nm, and a warm white so a white LED still shows on a light canvas.
 */
export const LED_LIGHT: Readonly<Record<LedColor, string>> = {
  red: "#ff2a1f",
  orange: "#ff8a1c",
  yellow: "#ffd21f",
  green: "#2bd66b",
  blue: "#2a7bff",
  white: "#ffe9a8",
};
/** Rated current (A): brightness 100 %. */
export const LED_RATED_CURRENT = 0.02;
const LED_N = 2;
const LED_RS = 10;

/** Saturation current giving `vf` at the rated current. */
export function ledSaturationCurrent(vf: number): number {
  const junction = vf - LED_RATED_CURRENT * LED_RS;
  return LED_RATED_CURRENT / Math.expm1(junction / (LED_N * THERMAL_VOLTAGE));
}

/** The junction of one LED with forward voltage `vf` at the rated current. */
export function ledJunction(vf: number): JunctionModel {
  return { forward: { is: ledSaturationCurrent(vf), n: LED_N, rs: LED_RS } };
}

export default definePart({
  type: "led",
  name: "LED",
  description:
    "A diode that lights up when current flows from anode (+) to cathode. Always use a resistor in series.",
  category: "semiconductor",
  keywords: ["led", "light", "lamp", "diode", "indicator", "red", "green", "blue"],
  designatorPrefix: "LED",
  symbol: {
    bounds: { minX: -200, minY: -110, maxX: 200, maxY: 60 },
    pins: DIODE_PINS,
    body: diodeBody("plain", true),
    labels: { designator: { x: 0, y: -150 }, value: { x: 0, y: 100 } },
  },
  model: {
    pins: [
      { id: "a", name: "Anode", type: "passive" },
      { id: "k", name: "Cathode", type: "passive" },
    ],
    properties: [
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
        label: "Max current",
        quantity: "current",
        default: 0.03,
        min: 0,
        exclusiveMin: true,
        max: 10,
      },
    ],
    branches: 0,
    stateSize: 0,
    // The eye averages a PWM-driven LED, as a meter does its current (ADR 034 §4).
    averaged: { brightness: 0.03, current: 0.1 },
    dcPaths: [[0, 1]],
    spice(ctx) {
      const [a = "0", k = "0"] = ctx.nodes;
      const color = (LED_COLORS as readonly string[]).includes(String(ctx.props.color))
        ? (ctx.props.color as LedColor)
        : "red";
      return junctionSpice(ctx, a, k, ledJunction(LED_FORWARD_VOLTAGE[color]));
    },
    create({ props, nodes }) {
      const color = (LED_COLORS as readonly string[]).includes(String(props.color))
        ? (props.color as LedColor)
        : "red";
      void numberProp(props, "maxCurrent"); // a rating only (checked after the solve)
      return createJunctionDevice(nodes, ledJunction(LED_FORWARD_VOLTAGE[color]), (current) => [
        {
          key: "brightness",
          label: "Brightness",
          quantity: "percent",
          value: ledBrightness(current, LED_RATED_CURRENT),
        },
      ]);
    },
  },
});
