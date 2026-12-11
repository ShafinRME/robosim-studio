/**
 * DC motor (ADR 019 §1): a small permanent-magnet motor set up from its datasheet. The defaults are
 * a typical 6 V "130-size" hobby motor: 9000 rpm and 70 mA with no load, 1.5 A when stalled.
 * Current flowing in at + turns it forward (positive speed). The shaft load is a live control in
 * percent of the stall torque at the rated voltage (100 % holds it still at that voltage), so the
 * slider suits any motor; the load torque itself is shown with the readouts.
 */
import { numberProp } from "../../circuit/component";
import {
  MOTOR_BRANCHES,
  MOTOR_STATE_SIZE,
  createMotorDevice,
  motorModel,
} from "../../circuit/motor";
import { line, plus } from "../draw";
import type { Primitive } from "../../schematic/symbols";
import { definePart } from "../part";

const RPM = (2 * Math.PI) / 60;

/** IEC 60617 motor: a circle with "M" and the DC mark under it, leads top (+) and bottom. */
const BODY: Primitive[] = [
  line(0, -200, 0, -100),
  { kind: "circle", cx: 0, cy: 0, r: 100 },
  line(0, 100, 0, 200),
  {
    kind: "polyline",
    points: [
      [-42, 30],
      [-42, -42],
      [0, 6],
      [42, -42],
      [42, 30],
    ],
  },
  line(-36, 60, 36, 60),
  ...plus(55, -150, 18),
];

export default definePart({
  type: "motor.dc",
  name: "DC motor",
  description:
    "Turns electrical power into rotation: more voltage, more speed. A load on the shaft slows it and draws more current.",
  category: "output",
  keywords: ["motor", "dc motor", "rotation", "rpm", "speed", "actuator", "130", "m"],
  designatorPrefix: "M",
  symbol: {
    bounds: { minX: -100, minY: -200, maxX: 100, maxY: 200 },
    pins: [
      { id: "+", x: 0, y: -200 },
      { id: "-", x: 0, y: 200 },
    ],
    body: { iec: BODY, ansi: BODY },
    labels: { designator: { x: 150, y: -40 }, value: { x: 150, y: 40 } },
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
        default: 6,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
      {
        kind: "number",
        key: "noLoadSpeed",
        label: "No-load speed",
        quantity: "speed",
        default: 9000 * RPM,
        min: 0,
        exclusiveMin: true,
        max: 100_000 * RPM,
      },
      {
        kind: "number",
        key: "noLoadCurrent",
        label: "No-load current",
        quantity: "current",
        default: 0.07,
        min: 0,
        exclusiveMin: true,
        max: 100,
      },
      {
        kind: "number",
        key: "stallCurrent",
        label: "Stall current",
        quantity: "current",
        default: 1.5,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
      {
        kind: "number",
        key: "inductance",
        label: "Winding inductance",
        quantity: "inductance",
        default: 0.5e-3,
        min: 0,
        exclusiveMin: true,
        max: 10,
      },
      {
        kind: "number",
        key: "mechanicalTimeConstant",
        label: "Mechanical time constant",
        quantity: "time",
        default: 0.02,
        min: 0,
        exclusiveMin: true,
        max: 100,
      },
      {
        kind: "number",
        key: "load",
        label: "Shaft load",
        quantity: "percent",
        default: 0,
        min: 0,
        max: 1,
        live: true,
      },
    ],
    branches: MOTOR_BRANCHES,
    stateSize: MOTOR_STATE_SIZE,
    dcPaths: [[0, 1]],
    create({ props, nodes, branches, stateOffset }) {
      const stallCurrent = numberProp(props, "stallCurrent");
      const model = motorModel({
        ratedVoltage: numberProp(props, "ratedVoltage"),
        noLoadSpeed: numberProp(props, "noLoadSpeed"),
        noLoadCurrent: numberProp(props, "noLoadCurrent"),
        stallCurrent,
        inductance: numberProp(props, "inductance"),
        mechanicalTimeConstant: numberProp(props, "mechanicalTimeConstant"),
      });
      return createMotorDevice(
        model,
        numberProp(props, "load") * model.k * stallCurrent,
        nodes,
        branches,
        stateOffset,
      );
    },
  },
});
