/**
 * What display modules are in the circuit (ADR 037 §3, ADR 038 §3): their supply current (`load`, set
 * by the running simulation) and the pull-up resistors on them. What they show comes from the model of
 * their controller (`mcu/devices`).
 */
import { numberProp, type PropertyDefinition } from "../circuit/component";
import type { Solution } from "../circuit/mna";
import type { PartModel } from "./part";

/** Below about this (V) the module's regulator no longer feeds the display. */
const KNEE_VOLTS = 0.5;
/** A signal input: a leak far below any real one, so a pin without a wire does not float. */
const LEAK_OHMS = 1e9;

export type ModulePin = {
  readonly id: string;
  readonly y: number;
  readonly text: string;
  readonly name: string;
  /** A resistor to VCC on the module (Ω). */
  readonly pullUp?: number;
};

/** `pins`: GND first, then VCC, then the signals; `idle`: the supply current (A) at rest. */
export function displayModel(
  pins: readonly [ModulePin, ModulePin, ...ModulePin[]],
  properties: readonly PropertyDefinition[],
  idle: number,
): PartModel {
  return {
    pins: pins.map((p, i) => ({
      id: p.id,
      name: p.name,
      type: i < 2 ? ("power-in" as const) : ("bidirectional" as const),
    })),
    properties: [
      ...properties,
      {
        kind: "number",
        key: "maxVoltage",
        label: "Max voltage",
        quantity: "voltage",
        default: 5.5,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
      // What the display draws now: set by the running simulation (ADR 037 §3).
      {
        kind: "number",
        key: "load",
        label: "Supply current",
        quantity: "current",
        default: idle,
        min: 0,
        max: 1,
        live: true,
        driven: true,
      },
    ],
    branches: 0,
    stateSize: 0,
    create({ props, nodes }) {
      const [gnd = 0, vcc = 0] = nodes;
      const load = numberProp(props, "load");
      void numberProp(props, "maxVoltage"); // a rating only (checked after the solve)
      const pullUps = pins.map((p, i) => ({
        node: nodes[i] ?? 0,
        g: p.pullUp === undefined ? 0 : 1 / p.pullUp,
      }));
      const supply = (s: Solution) => s.voltage(vcc) - s.voltage(gnd);
      const loadAt = (v: number) => load * Math.tanh(v / KNEE_VOLTS);
      const pulled = (s: Solution) =>
        pullUps.map(({ node, g }) => (g === 0 ? 0 : g * (s.voltage(vcc) - s.voltage(node))));
      const total = (currents: readonly number[]) => currents.reduce((a, b) => a + b, 0);
      return {
        stamp(ctx) {
          for (const { node, g } of pullUps) if (g > 0) ctx.conductance(vcc, node, g);
          for (const node of nodes.slice(2)) ctx.conductance(node, gnd, 1 / LEAK_OHMS);
        },
        stampNonlinear(ctx, guess) {
          const v = supply(guess);
          const slope = (load / KNEE_VOLTS) * (1 - Math.tanh(v / KNEE_VOLTS) ** 2);
          ctx.conductance(vcc, gnd, slope);
          ctx.current(vcc, gnd, loadAt(v) - slope * v);
        },
        report(solution) {
          const voltage = supply(solution);
          const current = loadAt(voltage) + total(pulled(solution));
          return [
            { key: "voltage", label: "Supply voltage", quantity: "voltage", value: voltage },
            { key: "current", label: "Supply current", quantity: "current", value: current },
            { key: "power", label: "Power", quantity: "power", value: voltage * loadAt(voltage) },
          ];
        },
        pinCurrents(solution) {
          const own = loadAt(supply(solution));
          const up = pulled(solution);
          return [-own, own + total(up), ...up.slice(2).map((i) => -i)];
        },
      };
    },
  };
}
