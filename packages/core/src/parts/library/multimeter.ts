/**
 * Multimeter (ADR 015): two probes, red (+) and black (COM), wired onto the circuit like a real
 * handheld meter. One model for every mode: a branch with V(+) − V(COM) = E + R·i, where i is the
 * current entering the red probe.
 *   V: E = 0, R = input resistance (1 GΩ)     → reads V(+) − V(COM)
 *   A: E = 0, R = shunt resistance (1 mΩ)     → reads i
 *   Ω: E = 1 V test source behind R = 1 kΩ    → reads V / (current it drives out of the red probe)
 * COM is the meter's reference: with no ground in its part of the circuit, COM is 0 V.
 */
import type { Primitive } from "../../schematic/symbols";
import { numberProp } from "../../circuit/component";
import { line, plus } from "../draw";
import { definePart } from "../part";

export const METER_MODES = ["voltage", "current", "resistance"] as const;
export type MeterMode = (typeof METER_MODES)[number];

/** Open-circuit voltage and internal resistance of the ohmmeter's test source. */
export const OHMMETER_TEST_VOLTAGE = 1;
export const OHMMETER_SOURCE_RESISTANCE = 1e3;

/** Above these the display shows "OL" (overload), as a real meter does. */
export const METER_LIMITS: Readonly<Record<MeterMode, number>> = {
  voltage: 1000,
  current: 10,
  resistance: 100e6,
};

/** Shown when the ohmmeter drives (almost) no current: an open circuit. */
const OPEN_CIRCUIT = 1e18;

const UNIT: Readonly<Record<MeterMode, string>> = { voltage: "V", current: "A", resistance: "Ω" };

/** Smallest range of each mode (the display never goes below it): mV, µA, Ω. */
const LOWEST_PREFIX: Readonly<Record<MeterMode, number>> = {
  voltage: -3,
  current: -6,
  resistance: 0,
};

const PREFIX_SYMBOL: Readonly<Record<number, string>> = {
  [-6]: "µ",
  [-3]: "m",
  0: "",
  3: "k",
  6: "M",
};

/** What the meter's LCD shows: 4 significant digits, autoranging, "OL" over its range. */
export interface MeterDisplay {
  /** "5.000", "-12.34", "OL". */
  readonly digits: string;
  /** Unit of the range: "V", "mA", "kΩ" ("MΩ" with "OL" on Ω). */
  readonly unit: string;
  readonly overload: boolean;
}

/** The LCD text for a reading in SI units (ADR 015). */
export function meterDisplay(mode: MeterMode, value: number): MeterDisplay {
  const base = UNIT[mode];
  const over =
    !Number.isFinite(value) ||
    Math.abs(value) > METER_LIMITS[mode] ||
    (mode === "resistance" && value < 0);
  if (over) {
    const top = mode === "resistance" ? "M" : "";
    return { digits: "OL", unit: `${top}${base}`, overload: true };
  }
  const magnitude = Math.abs(value);
  let exponent = magnitude > 0 ? Math.floor(Math.log10(magnitude) / 3) * 3 : LOWEST_PREFIX[mode];
  exponent = Math.min(6, Math.max(LOWEST_PREFIX[mode], exponent));
  let scaled = value / 10 ** exponent;
  let decimals = Math.max(
    0,
    3 - Math.max(0, Math.floor(Math.log10(Math.max(Math.abs(scaled), 1)))),
  );
  // Rounding 999.95 m up to 1000 m: move to the next range.
  if (Number(Math.abs(scaled).toFixed(decimals)) >= 1000 && exponent < 6) {
    exponent += 3;
    scaled = value / 10 ** exponent;
    decimals = 3;
  }
  let digits = scaled.toFixed(decimals);
  if (/^-0\.?0*$/.test(digits)) digits = digits.slice(1); // no "−0.000"
  return {
    digits: digits.replace("-", "−"),
    unit: `${PREFIX_SYMBOL[exponent] ?? ""}${base}`,
    overload: false,
  };
}

/** The reading as one string, "5.000 V" or "OL". */
export function formatMeter(mode: MeterMode, value: number): string {
  const display = meterDisplay(mode, value);
  return display.overload ? "OL" : `${display.digits} ${display.unit}`;
}

// ─── Symbol: the standard meter circle with the mode letter (IEC 60617 / ANSI) ─────────────────

const LEADS = [line(-200, 0, -100, 0), line(100, 0, 200, 0)];
const FRAME: Primitive[] = [
  ...LEADS,
  { kind: "circle", cx: 0, cy: 0, r: 100 },
  ...plus(-150, -45, 18),
];

const LETTER_V: Primitive[] = [
  {
    kind: "polyline",
    points: [
      [-38, -48],
      [0, 48],
      [38, -48],
    ],
  },
];
const LETTER_A: Primitive[] = [
  {
    kind: "polyline",
    points: [
      [-40, 48],
      [0, -48],
      [40, 48],
    ],
  },
  line(-24, 10, 24, 10),
];

