/**
 * Function generator (ADR 016): an ideal voltage source whose value follows a waveform in time.
 * V(+) − V(−) = waveform(t); its current is a branch unknown (+ → through the source → −, like the
 * DC voltage source). At DC (the live results without Run) it is the waveform's average.
 *
 * Values at an edge are the ones from just BEFORE the edge (left limit), so the step that lands on an
 * edge still sees the old level and the jump happens in the step after it (the transient restarts
 * there, ADR 016). At t = 0 a square or PWM wave is therefore low and rises right after t = 0.
 */
import type { Primitive } from "../../schematic/symbols";
import { numberProp } from "../../circuit/component";
import { spiceNumber } from "../../spice/format";
import { line, plus } from "../draw";
import { definePart } from "../part";

export const WAVEFORMS = ["sine", "square", "triangle", "pwm"] as const;
export type Waveform = (typeof WAVEFORMS)[number];

export interface WaveSettings {
  readonly waveform: Waveform;
  /** Hz, > 0. */
  readonly frequency: number;
  /** Peak value (V): sine / square / triangle swing offset ± amplitude; PWM offset → offset + amplitude. */
  readonly amplitude: number;
  readonly offset: number;
  /** PWM only: fraction of each period that is high (0…1). */
  readonly dutyCycle: number;
}

/** The waveform as a SPICE transient source: SIN or PULSE (edges 1/1000 of the period). */
export function spiceWave(w: WaveSettings): string {
  const n = spiceNumber;
  const period = 1 / w.frequency;
  const edge = period / 1000;
  switch (w.waveform) {
    case "sine":
      return `SIN(${n(w.offset)} ${n(w.amplitude)} ${n(w.frequency)})`;
    case "square":
      return `PULSE(${n(w.offset - w.amplitude)} ${n(w.offset + w.amplitude)} 0 ${n(edge)} ${n(edge)} ${n(period / 2 - edge)} ${n(period)})`;
    case "triangle":
      return `PULSE(${n(w.offset - w.amplitude)} ${n(w.offset + w.amplitude)} 0 ${n(period / 2)} ${n(period / 2)} 0 ${n(period)})`;
    case "pwm": {
      const high = Math.max(0, w.dutyCycle * period - edge);
      return `PULSE(${n(w.offset)} ${n(w.offset + w.amplitude)} 0 ${n(edge)} ${n(edge)} ${n(high)} ${n(period)})`;
    }
  }
}

/**
 * How far past an edge (in periods) a time still counts as the edge itself: just above the rounding
 * of `time / period` after `periods` of them. The transient's first step after an edge is longer
 * than this (EDGE_WIDTH there), so the jump always falls in that step (ADR 036 §2).
 */
const edgeWidth = (periods: number) => 1e-12 + 4e-15 * Math.abs(periods);

/** Fraction of the period in (0, 1] — the left limit: an exact period boundary counts as its end. */
function phaseOf(time: number, period: number): number {
  const u = time / period - edgeWidth(time / period); // a hair before `time`: the value from before an edge
  const frac = u - Math.floor(u);
  return frac === 0 ? 1 : frac;
}

/** The waveform's value at `time` (left limit at edges). */
export function waveValue(w: WaveSettings, time: number): number {
  const period = 1 / w.frequency;
  const phase = phaseOf(time, period);
  switch (w.waveform) {
    case "sine":
      return w.offset + w.amplitude * Math.sin(2 * Math.PI * (time / period));
    case "square":
      return w.offset + (phase <= 0.5 ? w.amplitude : -w.amplitude);
    case "pwm":
      return w.offset + (phase <= w.dutyCycle ? w.amplitude : 0);
    case "triangle": {
      // Starts at the offset going up: +A at a quarter period, −A at three quarters.
      // Continuous: the exact phase (the left-limit nudge is only for jumps).
      const u = time / period;
      const p = u - Math.floor(u);
      const shape = p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
      return w.offset + w.amplitude * shape;
    }
  }
}

/** The average value (what a DC meter shows; the live DC results). */
export function waveAverage(w: WaveSettings): number {
  return w.waveform === "pwm" ? w.offset + w.dutyCycle * w.amplitude : w.offset;
}

/** Fractions of a period where the waveform jumps (square, PWM) or bends (triangle). */
function edgePhases(w: WaveSettings): number[] {
  switch (w.waveform) {
    case "sine":
      return [];
    case "square":
      return [0, 0.5];
    case "triangle":
      return [0.25, 0.75];
    case "pwm":
      return w.dutyCycle > 0 && w.dutyCycle < 1 ? [0, w.dutyCycle] : [];
  }
}

/** The first edge strictly after `time` (Infinity for a sine or a constant PWM). */
export function nextEdge(w: WaveSettings, time: number): number {
  const phases = edgePhases(w);
  if (phases.length === 0) return Number.POSITIVE_INFINITY;
  const period = 1 / w.frequency;
  // Strictly later than `time`, also after rounding (a step that landed on an edge).
  const after = time + Math.max(period * 2e-12, Math.abs(time) * 1e-12);
  const cycle = Math.floor(after / period);
  let best = Number.POSITIVE_INFINITY;
  for (const k of [cycle, cycle + 1]) {
    for (const phase of phases) {
      const edge = (k + phase) * period;
      if (edge > after && edge < best) best = edge;
    }
  }
  return best;
}

// ─── Symbol: a source circle with the waveform drawn upright inside ─────────────────────────────

const FRAME: Primitive[] = [
  line(0, -200, 0, -100),
  { kind: "circle", cx: 0, cy: 0, r: 100 },
  line(0, 100, 0, 200),
  ...plus(55, -150, 18),
];
const FRAME_ART = { iec: FRAME, ansi: FRAME };

