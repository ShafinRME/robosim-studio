/**
 * Zener diode (ADR 013): forward like a silicon diode (Is 10 fA, n 1, Rs 1 Ω); in reverse it holds
 * its Zener voltage, reached at the 5 mA test current, plus the Zener impedance × the extra current.
 * Current is positive anode → cathode, so a working Zener shows a negative current.
 */
import { numberProp } from "../../circuit/component";
import { createJunctionDevice, type JunctionModel } from "../../circuit/junction";
import { junctionSpice } from "../../spice/format";
import { DIODE_PINS, diodeBody } from "../draw";
import { definePart } from "../part";

/** Current at which the Zener voltage is specified (A), as on 1N47xx datasheets. */
export const ZENER_TEST_CURRENT = 0.005;

/** The junction of a Zener with voltage `vz` at the test current and impedance `rz` (ADR 013). */
export function zenerModel(vz: number, rz: number): JunctionModel {
  return {
    forward: { is: 1e-14, n: 1, rs: 1 },
    // At the test current the drop is exactly vz: the branch's own voltage is vz − Itest·Rz.
    breakdown: { is: ZENER_TEST_CURRENT, n: 1, rs: rz, voltage: vz - ZENER_TEST_CURRENT * rz },
  };
}

export default definePart({
  type: "diode.zener",
  name: "Zener diode",
  description:
    "Holds a fixed voltage when current flows backwards through it (cathode to anode): a simple voltage regulator.",
  category: "semiconductor",
  keywords: ["zener", "diode", "regulator", "reference", "d", "1n4733"],
  designatorPrefix: "D",
  symbol: {
    bounds: { minX: -200, minY: -70, maxX: 200, maxY: 70 },
    pins: DIODE_PINS,
    body: diodeBody("zener"),
    labels: { designator: { x: 0, y: -110 }, value: { x: 0, y: 110 } },
    value: { key: "zenerVoltage", quantity: "voltage" },
  },
  model: {
    pins: [
      { id: "a", name: "Anode", type: "passive" },
      { id: "k", name: "Cathode", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "zenerVoltage",
        label: "Zener voltage",
        quantity: "voltage",
        default: 5.1,
        min: 1,
        max: 200,
      },
      {
        kind: "number",
        key: "zenerImpedance",
        label: "Zener impedance",
        quantity: "resistance",
        default: 7,
        min: 0,
        exclusiveMin: true,
        max: 100,
      },
      {
        kind: "number",
        key: "powerRating",
        label: "Power rating",
        quantity: "power",
        default: 0.5,
        min: 0,
        exclusiveMin: true,
        max: 100,
      },
    ],
    branches: 0,
    stateSize: 0,
    dcPaths: [[0, 1]],
    spice(ctx) {
      const [a = "0", k = "0"] = ctx.nodes;
      const { props } = ctx;
      return junctionSpice(
        ctx,
        a,
        k,
        zenerModel(numberProp(props, "zenerVoltage"), numberProp(props, "zenerImpedance")),
      );
    },
    create({ props, nodes }) {
      return createJunctionDevice(
        nodes,
        zenerModel(numberProp(props, "zenerVoltage"), numberProp(props, "zenerImpedance")),
      );
    },
  },
});
