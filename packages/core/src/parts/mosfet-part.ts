/**
 * Enhancement MOSFET parts (ADR 018 §2): N- and P-channel share this artwork and model; each type
 * has a one-line part file in `library/`. Pins D (top), G (left), S (bottom), on the 100-mil grid.
 */
import { bodyDiode, createMosfetDevice } from "../circuit/mosfet";
import { junctionSpice, spiceNumber } from "../spice/format";
import type { Primitive } from "../schematic/symbols";
import { line } from "./draw";
import { definePart, type PartDefinition } from "./part";

/** Arrow on the body connection: into the channel for N, out of it for P (IEC 60617 / ANSI). */
const N_ARROW: Primitive = {
  kind: "polygon",
  points: [
    [-22, 0],
    [18, -16],
    [18, 16],
  ],
};
const P_ARROW: Primitive = {
  kind: "polygon",
  points: [
    [58, 0],
    [18, -16],
    [18, 16],
  ],
};

function artwork(n: boolean): Primitive[] {
  return [
    { kind: "circle", cx: 30, cy: 0, r: 115 },
    line(-200, 0, -60, 0), // gate lead
    line(-60, -70, -60, 70), // gate plate
    // Enhancement channel: three separate segments.
    line(-30, -85, -30, -35),
    line(-30, -25, -30, 25),
    line(-30, 35, -30, 85),
    line(-30, -60, 100, -60), // drain
    line(100, -60, 100, -200),
    line(-30, 60, 100, 60), // source
    line(100, 60, 100, 200),
    line(-30, 0, 100, 0), // body, tied to the source
    line(100, 0, 100, 60),
    n ? N_ARROW : P_ARROW,
  ];
}

export interface MosfetSpec {
  readonly type: string;
  readonly name: string;
  readonly n: boolean;
  /** Threshold voltage magnitude (V), K (A/V²), λ (1/V). */
  readonly vth: number;
  readonly k: number;
  readonly lambda: number;
  /** Drain–source breakdown voltage magnitude V_DSS (V): the body diode avalanches beyond it. */
  readonly vdss: number;
  /** Datasheet ratings: continuous drain current (A), total power (W). */
  readonly maxCurrent: number;
  readonly powerRating: number;
}

export function mosfetPart(spec: MosfetSpec): PartDefinition {
  const body = artwork(spec.n);
  return definePart({
    type: spec.type,
    name: spec.name,
    description: spec.n
      ? "N-channel MOSFET: a gate voltage above about 2 V lets current flow from drain to source. The gate draws no current."
      : "P-channel MOSFET: a gate about 2 V below the source lets current flow from source to drain. The gate draws no current.",
    category: "semiconductor",
    keywords: [
      "mosfet",
      "fet",
      "transistor",
      spec.n ? "n-channel" : "p-channel",
      spec.n ? "nmos" : "pmos",
      spec.type.split(".").at(-1) ?? "",
      "switch",
      "q",
    ],
    designatorPrefix: "Q",
    symbol: {
      bounds: { minX: -200, minY: -200, maxX: 145, maxY: 200 },
      pins: [
        { id: "d", x: 100, y: -200 },
        { id: "g", x: -200, y: 0 },
        { id: "s", x: 100, y: 200 },
      ],
      body: { iec: body, ansi: body },
      labels: { designator: { x: 230, y: -40 }, value: { x: 230, y: 40 } },
    },
    model: {
      pins: [
        { id: "d", name: "Drain", type: "passive" },
        { id: "g", name: "Gate", type: "input" },
        { id: "s", name: "Source", type: "passive" },
      ],
      properties: [
        {
          kind: "number",
          key: "maxCurrent",
          label: "Max drain current",
          quantity: "current",
          default: spec.maxCurrent,
          min: 0,
          exclusiveMin: true,
          max: 1000,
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
      // The gate is insulated: only drain and source conduct (a gate with nothing else on its net is
      // a floating node, as on the bench, where it picks up noise).
      dcPaths: [[0, 2]],
      spice(ctx) {
        const { element } = ctx;
        const [d = "0", g = "0", s = "0"] = ctx.nodes;
        const model = `M_${element("M").toUpperCase()}`;
        const params = [
          "LEVEL=1",
          `VTO=${spiceNumber(spec.n ? spec.vth : -spec.vth)}`,
          `KP=${spiceNumber(spec.k)}`,
          `LAMBDA=${spiceNumber(spec.lambda)}`,
          "IS=1e-30",
        ];
        // N-channel: body diode from source (anode) to drain; P-channel: the reverse.
        const [anode, cathode] = spec.n ? [s, d] : [d, s];
        const body = junctionSpice(ctx, anode, cathode, bodyDiode(spec.vdss), "_body");
        return {
          lines: [`${element("M")} ${d} ${g} ${s} ${s} ${model} W=1 L=1`, ...body.lines],
          models: [
            `.model ${model} ${spec.n ? "NMOS" : "PMOS"}(${params.join(" ")})`,
            ...(body.models ?? []),
          ],
        };
      },
      create({ nodes }) {
        return createMosfetDevice(nodes, {
          polarity: spec.n ? 1 : -1,
          vth: spec.vth,
          k: spec.k,
          lambda: spec.lambda,
          vdss: spec.vdss,
        });
      },
    },
  });
}