/** A waveform sketch about 120 × 70 mils around the centre. */
function sketch(points: readonly (readonly [number, number])[]): Primitive[] {
  return [{ kind: "polyline", points }];
}
const SINE = sketch(
  Array.from({ length: 17 }, (_, i) => {
    const x = -60 + (120 * i) / 16;
    return [Math.round(x * 10) / 10, Math.round(-35 * Math.sin((Math.PI * 2 * i) / 16) * 10) / 10];
  }),
);
const SQUARE = sketch([
  [-60, 35],
  [-60, -35],
  [0, -35],
  [0, 35],
  [60, 35],
  [60, -35],
]);
const TRIANGLE = sketch([
  [-60, 0],
  [-30, -35],
  [30, 35],
  [60, 0],
]);
const PWM = sketch([
  [-60, 35],
  [-60, -35],
  [-30, -35],
  [-30, 35],
  [0, 35],
  [0, -35],
  [30, -35],
  [30, 35],
  [60, 35],
]);

export default definePart({
  type: "source.function-generator",
  name: "Function generator",
  description:
    "A voltage that changes in time: sine, square, triangle or PWM, with frequency, amplitude and offset.",
  category: "source",
  keywords: [
    "function generator",
    "signal",
    "ac",
    "sine",
    "square",
    "triangle",
    "pwm",
    "wave",
    "clock",
  ],
  designatorPrefix: "XFG",
  // Vertical like the DC voltage source: "+" on top.
  symbol: {
    bounds: { minX: -100, minY: -200, maxX: 100, maxY: 200 },
    pins: [
      { id: "+", x: 0, y: -200 },
      { id: "-", x: 0, y: 200 },
    ],
    body: FRAME_ART,
    upright: SINE,
    labels: { designator: { x: 150, y: -40 }, value: { x: 150, y: 40 } },
    value: { key: "frequency", quantity: "frequency" },
    states: [
      { key: "waveform", value: "square", body: FRAME_ART, upright: SQUARE },
      { key: "waveform", value: "triangle", body: FRAME_ART, upright: TRIANGLE },
      { key: "waveform", value: "pwm", body: FRAME_ART, upright: PWM },
    ],
  },
  model: {
    pins: [
      { id: "+", name: "Positive (+)", type: "power-out" },
      { id: "-", name: "Negative (−)", type: "power-out" },
    ],
    properties: [
      {
        kind: "choice",
        key: "waveform",
        label: "Waveform",
        options: WAVEFORMS,
        default: "sine",
        optionLabels: { sine: "Sine", square: "Square", triangle: "Triangle", pwm: "PWM" },
      },
      {
        kind: "number",
        key: "frequency",
        label: "Frequency",
        quantity: "frequency",
        default: 1000,
        min: 1e-3,
        max: 10e6,
      },
      {
        kind: "number",
        key: "amplitude",
        label: "Amplitude (peak)",
        quantity: "voltage",
        default: 1,
        min: 0,
        max: 1e4,
      },
      {
        kind: "number",
        key: "offset",
        label: "Offset",
        quantity: "voltage",
        default: 0,
        min: -1e4,
        max: 1e4,
      },
      {
        kind: "number",
        key: "dutyCycle",
        label: "Duty cycle (PWM)",
        quantity: "percent",
        default: 0.5,
        min: 0,
        max: 1,
      },
    ],
    branches: 1,
    stateSize: 0,
    dcPaths: [[0, 1]],
    voltagePairs: [[0, 1]],
    spice({ element, nodes: [p = "0", n = "0"], props }) {
      const waveform = (WAVEFORMS as readonly unknown[]).includes(props["waveform"])
        ? (props["waveform"] as Waveform)
        : "sine";
      const wave: WaveSettings = {
        waveform,
        frequency: numberProp(props, "frequency"),
        amplitude: numberProp(props, "amplitude"),
        offset: numberProp(props, "offset"),
        dutyCycle: numberProp(props, "dutyCycle"),
      };
      return {
        lines: [
          `${element("V")} ${p} ${n} DC ${spiceNumber(waveAverage(wave))} ${spiceWave(wave)}`,
        ],
      };
    },
    create({ props, nodes: [p = 0, n = 0], branches: [k = 0] }) {
      const waveform = (WAVEFORMS as readonly unknown[]).includes(props["waveform"])
        ? (props["waveform"] as Waveform)
        : "sine";
      const wave: WaveSettings = {
        waveform,
        frequency: numberProp(props, "frequency"),
        amplitude: numberProp(props, "amplitude"),
        offset: numberProp(props, "offset"),
        dutyCycle: numberProp(props, "dutyCycle"),
      };
      const average = waveAverage(wave);
      return {
        period: 1 / wave.frequency,
        holds: waveform === "square" || waveform === "pwm",
        stamp(ctx) {
          ctx.voltageSource(k, p, n, average);
        },
        stampTransient(ctx, _state, _dt, _method, time) {
          ctx.voltageSource(k, p, n, waveValue(wave, time));
        },
        nextBreakpoint(time) {
          return nextEdge(wave, time);
        },
        report(solution) {
          const voltage = solution.voltage(p) - solution.voltage(n);
          const current = solution.branchCurrent(k);
          return [
            { key: "voltage", label: "Voltage", quantity: "voltage", value: voltage },
            { key: "current", label: "Current", quantity: "current", value: current },
            { key: "power", label: "Power absorbed", quantity: "power", value: voltage * current },
          ];
        },
      };
    },
  },
});
