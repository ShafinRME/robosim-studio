/**
 * NTC thermistor (ADR 017 part file): resistance falls as it warms, by the β model
 * R = R₂₅ · exp(β · (1/T − 1/T₂₅)), T in kelvin, T₂₅ = 298.15 K. Defaults are the common
 * 10 kΩ / β = 3950 K part. *Temperature* is live: the on-canvas slider warms or cools it while the
 * circuit runs. Self-heating from its own current is not modelled.
 */
import { numberProp } from "../../circuit/component";
import { ZIGZAG, line } from "../draw";
import { definePart } from "../part";
import { spiceNumber } from "../../spice/format";

/** 0 °C in kelvin, and the rated temperature 25 °C in kelvin. */
export const KELVIN_OFFSET = 273.15;
export const NTC_REFERENCE_KELVIN = 25 + KELVIN_OFFSET;

/** Resistance (Ω) of an NTC with `r25` and `beta` (K) at `celsius`. */
export function ntcResistance(celsius: number, r25: number, beta: number): number {
  return r25 * Math.exp(beta * (1 / (celsius + KELVIN_OFFSET) - 1 / NTC_REFERENCE_KELVIN));
}

// IEC thermistor mark: a slanted line through the body with a short flat foot.
const MARK = [line(-150, 80, -110, 80), line(-110, 80, 120, -80)];

export default definePart({
  type: "sensor.ntc-thermistor",
  name: "NTC thermistor",
  description:
    "A temperature sensor: its resistance falls as it gets warmer (10 kΩ at 25 °C by default).",
  category: "input",
  keywords: ["ntc", "thermistor", "temperature", "temp", "heat", "sensor", "therm"],
  designatorPrefix: "TH",
  symbol: {
    bounds: { minX: -200, minY: -90, maxX: 200, maxY: 90 },
    pins: [
      { id: "1", x: -200, y: 0 },
      { id: "2", x: 200, y: 0 },
    ],
    body: {
      iec: [
        line(-200, 0, -100, 0),
        { kind: "rect", x: -100, y: -40, width: 200, height: 80 },
        line(100, 0, 200, 0),
        ...MARK,
      ],
      ansi: [
        line(-200, 0, -100, 0),
        { kind: "polyline", points: ZIGZAG },
        line(100, 0, 200, 0),
        ...MARK,
      ],
    },
    labels: { designator: { x: 0, y: -130 }, value: { x: 0, y: 130 } },
    value: { key: "r25", quantity: "resistance" },
  },
  model: {
    pins: [
      { id: "1", name: "Pin 1", type: "passive" },
      { id: "2", name: "Pin 2", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "temperature",
        label: "Temperature",
        quantity: "temperature",
        default: 25,
        min: -40,
        max: 125,
        live: true,
      },
      {
        kind: "number",
        key: "r25",
        label: "Resistance at 25 °C",
        quantity: "resistance",
        default: 10_000,
        min: 1,
        max: 1e8,
      },
      {
        kind: "number",
        key: "beta",
        label: "Beta (B25/85)",
        quantity: "kelvin",
        default: 3950,
        min: 500,
        max: 10_000,
      },
    ],
    branches: 0,
    stateSize: 0,
    spice({ element, nodes: [a = "0", b = "0"], props }) {
      // At the temperature set now (a fixed resistor in the netlist).
      const r = ntcResistance(
        numberProp(props, "temperature"),
        numberProp(props, "r25"),
        numberProp(props, "beta"),
      );
      return { lines: [`${element("R")} ${a} ${b} ${spiceNumber(r)}`] };
    },
    create({ props, nodes: [a = 0, b = 0] }) {
      const r = ntcResistance(
        numberProp(props, "temperature"),
        numberProp(props, "r25"),
        numberProp(props, "beta"),
      );
      const g = 1 / r;
      return {
        stamp(ctx) {
          ctx.conductance(a, b, g);
        },
        report(solution) {
          const voltage = solution.voltage(a) - solution.voltage(b);
          const current = voltage * g;
          return [
            { key: "resistance", label: "Resistance", quantity: "resistance", value: r },
            { key: "voltage", label: "Voltage", quantity: "voltage", value: voltage },
            { key: "current", label: "Current", quantity: "current", value: current },
            { key: "power", label: "Power", quantity: "power", value: voltage * current },
          ];
        },
      };
    },
  },
});
