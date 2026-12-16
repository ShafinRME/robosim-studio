/**
 * Capacitor (ADR 014): open at DC; in a transient a trapezoidal (or backward-Euler) companion model.
 * Current is positive from pin 1 to pin 2. State: voltage and current at the last accepted time.
 */
import { numberProp, type IntegrationMethod } from "../../circuit/component";
import { line } from "../draw";
import { definePart } from "../part";
import { spiceNumber } from "../../spice/format";

const PLATES = [
  line(-200, 0, -20, 0),
  line(-20, -70, -20, 70),
  line(20, -70, 20, 70),
  line(20, 0, 200, 0),
];

export default definePart({
  type: "capacitor",
  name: "Capacitor",
  description:
    "Stores charge: its voltage cannot jump, so it charges and discharges over time. Blocks steady (DC) current.",
  category: "passive",
  keywords: ["cap", "capacitor", "farad", "uf", "nf", "pf", "c", "storage", "filter"],
  designatorPrefix: "C",
  // Horizontal: pin 1 left, pin 2 right; two plates 40 mil apart.
  symbol: {
    bounds: { minX: -200, minY: -70, maxX: 200, maxY: 70 },
    pins: [
      { id: "1", x: -200, y: 0 },
      { id: "2", x: 200, y: 0 },
    ],
    body: { iec: PLATES, ansi: PLATES },
    labels: { designator: { x: 0, y: -110 }, value: { x: 0, y: 110 } },
    value: { key: "capacitance", quantity: "capacitance" },
  },
  model: {
    pins: [
      { id: "1", name: "Pin 1", type: "passive" },
      { id: "2", name: "Pin 2", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "capacitance",
        label: "Capacitance",
        quantity: "capacitance",
        default: 1e-6,
        min: 0,
        exclusiveMin: true,
        max: 10,
      },
      {
        kind: "number",
        key: "initialVoltage",
        label: "Initial voltage",
        quantity: "voltage",
        default: 0,
        min: -1e4,
        max: 1e4,
      },
      {
        kind: "number",
        key: "maxVoltage",
        label: "Voltage rating",
        quantity: "voltage",
        default: 50,
        min: 0,
        exclusiveMin: true,
        max: 1e5,
      },
    ],
    branches: 0,
    stateSize: 2,
    dcPaths: [],
    spice({ element, nodes: [a = "0", b = "0"], props }) {
      const c = spiceNumber(numberProp(props, "capacitance"));
      return {
        lines: [
          `${element("C")} ${a} ${b} ${c} IC=${spiceNumber(numberProp(props, "initialVoltage"))}`,
        ],
      };
    },
    create({ props, nodes: [a = 0, b = 0], stateOffset }) {
      const c = numberProp(props, "capacitance");
      const v0 = numberProp(props, "initialVoltage");
      const V = stateOffset; // voltage at the last accepted time
      const I = stateOffset + 1; // current at the last accepted time
      /** The step's companion: i(v) = g·v + offset. */
      const companion = (state: Float64Array, dt: number, method: IntegrationMethod) => {
        const vPrev = state[V] as number;
        const iPrev = state[I] as number;
        const g = method === "be" ? c / dt : (2 * c) / dt;
        return { g, offset: method === "be" ? -g * vPrev : -g * vPrev - iPrev };
      };
      return {
        stamp() {
          // Open circuit at DC.
        },
        initialState(state) {
          state[V] = v0;
          state[I] = 0;
        },
        stampTransient(ctx, state, dt, method) {
          const { g, offset } = companion(state, dt, method);
          ctx.conductance(a, b, g);
          ctx.current(a, b, offset);
        },
        accept(solution, state, dt, method) {
          const v = solution.voltage(a) - solution.voltage(b);
          const { g, offset } = companion(state, dt, method);
          state[I] = g * v + offset;
          state[V] = v;
        },
        report(solution, state) {
          const voltage = solution.voltage(a) - solution.voltage(b);
          const current = state ? (state[I] as number) : 0;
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