/** Ω: an arc open at the bottom with two feet. */
function omega(): Primitive[] {
  const points: [number, number][] = [];
  for (let k = 0; k <= 12; k++) {
    const angle = ((240 - k * 25) * Math.PI) / 180; // 240° over the top to −60°
    points.push([
      Math.round(40 * Math.cos(angle) * 10) / 10,
      Math.round((-8 - 40 * Math.sin(angle)) * 10) / 10,
    ]);
  }
  const [startX, startY] = points[0] as [number, number];
  const [endX, endY] = points[points.length - 1] as [number, number];
  return [
    line(startX - 24, startY, startX, startY),
    { kind: "polyline", points },
    line(endX, endY, endX + 24, endY),
  ];
}

/** The circle and leads turn with the part; the mode letter stays upright. */
const FRAME_ART = { iec: FRAME, ansi: FRAME };

export default definePart({
  type: "instrument.multimeter",
  name: "Multimeter",
  description:
    "Measures voltage (across a part), current (in series) or resistance (power off). Red probe +, black COM.",
  category: "instrument",
  keywords: ["multimeter", "meter", "dmm", "voltmeter", "ammeter", "ohmmeter", "probe", "measure"],
  designatorPrefix: "XMM",
  // Horizontal: red probe (+) left, black probe (COM) right.
  symbol: {
    bounds: { minX: -200, minY: -100, maxX: 200, maxY: 100 },
    pins: [
      { id: "+", x: -200, y: 0 },
      { id: "com", x: 200, y: 0 },
    ],
    body: FRAME_ART,
    upright: LETTER_V,
    labels: { designator: { x: 0, y: -140 }, value: { x: 0, y: 150 } },
    states: [
      { key: "mode", value: "current", body: FRAME_ART, upright: LETTER_A },
      { key: "mode", value: "resistance", body: FRAME_ART, upright: omega() },
    ],
  },
  model: {
    pins: [
      { id: "+", name: "Red probe (+)", type: "input" },
      { id: "com", name: "Black probe (COM)", type: "input" },
    ],
    properties: [
      {
        kind: "choice",
        key: "mode",
        label: "Mode",
        options: METER_MODES,
        default: "voltage",
        optionLabels: {
          voltage: "Voltage (V)",
          current: "Current (A)",
          resistance: "Resistance (Ω)",
        },
      },
      {
        kind: "number",
        key: "inputResistance",
        label: "Input resistance (V)",
        quantity: "resistance",
        default: 1e9,
        min: 1e3,
        max: 1e12,
      },
      {
        kind: "number",
        key: "shuntResistance",
        label: "Shunt resistance (A)",
        quantity: "resistance",
        default: 1e-3,
        min: 1e-6,
        max: 1e3,
      },
    ],
    branches: 1,
    stateSize: 0,
    referencePin: 1,
    // A digital multimeter integrates over its measuring time: a PWM voltage reads as its mean.
    averaged: { voltage: 0.1, current: 0.1 },
    create({ props, nodes: [p = 0, c = 0], branches: [k = 0] }) {
      const mode = (METER_MODES as readonly unknown[]).includes(props["mode"])
        ? (props["mode"] as MeterMode)
        : "voltage";
      const source = mode === "resistance" ? OHMMETER_TEST_VOLTAGE : 0;
      const resistance =
        mode === "voltage"
          ? numberProp(props, "inputResistance")
          : mode === "current"
            ? numberProp(props, "shuntResistance")
            : OHMMETER_SOURCE_RESISTANCE;
      return {
        stamp(ctx) {
          // V(+) − V(COM) − R·i = E
          ctx.voltageSource(k, p, c, source);
          ctx.matrix(ctx.branch(k), ctx.branch(k), -resistance);
        },
        pinCurrents(solution) {
          const current = solution.branchCurrent(k);
          return [current, -current];
        },
        report(solution) {
          const voltage = solution.voltage(p) - solution.voltage(c);
          const current = solution.branchCurrent(k);
          if (mode === "voltage") {
            return [{ key: "voltage", label: "Voltage", quantity: "voltage", value: voltage }];
          }
          if (mode === "current") {
            return [{ key: "current", label: "Current", quantity: "current", value: current }];
          }
          // The test source drives −i out of the red probe; almost none = an open circuit.
          const driven = -current;
          const value = Math.abs(driven) > 1e-15 ? voltage / driven : OPEN_CIRCUIT;
          return [
            {
              key: "resistance",
              label: "Resistance",
              quantity: "resistance",
              value: Math.max(-OPEN_CIRCUIT, Math.min(OPEN_CIRCUIT, value)),
            },
          ];
        },
      };
    },
  },
});

/** The meter's reading from its part readouts (the first one), or null when it has none. */
export function meterReading(
  mode: MeterMode,
  readouts: readonly { readonly key: string; readonly value: number }[],
): number | null {
  const readout = readouts.find((r) => r.key === mode);
  return readout ? readout.value : null;
}

/** Plain-word name of a mode, for tooltips. */
export const METER_MODE_NAMES: Readonly<Record<MeterMode, string>> = {
  voltage: "Voltage (V)",
  current: "Current (A)",
  resistance: "Resistance (Ω)",
};
