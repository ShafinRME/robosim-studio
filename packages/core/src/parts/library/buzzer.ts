/**
 * Active buzzer (ADR 019 §3): the common 5 V module with its own oscillator inside, so a steady DC
 * voltage makes it sound. Electrically its rated current at its rated voltage (a resistance; the
 * oscillator's 2 kHz ripple is averaged out). It is polarised: reversed it blocks (1 MΩ) and stays
 * silent. It sounds from its minimum operating voltage, louder with more voltage (100 % at rated).
 * The tone is a display setting: it only changes what you hear.
 */
import { numberProp } from "../../circuit/component";
import type { Primitive } from "../../schematic/symbols";
import { line, plus } from "../draw";
import { definePart } from "../part";

/** Reverse leakage (Ω). */
export const BUZZER_REVERSE_RESISTANCE = 1e6;

/** The dome: a half circle on its base, leads down to the pins. */
const DOME: Primitive = {
  kind: "polyline",
  points: Array.from({ length: 13 }, (_, i) => {
    const angle = Math.PI + (i / 12) * Math.PI;
    return [Math.round(100 * Math.cos(angle)), Math.round(100 * Math.sin(angle))] as const;
  }),
};
export const BUZZER_BODY: Primitive[] = [
  DOME,
  line(-100, 0, 100, 0),
  line(-60, 0, -60, 60),
  line(-60, 60, -100, 60),
  line(-100, 60, -100, 100),
  line(60, 0, 60, 60),
  line(60, 60, 100, 60),
  line(100, 60, 100, 100),
  ...plus(-150, 40, 18),
];

/** Loudness (1 = rated) of a buzzer at voltage `v`. */
export function buzzerLevel(v: number, minVoltage: number, ratedVoltage: number): number {
  return v >= minVoltage ? v / ratedVoltage : 0;
}

export default definePart({
  type: "buzzer.active",
  name: "Buzzer (active)",
  description:
    "Beeps when it gets enough DC voltage: it has its own oscillator inside. Mind the + pin.",
  category: "output",
  keywords: ["buzzer", "beeper", "sound", "alarm", "piezo", "speaker", "tone", "bz"],
  designatorPrefix: "BZ",
  symbol: {
    bounds: { minX: -170, minY: -110, maxX: 110, maxY: 100 },
    pins: [
      { id: "+", x: -100, y: 100 },
      { id: "-", x: 100, y: 100 },
    ],
    body: { iec: BUZZER_BODY, ansi: BUZZER_BODY },
    // Right of the sound waves the canvas draws beside a sounding buzzer.
    labels: { designator: { x: 280, y: -70 }, value: { x: 280, y: 10 } },
    value: { key: "ratedVoltage", quantity: "voltage" },
  },
  model: {
    pins: [
      { id: "+", name: "Positive (+)", type: "passive" },
      { id: "-", name: "Negative (−)", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "ratedVoltage",
        label: "Rated voltage",
        quantity: "voltage",
        default: 5,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
      {
        kind: "number",
        key: "ratedCurrent",
        label: "Rated current",
        quantity: "current",
        default: 0.03,
        min: 0,
        exclusiveMin: true,
        max: 10,
      },
      {
        kind: "number",
        key: "minVoltage",
        label: "Sounds from",
        quantity: "voltage",
        default: 3,
        min: 0,
        max: 1000,
      },
      {
        kind: "number",
        key: "maxVoltage",
        label: "Max voltage",
        quantity: "voltage",
        default: 7,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
      {
        kind: "number",
        key: "frequency",
        label: "Tone",
        quantity: "frequency",
        default: 2300,
        min: 100,
        max: 10_000,
        display: true,
      },
    ],
    branches: 0,
    stateSize: 0,
    // The ear hears a PWM-driven buzzer at its mean loudness (ADR 034 §4).
    averaged: { sound: 0.03 },
    dcPaths: [[0, 1]],
    create({ props, nodes: [a = 0, b = 0] }) {
      const rated = numberProp(props, "ratedVoltage");
      const minimum = numberProp(props, "minVoltage");
      const gOn = numberProp(props, "ratedCurrent") / rated;
      const gOff = 1 / BUZZER_REVERSE_RESISTANCE;
      void numberProp(props, "maxVoltage"); // a rating only (checked after the solve)
      const across = (s: { voltage(n: number): number }) => s.voltage(a) - s.voltage(b);
      const currentAt = (v: number) => v * (v >= 0 ? gOn : gOff);
      return {
        stamp() {},
        stampNonlinear(ctx, guess) {
          // Piecewise linear: on forward, blocking reversed. Companion at the guess.
          const v = across(guess);
          const g = v >= 0 ? gOn : gOff;
          ctx.conductance(a, b, g);
          ctx.current(a, b, currentAt(v) - g * v);
        },
        report(solution) {
          const voltage = across(solution);
          const current = currentAt(voltage);
          return [
            {
              key: "sound",
              label: "Loudness",
              quantity: "percent",
              value: buzzerLevel(voltage, minimum, rated),
            },
            { key: "voltage", label: "Voltage", quantity: "voltage", value: voltage },
            { key: "current", label: "Current", quantity: "current", value: current },
            { key: "power", label: "Power", quantity: "power", value: voltage * current },
          ];
        },
      };
    },
  },
});
