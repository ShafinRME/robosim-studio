/**
 * Signal diode 1N4148 (ADR 013). Model values from the manufacturer's published SPICE model:
 * Is 2.52 nA, n 1.752, Rs 0.568 Ω, breakdown 100 V at 100 µA. Current is positive anode → cathode.
 */
import { numberProp } from "../../circuit/component";
import { createJunctionDevice, type JunctionModel } from "../../circuit/junction";
import { DIODE_PINS, diodeBody } from "../draw";
import { definePart } from "../part";
import { junctionSpice } from "../../spice/format";

/** The junction model, shared by the simulation and the SPICE card (ADR 024). */
export const D1N4148_MODEL: JunctionModel = {
  forward: { is: 2.52e-9, n: 1.752, rs: 0.568 },
  breakdown: { is: 100e-6, n: 1, rs: 0.568, voltage: 100 },
};

export default definePart({
  type: "diode.1n4148",
  name: "Signal diode (1N4148)",
  description:
    "Lets current flow one way only, from anode to cathode (the bar), with about 0.7 V across it.",
  category: "semiconductor",
  keywords: ["diode", "1n4148", "signal", "rectifier", "d", "one way"],
  designatorPrefix: "D",
  symbol: {
    bounds: { minX: -200, minY: -60, maxX: 200, maxY: 60 },
    pins: DIODE_PINS,
    body: diodeBody(),
    labels: { designator: { x: 0, y: -100 }, value: { x: 0, y: 100 } },
  },
  model: {
    pins: [
      { id: "a", name: "Anode", type: "passive" },
      { id: "k", name: "Cathode", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "maxCurrent",
        label: "Max current",
        quantity: "current",
        default: 0.3,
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
      return junctionSpice(ctx, a, k, D1N4148_MODEL);
    },
    create({ props, nodes }) {
      void numberProp(props, "maxCurrent"); // a rating only (checked after the solve)
      return createJunctionDevice(nodes, D1N4148_MODEL);
    },
  },
});
