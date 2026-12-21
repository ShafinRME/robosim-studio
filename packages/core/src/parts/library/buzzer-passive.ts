/**
 * Passive buzzer (ADR 034 §5): a magnetic buzzer with no oscillator inside. It sounds at the
 * frequency of the voltage that drives it — `tone(pin, 440)` makes 440 Hz — and a steady DC
 * voltage only clicks. Electrically its coil: the rated current at the rated voltage (a
 * resistance, ≈ 167 Ω for 5 V / 30 mA; the coil's inductance and the 1 µs it delays an edge are
 * left out). Polarised like the active one: reversed it blocks (1 MΩ). The transient run measures
 * the frequency and swing of the voltage across it (`heard`): what you hear.
 */
import { numberProp } from "../../circuit/component";
import { definePart } from "../part";
import { BUZZER_BODY, BUZZER_REVERSE_RESISTANCE } from "./buzzer";

/** Loudness (1 = full) of a passive buzzer whose voltage swings `swing` volts (peak to peak). */
export function passiveBuzzerLevel(swing: number, ratedVoltage: number): number {
  return swing > 0 && ratedVoltage > 0 ? Math.min(1, swing / ratedVoltage) : 0;
}

export default definePart({
  type: "buzzer.passive",
  name: "Buzzer (passive)",
  description:
    "Plays the tone you give it: it sounds at the frequency of its voltage (tone() on a pin). A steady DC voltage only clicks.",
  category: "output",
  keywords: ["buzzer", "passive", "speaker", "sound", "tone", "melody", "piezo", "bz"],
  designatorPrefix: "BZ",
  symbol: {
    bounds: { minX: -170, minY: -110, maxX: 110, maxY: 100 },
    pins: [
      { id: "+", x: -100, y: 100 },
      { id: "-", x: 100, y: 100 },
    ],
    body: { iec: BUZZER_BODY, ansi: BUZZER_BODY },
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
        key: "maxVoltage",
        label: "Max voltage",
        quantity: "voltage",
        default: 7,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
    ],
    branches: 0,
    stateSize: 0,
    // What you hear is the oscillation of the voltage across it (ADR 034 §5).
    heard: "voltage",
    dcPaths: [[0, 1]],
    create({ props, nodes: [a = 0, b = 0] }) {
      const gOn = numberProp(props, "ratedCurrent") / numberProp(props, "ratedVoltage");
      const gOff = 1 / BUZZER_REVERSE_RESISTANCE;
      void numberProp(props, "maxVoltage"); // a rating only (checked after the solve)
      const across = (s: { voltage(n: number): number }) => s.voltage(a) - s.voltage(b);
      const currentAt = (v: number) => v * (v >= 0 ? gOn : gOff);
      return {
        stamp() {},
        stampNonlinear(ctx, guess) {
          const v = across(guess);
          const g = v >= 0 ? gOn : gOff;
          ctx.conductance(a, b, g);
          ctx.current(a, b, currentAt(v) - g * v);
        },
        report(solution) {
          const voltage = across(solution);
          const current = currentAt(voltage);
          return [
            { key: "voltage", label: "Voltage", quantity: "voltage", value: voltage },
            { key: "current", label: "Current", quantity: "current", value: current },
            { key: "power", label: "Power", quantity: "power", value: voltage * current },
          ];
        },
      };
    },
  },
});
