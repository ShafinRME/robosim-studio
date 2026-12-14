/**
 * Inductor (ADR 014) with the series resistance of its winding: at DC a small resistor; in a
 * transient V(1) − V(2) = Rs·i + L·di/dt, discretised by the trapezoidal rule (backward Euler on the
 * first step). Its current is a branch unknown, positive from pin 1 to pin 2. State: the current and
 * the voltage across the ideal L part at the last accepted time, then the winding snubber's two
 * slots (ADR 019 §2: its turns' capacitance and losses, so cutting its current gives a finite spike).
 */
import { numberProp } from "../../circuit/component";
import { SNUBBER_RESISTANCE, createWindingSnubber } from "../../circuit/snubber";
import { coilHumps, line } from "../draw";
import { definePart } from "../part";
import { spiceNumber } from "../../spice/format";

const COIL = [line(-200, 0, -120, 0), coilHumps(), line(120, 0, 200, 0)];

export default definePart({
  type: "inductor",
  name: "Inductor",
  description:
    "A coil: its current cannot jump, so it builds up and dies away over time. At DC it is almost a wire.",
  category: "passive",
  keywords: ["inductor", "coil", "choke", "henry", "mh", "uh", "l"],
  designatorPrefix: "L",
  symbol: {
    bounds: { minX: -200, minY: -40, maxX: 200, maxY: 20 },
    pins: [
      { id: "1", x: -200, y: 0 },
      { id: "2", x: 200, y: 0 },
    ],
    body: { iec: COIL, ansi: COIL },
    labels: { designator: { x: 0, y: -80 }, value: { x: 0, y: 70 } },
    value: { key: "inductance", quantity: "inductance" },
  },
  model: {
    pins: [
      { id: "1", name: "Pin 1", type: "passive" },
      { id: "2", name: "Pin 2", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "inductance",
        label: "Inductance",
        quantity: "inductance",
        default: 1e-3,
        min: 0,
        exclusiveMin: true,
        max: 100,
      },
      {
        kind: "number",
        key: "seriesResistance",
        label: "Series resistance",
        quantity: "resistance",
        default: 0.1,
        min: 1e-6,
        max: 1e6,
      },
      {
        kind: "number",
        key: "initialCurrent",
        label: "Initial current",
        quantity: "current",
        default: 0,
        min: -1e3,
        max: 1e3,
      },
      {
        kind: "number",
        key: "maxCurrent",
        label: "Max current",
        quantity: "current",
        default: 1,
        min: 0,
        exclusiveMin: true,
        max: 1e4,
      },
    ],
    branches: 2,
    stateSize: 4,
    dcPaths: [[0, 1]],
    spice({ element, internal, nodes: [a = "0", b = "0"], props }) {
      // The ideal inductance in series with its winding resistance, and the winding snubber
      // (ADR 019 §2) across both: R = 10 kΩ in series with C = L/R².
      const mid = internal("w");
      const snub = internal("s");
      const inductance = numberProp(props, "inductance");
      const l = spiceNumber(inductance);
      return {
        lines: [
          `${element("L")} ${a} ${mid} ${l} IC=${spiceNumber(numberProp(props, "initialCurrent"))}`,
          `${element("R", "_w")} ${mid} ${b} ${spiceNumber(numberProp(props, "seriesResistance"))}`,
          `${element("R", "_s")} ${a} ${snub} ${spiceNumber(SNUBBER_RESISTANCE)}`,
          `${element("C", "_s")} ${snub} ${b} ${spiceNumber(inductance / SNUBBER_RESISTANCE ** 2)}`,
        ],
      };
    },
    create({ props, nodes: [a = 0, b = 0], branches: [k = 0, ks = 0], stateOffset }) {
      const l = numberProp(props, "inductance");
      const rs = numberProp(props, "seriesResistance");
      const i0 = numberProp(props, "initialCurrent");
      const I = stateOffset; // current at the last accepted time
      const VL = stateOffset + 1; // voltage across the ideal inductance then
      const snubber = createWindingSnubber(a, b, ks, stateOffset + 2, l);
      return {
        stamp(ctx) {
          snubber.stamp(ctx);
          // DC: V(a) − V(b) − Rs·i = 0.
          ctx.voltageSource(k, a, b, 0);
          ctx.matrix(ctx.branch(k), ctx.branch(k), -rs);
        },
        initialState(state) {
          state[I] = i0;
          state[VL] = 0;
          snubber.initialState(state);
        },
        stampTransient(ctx, state, dt, method) {
          snubber.stampTransient(ctx, state, dt, method);
          const iPrev = state[I] as number;
          const vPrev = state[VL] as number;
          // BE:   V − (Rs + L/h)·i  = −(L/h)·i(n)
          // Trap: V − (Rs + 2L/h)·i = −(2L/h)·i(n) − vL(n)
          const z = method === "be" ? l / dt : (2 * l) / dt;
          ctx.voltageSource(k, a, b, method === "be" ? -z * iPrev : -z * iPrev - vPrev);
          ctx.matrix(ctx.branch(k), ctx.branch(k), -(rs + z));
        },
        accept(solution, state, dt, method) {
          snubber.accept(solution, state, dt, method);
          const current = solution.branchCurrent(k);
          state[I] = current;
          state[VL] = solution.voltage(a) - solution.voltage(b) - rs * current;
        },
        pinCurrents(solution) {
          // Into pin 1, out of pin 2: the winding and its snubber together.
          const total = solution.branchCurrent(k) + snubber.current(solution);
          return [total, -total];
        },
        report(solution) {
          const voltage = solution.voltage(a) - solution.voltage(b);
          const current = solution.branchCurrent(k);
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
