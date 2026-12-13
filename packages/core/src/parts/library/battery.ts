/**
 * Battery (ADR 020 §1): an EMF with an internal resistance (Thevenin). One branch:
 * V(+) − V(−) = EMF + R_int·i, where i (SPICE convention) flows from + through the battery to −, so
 * a battery delivering current has i < 0 and its terminal voltage sags by R_int·|i|.
 * Defaults: a 9 V alkaline block (6LR61), 1.7 Ω, 550 mAh. R_int > 0 (an ideal cell is the DC voltage
 * source), so batteries may be put in parallel: not a voltage-source loop.
 */
import { numberProp, type Readout } from "../../circuit/component";
import type { MnaContext } from "../../circuit/mna";
import { line, minus, plus } from "../draw";
import { definePart } from "../part";
import { spiceNumber } from "../../spice/format";

/** Two cells: long plate +, short plate −. */
const CELLS = [
  line(0, -200, 0, -60),
  line(-80, -60, 80, -60),
  line(-40, -20, 40, -20),
  line(-80, 20, 80, 20),
  line(-40, 60, 40, 60),
  line(0, 60, 0, 200),
  ...plus(70, -120, 18),
  ...minus(70, 120, 18),
];

export default definePart({
  type: "source.battery",
  name: "Battery",
  description:
    "A real battery: its voltage drops as it delivers current (internal resistance). Default a 9 V block.",
  category: "source",
  keywords: ["battery", "cell", "9v", "aa", "lipo", "li-ion", "18650", "internal resistance", "bt"],
  designatorPrefix: "BT",
  symbol: {
    bounds: { minX: -100, minY: -200, maxX: 100, maxY: 200 },
    pins: [
      { id: "+", x: 0, y: -200 },
      { id: "-", x: 0, y: 200 },
    ],
    body: { iec: CELLS, ansi: CELLS },
    labels: { designator: { x: 150, y: -40 }, value: { x: 150, y: 40 } },
    value: { key: "voltage", quantity: "voltage" },
  },
  model: {
    pins: [
      { id: "+", name: "Positive (+)", type: "power-out" },
      { id: "-", name: "Negative (−)", type: "power-out" },
    ],
    properties: [
      {
        kind: "number",
        key: "voltage",
        label: "Voltage (no load)",
        quantity: "voltage",
        default: 9,
        min: 0,
        max: 1000,
      },
      {
        kind: "number",
        key: "internalResistance",
        label: "Internal resistance",
        quantity: "resistance",
        default: 1.7,
        min: 0,
        exclusiveMin: true,
        max: 1e3,
      },
      {
        kind: "number",
        key: "capacity",
        label: "Capacity",
        quantity: "charge",
        default: 550 * 3.6,
        min: 0,
        exclusiveMin: true,
        max: 1e6 * 3.6,
      },
      {
        kind: "number",
        key: "maxCurrent",
        label: "Max current",
        quantity: "current",
        default: 1,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
    ],
    branches: 1,
    stateSize: 0,
    dcPaths: [[0, 1]],
    spice({ element, internal, nodes: [p = "0", n = "0"], props }) {
      // The EMF and its internal resistance in series: V(+) − V(−) = EMF + R·i.
      const mid = internal("r");
      return {
        lines: [
          `${element("V")} ${p} ${mid} DC ${spiceNumber(numberProp(props, "voltage"))}`,
          `${element("R", "_int")} ${mid} ${n} ${spiceNumber(numberProp(props, "internalResistance"))}`,
        ],
      };
    },
    create({ props, nodes: [p = 0, n = 0], branches: [k = 0] }) {
      const emf = numberProp(props, "voltage");
      const r = numberProp(props, "internalResistance");
      const capacity = numberProp(props, "capacity");
      const stamp = (ctx: MnaContext) => {
        ctx.voltageSource(k, p, n, emf);
        ctx.matrix(ctx.branch(k), ctx.branch(k), -r);
      };
      return {
        stamp,
        pinCurrents(solution) {
          // Into + and into −: a battery delivering current has it leaving at +.
          const i = solution.branchCurrent(k);
          return [i, -i];
        },
        report(solution) {
          const i = solution.branchCurrent(k);
          const delivered = -i;
          const terminal = solution.voltage(p) - solution.voltage(n);
          const readouts: Readout[] = [
            { key: "voltage", label: "Terminal voltage", quantity: "voltage", value: terminal },
            { key: "current", label: "Current delivered", quantity: "current", value: delivered },
            {
              key: "power",
              label: "Power delivered",
              quantity: "power",
              value: terminal * delivered,
            },
            { key: "loss", label: "Lost inside (heat)", quantity: "power", value: i * i * r },
          ];
          // Only while it delivers current (at no current it never empties).
          if (delivered > 1e-9) {
            readouts.push({
              key: "runtime",
              label: "Time to empty",
              quantity: "hours",
              value: capacity / delivered,
            });
          }
          return readouts;
        },
      };
    },
  },
});
