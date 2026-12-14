/**
 * Op-amp parts (ADR 018 §3): the ideal op-amp and the LM358-type macro-model share this triangle;
 * each has a one-line part file in `library/`. Inputs − (top) and + (bottom) on the left, output on
 * the right, supply pins V+ (top) and V− (bottom) on the macro-model.
 */
import type { SpiceCard, SpiceContext } from "../circuit/component";
import { IDEAL_OPAMP_GAIN, createIdealOpampDevice, createMacroOpampDevice } from "../circuit/opamp";
import { spiceNumber } from "../spice/format";
import type { Primitive } from "../schematic/symbols";
import { line, minus, plus } from "./draw";
import { definePart, type PartDefinition } from "./part";

function artwork(supplies: boolean): Primitive[] {
  return [
    // Outline only (a filled polygon is how arrowheads are drawn).
    {
      kind: "polyline",
      points: [
        [-200, -200],
        [-200, 200],
        [200, 0],
        [-200, -200],
      ],
    },
    line(-300, -100, -200, -100),
    line(-300, 100, -200, 100),
    line(200, 0, 300, 0),
    ...minus(-160, -100, 18),
    ...plus(-160, 100, 18),
    ...(supplies ? [line(0, -100, 0, -200), line(0, 100, 0, 200)] : []),
  ];
}

export function opampPart(kind: "ideal" | "lm358"): PartDefinition {
  const ideal = kind === "ideal";
  const body = artwork(!ideal);
  const inputs = [
    { id: "-", name: "Inverting input (−)", type: "input" as const },
    { id: "+", name: "Non-inverting input (+)", type: "input" as const },
    { id: "out", name: "Output", type: "output" as const },
  ];
  return definePart({
    type: ideal ? "opamp.ideal" : "opamp.lm358",
    name: ideal ? "Op-amp (ideal)" : "Op-amp (LM358-type)",
    description: ideal
      ? "An ideal amplifier: huge gain, no supply needed, output not limited. Learn the golden rules with it."
      : "A real single-supply op-amp: gain 100 000, 1 MHz bandwidth, output stays between its supply pins.",
    category: "ic",
    keywords: ["op-amp", "opamp", "amplifier", "comparator", "operational", "lm358", "u"],
    designatorPrefix: "U",
    symbol: {
      bounds: { minX: -300, minY: -200, maxX: 300, maxY: 200 },
      pins: [
        { id: "-", x: -300, y: -100 },
        { id: "+", x: -300, y: 100 },
        { id: "out", x: 300, y: 0 },
        ...(ideal
          ? []
          : [
              { id: "v+", x: 0, y: -200 },
              { id: "v-", x: 0, y: 200 },
            ]),
      ],
      body: { iec: body, ansi: body },
      labels: { designator: { x: 160, y: -170 }, value: { x: 160, y: 170 } },
    },
    model: {
      pins: ideal
        ? inputs
        : [
            ...inputs,
            { id: "v+", name: "Positive supply (V+)", type: "power-in" as const },
            { id: "v-", name: "Negative supply (V−)", type: "power-in" as const },
          ],
      // The LM358 output is short-circuit protected at about 40 mA: more than that warns.
      properties: ideal
        ? []
        : [
            {
              kind: "number" as const,
              key: "maxCurrent",
              label: "Max output current",
              quantity: "current" as const,
              default: 0.04,
              min: 0,
              exclusiveMin: true,
              max: 10,
            },
          ],
      branches: ideal ? 1 : 0,
      stateSize: ideal ? 0 : 1,
      // Inputs: none (ideal) or 10 MΩ between them; supplies through the quiescent current.
      dcPaths: ideal
        ? []
        : [
            [0, 1],
            [3, 4],
          ],
      // The output is driven from the ground reference inside the part.
      groundedPins: [2],
      // The ideal output is an ideal voltage source to ground (joining it to ground or to another
      // source is the "ideal supplies joined directly" mistake); the macro output has 50 Ω.
      ...(ideal ? { groundVoltagePins: [2] } : {}),
      ...(ideal
        ? {
            spice({
              element,
              nodes: [minus = "0", plus = "0", out = "0"],
            }: SpiceContext): SpiceCard {
              return {
                lines: [
                  `${element("E")} ${out} 0 ${plus} ${minus} ${spiceNumber(IDEAL_OPAMP_GAIN)}`,
                ],
              };
            },
          }
        : {}),
      create({ nodes, branches, stateOffset }) {
        return ideal
          ? createIdealOpampDevice(nodes, branches)
          : createMacroOpampDevice(nodes, stateOffset);
      },
    },
  });
}
