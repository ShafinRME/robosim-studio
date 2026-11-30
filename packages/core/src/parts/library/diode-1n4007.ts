/**
 * Rectifier diode 1N4007 (ADR 013). Model values from the manufacturer's published SPICE model:
 * Is 7.03 nA, n 1.808, Rs 34 mΩ, breakdown 1 000 V at 5 µA. Current is positive anode → cathode.
 */
import { numberProp } from "../../circuit/component";
import { createJunctionDevice } from "../../circuit/junction";
import { DIODE_PINS, diodeBody } from "../draw";
import { definePart } from "../part";

export default definePart({
  type: "diode.1n4007",
  name: "Rectifier diode (1N4007)",
  description:
    "Lets current flow one way only, from anode to cathode (the bar), with about 0.8 V across it. For power supplies, up to 1 A.",
  category: "semiconductor",
  keywords: ["diode", "1n4007", "1n4001", "rectifier", "power", "d", "one way"],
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
        default: 1,
        min: 0,
        exclusiveMin: true,
        max: 100,
      },
    ],
    branches: 0,
    stateSize: 0,
    dcPaths: [[0, 1]],
    create({ props, nodes }) {
      void numberProp(props, "maxCurrent"); // a rating only (checked after the solve)
      return createJunctionDevice(nodes, {
        forward: { is: 7.02767e-9, n: 1.80803, rs: 0.0341512 },
        breakdown: { is: 5e-6, n: 1, rs: 0.0341512, voltage: 1_000 },
      });
    },
  },
});
