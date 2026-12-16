/**
 * Bipolar transistor parts (ADR 018 §1): NPN and PNP share this artwork and model; each type has a
 * one-line part file in `library/`. Pins C (top), B (left), E (bottom), on the 100-mil grid.
 */
import { numberProp } from "../circuit/component";
import { createBjtDevice } from "../circuit/bjt";
import type { Primitive } from "../schematic/symbols";
import { spiceNumber } from "../spice/format";
import { line } from "./draw";
import { definePart, type PartDefinition } from "./part";

/** Emitter arrowhead: out of the base for NPN, into it for PNP (IEC 60617 / ANSI alike). */
const NPN_ARROW: Primitive = {
  kind: "polygon",
  points: [
    [79, 89],
    [36, 86],
    [53, 54],
  ],
};
const PNP_ARROW: Primitive = {
  kind: "polygon",
  points: [
    [9, 51],
    [36, 86],
    [53, 54],
  ],
};

function artwork(npn: boolean): Primitive[] {
  return [
    { kind: "circle", cx: 30, cy: 0, r: 115 },
    line(-200, 0, -40, 0), // base lead
    line(-40, -65, -40, 65), // base bar
    line(-40, -25, 100, -100), // collector
    line(100, -100, 100, -200),
    line(-40, 25, 100, 100), // emitter
    line(100, 100, 100, 200),
    npn ? NPN_ARROW : PNP_ARROW,
  ];
}

export interface BjtSpec {
  readonly type: string;
  readonly name: string;
  readonly npn: boolean;
  /** Published model values: transport saturation current, reverse gain, Early voltage. */
  readonly is: number;
  readonly br: number;
  readonly vaf: number;
  /** Datasheet ratings: I_C max (A), total power (W). */
  readonly maxCurrent: number;
  readonly powerRating: number;
}

export function bjtPart(spec: BjtSpec): PartDefinition {
  const body = artwork(spec.npn);
  return definePart({
    type: spec.type,
    name: spec.name,
    description: spec.npn
      ? "NPN transistor: a small base current lets a larger current flow from collector to emitter."
      : "PNP transistor: a small current out of the base lets a larger current flow from emitter to collector.",
    category: "semiconductor",
    keywords: [
      "transistor",
      "bjt",
      spec.npn ? "npn" : "pnp",
      spec.type.split(".").at(-1) ?? "",
      "switch",
      "amplifier",
      "q",
    ],
    designatorPrefix: "Q",
    symbol: {
      bounds: { minX: -200, minY: -200, maxX: 145, maxY: 200 },
      pins: [
        { id: "c", x: 100, y: -200 },
        { id: "b", x: -200, y: 0 },
        { id: "e", x: 100, y: 200 },
      ],
      body: { iec: body, ansi: body },
      labels: { designator: { x: 230, y: -40 }, value: { x: 230, y: 40 } },
      value: { key: "hfe", quantity: "ratio" },
    },
    model: {
      pins: [
        { id: "c", name: "Collector", type: "passive" },
        { id: "b", name: "Base", type: "passive" },
        { id: "e", name: "Emitter", type: "passive" },
      ],
      properties: [
        {
          kind: "number",
          key: "hfe",
          label: "Current gain β (hFE)",
          quantity: "ratio",
          default: 200,
          min: 10,
          max: 1000,
        },
        {
          kind: "number",
          key: "maxCurrent",
          label: "Max collector current",
          quantity: "current",
          default: spec.maxCurrent,
          min: 0,
          exclusiveMin: true,
          max: 100,
        },
        {
          kind: "number",
          key: "powerRating",
          label: "Power rating",
          quantity: "power",
          default: spec.powerRating,
          min: 0,
          exclusiveMin: true,
          max: 1000,
        },
      ],
      branches: 0,
      stateSize: 0,
      spice({ element, nodes: [c = "0", b = "0", e = "0"], props }) {
        const model = `Q_${element("Q").toUpperCase()}`;
        const params = [
          `IS=${spiceNumber(spec.is)}`,
          `BF=${spiceNumber(numberProp(props, "hfe"))}`,
          `BR=${spiceNumber(spec.br)}`,
          ...(Number.isFinite(spec.vaf) ? [`VAF=${spiceNumber(spec.vaf)}`] : []),
        ];
        return {
          lines: [`${element("Q")} ${c} ${b} ${e} ${model}`],
          models: [`.model ${model} ${spec.npn ? "NPN" : "PNP"}(${params.join(" ")})`],
        };
      },
      create({ props, nodes }) {
        return createBjtDevice(nodes, {
          polarity: spec.npn ? 1 : -1,
          is: spec.is,
          bf: numberProp(props, "hfe"),
          br: spec.br,
          vaf: spec.vaf,
        });
      },
    },
  });
}
