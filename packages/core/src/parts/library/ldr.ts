/**
 * Light-dependent resistor (ADR 017 part file): a CdS cell whose resistance falls as light rises,
 * R = R₁₀ · (E / 10 lx)^−γ, never above the dark resistance (and E = 0 gives the dark resistance).
 * Defaults are a typical 5 mm cell: 10 kΩ at 10 lx, γ = 0.7, 1 MΩ dark. *Light* is live: the
 * on-canvas slider changes it while the circuit runs. It responds at once (a real cell lags).
 */
import { numberProp } from "../../circuit/component";
import { ZIGZAG, line } from "../draw";
import { definePart } from "../part";
import type { Primitive } from "../../schematic/symbols";
import { spiceNumber } from "../../spice/format";

/** Light (lx) at which the cell has its rated resistance R₁₀. */
export const LDR_REFERENCE_LUX = 10;

/** Resistance (Ω) of the cell at `lux`, from its rated R₁₀, γ and dark resistance. */
export function ldrResistance(lux: number, r10: number, gamma: number, dark: number): number {
  if (!(lux > 0)) return dark;
  return Math.min(dark, r10 * (lux / LDR_REFERENCE_LUX) ** -gamma);
}

/** An arrow of light from (x1, y1) onto the body at (x2, y2), with its head at the body. */
function ray(x1: number, y1: number, x2: number, y2: number): Primitive[] {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = (turn: number): [number, number] => [
    Math.round(x2 - 30 * Math.cos(angle + turn)),
    Math.round(y2 - 30 * Math.sin(angle + turn)),
  ];
  return [line(x1, y1, x2, y2), { kind: "polygon", points: [[x2, y2], head(0.45), head(-0.45)] }];
}

const RAYS = [...ray(-130, -190, -60, -70), ...ray(-40, -190, 30, -70)];

export default definePart({
  type: "sensor.ldr",
  name: "LDR (light sensor)",
  description:
    "A light-dependent resistor: bright light lowers its resistance, darkness raises it.",
  category: "input",
  keywords: ["ldr", "photoresistor", "light", "lux", "cds", "photocell", "sensor"],
  designatorPrefix: "LDR",
  // A resistor with two arrows of light falling on it.
  symbol: {
    bounds: { minX: -200, minY: -200, maxX: 200, maxY: 40 },
    pins: [
      { id: "1", x: -200, y: 0 },
      { id: "2", x: 200, y: 0 },
    ],
    body: {
      iec: [
        line(-200, 0, -100, 0),
        { kind: "rect", x: -100, y: -40, width: 200, height: 80 },
        line(100, 0, 200, 0),
        ...RAYS,
      ],
      ansi: [
        line(-200, 0, -100, 0),
        { kind: "polyline", points: ZIGZAG },
        line(100, 0, 200, 0),
        ...RAYS,
      ],
    },
    labels: { designator: { x: 110, y: -150 }, value: { x: 0, y: 90 } },
  },
  model: {
    pins: [
      { id: "1", name: "Pin 1", type: "passive" },
      { id: "2", name: "Pin 2", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "light",
        label: "Light",
        quantity: "illuminance",
        default: 100,
        min: 0,
        max: 100_000,
        live: true,
      },
      {
        kind: "number",
        key: "r10",
        label: "Resistance at 10 lx",
        quantity: "resistance",
        default: 10_000,
        min: 1,
        max: 1e8,
      },
      {
        kind: "number",
        key: "gamma",
        label: "Gamma (slope)",
        quantity: "ratio",
        default: 0.7,
        min: 0.1,
        max: 2,
      },
      {
        kind: "number",
        key: "darkResistance",
        label: "Dark resistance",
        quantity: "resistance",
        default: 1e6,
        min: 1,
        max: 1e10,
      },
    ],
    branches: 0,
    stateSize: 0,
    spice({ element, nodes: [a = "0", b = "0"], props }) {
      // At the light level set now (a fixed resistor in the netlist).
      const r = ldrResistance(
        numberProp(props, "light"),
        numberProp(props, "r10"),
        numberProp(props, "gamma"),
        numberProp(props, "darkResistance"),
      );
      return { lines: [`${element("R")} ${a} ${b} ${spiceNumber(r)}`] };
    },
    create({ props, nodes: [a = 0, b = 0] }) {
      const r = ldrResistance(
        numberProp(props, "light"),
        numberProp(props, "r10"),
        numberProp(props, "gamma"),
        numberProp(props, "darkResistance"),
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
