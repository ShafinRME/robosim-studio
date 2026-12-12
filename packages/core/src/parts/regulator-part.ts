/**
 * Linear regulator parts (ADR 020 §2): the 7805 and the AMS1117-3.3 share this box. IN on the
 * left, OUT on the right, GND at the bottom; the pin names and the part number are printed inside.
 */
import { createRegulatorDevice, type RegulatorModel } from "../circuit/regulator";
import { line } from "./draw";
import { definePart, type PartDefinition } from "./part";

const BODY = [
  { kind: "rect" as const, x: -200, y: -100, width: 400, height: 200 },
  line(-300, 0, -200, 0),
  line(200, 0, 300, 0),
  line(0, 100, 0, 200),
];

export interface RegulatorSpec {
  readonly type: string;
  readonly name: string;
  /** Part number printed in the box: "7805". */
  readonly label: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly model: RegulatorModel;
  /** Absolute maximum input voltage (V), rated output current (A), power without heat sink (W). */
  readonly maxInput: number;
  readonly ratedCurrent: number;
  readonly power: number;
  /** Datasheet dropout voltage (V), quoted in the dropout warning. */
  readonly dropout: number;
}

export function regulatorPart(spec: RegulatorSpec): PartDefinition {
  return definePart({
    type: spec.type,
    name: spec.name,
    description: spec.description,
    category: "power",
    keywords: ["regulator", "ldo", "linear", "voltage regulator", "u", ...spec.keywords],
    designatorPrefix: "U",
    symbol: {
      bounds: { minX: -300, minY: -100, maxX: 300, maxY: 200 },
      pins: [
        { id: "in", x: -300, y: 0 },
        { id: "gnd", x: 0, y: 200 },
        { id: "out", x: 300, y: 0 },
      ],
      body: { iec: BODY, ansi: BODY },
      labels: { designator: { x: 0, y: -160 }, value: { x: 0, y: 260 } },
      pinText: [
        { text: spec.label, x: 0, y: -40 },
        { text: "IN", x: -140, y: 20 },
        { text: "OUT", x: 130, y: 20 },
        { text: "GND", x: 0, y: 70 },
      ],
    },
    model: {
      pins: [
        { id: "in", name: "Input (IN)", type: "power-in" },
        { id: "gnd", name: "Ground (GND)", type: "power-in" },
        { id: "out", name: "Output (OUT)", type: "power-out" },
      ],
      properties: [
        {
          kind: "number",
          key: "powerRating",
          label: "Max power (no heat sink)",
          quantity: "power",
          default: spec.power,
          min: 0,
          exclusiveMin: true,
          max: 1000,
        },
        {
          kind: "number",
          key: "maxCurrent",
          label: "Rated output current",
          quantity: "current",
          default: spec.ratedCurrent,
          min: 0,
          exclusiveMin: true,
          max: 100,
        },
        {
          kind: "number",
          key: "maxVoltage",
          label: "Max input voltage",
          quantity: "voltage",
          default: spec.maxInput,
          min: 0,
          exclusiveMin: true,
          max: 1000,
        },
      ],
      branches: 0,
      stateSize: 0,
      regulates: {
        output: spec.model.output,
        dropout: spec.dropout,
      },
      create({ nodes }) {
        return createRegulatorDevice(spec.model, nodes);
      },
    },
  });
}
