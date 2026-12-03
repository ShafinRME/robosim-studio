/**
 * Oscilloscope (ADR 016): four channel inputs A–D and a COM reference. Each channel is a high input
 * resistance to COM and reads V(channel) − V(COM). The screen settings are display properties: they
 * are saved with the project but never reach the solver, so changing them only redraws.
 * COM is the reference pin (ADR 015): a circuit with no ground but a scope on it still runs.
 */
import type { Primitive } from "../../schematic/symbols";
import { numberProp } from "../../circuit/component";
import { line } from "../draw";
import { definePart } from "../part";

export const SCOPE_CHANNELS = ["a", "b", "c", "d"] as const;
export type ScopeChannel = (typeof SCOPE_CHANNELS)[number];
export const TRIGGER_SLOPES = ["rising", "falling"] as const;
export const TRIGGER_MODES = ["auto", "normal", "single"] as const;

/** Time per division (s): 1-2-5 from 1 µs to 1 s. */
export const TIME_PER_DIV = [-6, -5, -4, -3, -2, -1]
  .flatMap((e) => [1, 2, 5].map((m) => Number((m * 10 ** e).toPrecision(1))))
  .concat([1]);
/** Volts per division: 1-2-5 from 1 mV to 100 V. */
export const VOLTS_PER_DIV = [-3, -2, -1, 0, 1]
  .flatMap((e) => [1, 2, 5].map((m) => Number((m * 10 ** e).toPrecision(1))))
  .concat([100]);
export const SCOPE_DIVISIONS = { x: 10, y: 8 } as const;

// ─── Symbol: an instrument box with a little screen, inputs A–D and COM on the left ─────────────

const letters: Record<ScopeChannel, (readonly [number, number])[][]> = {
  a: [
    [
      [-12, 15],
      [0, -15],
      [12, 15],
    ],
    [
      [-6, 4],
      [6, 4],
    ],
  ],
  b: [
    [
      [-10, 15],
      [-10, -15],
      [4, -15],
      [10, -10],
      [10, -5],
      [4, 0],
      [-10, 0],
    ],
    [
      [4, 0],
      [10, 5],
      [10, 10],
      [4, 15],
      [-10, 15],
    ],
  ],
  c: [
    [
      [10, -11],
      [4, -15],
      [-4, -15],
      [-10, -9],
      [-10, 9],
      [-4, 15],
      [4, 15],
      [10, 11],
    ],
  ],
  d: [
    [
      [-10, -15],
      [2, -15],
      [10, -7],
      [10, 7],
      [2, 15],
      [-10, 15],
      [-10, -15],
    ],
  ],
};

const CHANNEL_Y: Record<ScopeChannel, number> = { a: -200, b: -100, c: 0, d: 100 };

function letter(channel: ScopeChannel): Primitive[] {
  const y = CHANNEL_Y[channel];
  return letters[channel].map((points) => ({
    kind: "polyline",
    points: points.map(([px, py]) => [px - 150, py + y] as const),
  }));
}

const BOX: Primitive[] = [
  { kind: "rect", x: -200, y: -300, width: 400, height: 600 },
  // Screen with a trace.
  { kind: "rect", x: -90, y: -250, width: 250, height: 170 },
  {
    kind: "polyline",
    points: [
      [-70, -130],
      [-30, -130],
      [-30, -200],
      [30, -200],
      [30, -130],
      [90, -130],
      [90, -200],
      [140, -200],
    ],
  },
  // Inputs A–D and COM (with a small ground mark).
  ...(["a", "b", "c", "d"] as const).flatMap((c) => [
    line(-300, CHANNEL_Y[c], -200, CHANNEL_Y[c]),
    ...letter(c),
  ]),
  line(-300, 200, -200, 200),
  line(-170, 200, -130, 200),
  line(-170, 200, -170, 225),
  line(-185, 225, -155, 225),
  line(-178, 237, -162, 237),
  // Knobs.
  { kind: "circle", cx: -30, cy: 100, r: 30 },
  { kind: "circle", cx: 80, cy: 100, r: 30 },
  { kind: "circle", cx: -30, cy: 210, r: 30 },
  { kind: "circle", cx: 80, cy: 210, r: 30 },
];

const channelProps = (c: ScopeChannel, n: number) =>
  [
    {
      kind: "number",
      key: `voltsPerDiv${n}`,
      label: `Ch ${c.toUpperCase()} volts / div`,
      quantity: "voltage",
      default: 2, // a 5 V circuit fits (±8 V on screen)
      min: 1e-3,
      max: 100,
      display: true,
    },
    {
      kind: "number",
      key: `position${n}`,
      label: `Ch ${c.toUpperCase()} position (div)`,
      quantity: "ratio",
      default: 0,
      min: -4,
      max: 4,
      display: true,
    },
  ] as const;

export default definePart({
  type: "instrument.oscilloscope",
  name: "Oscilloscope",
  description:
    "Shows up to four voltages over time (to COM). Open the Oscilloscope panel and press Run.",
  category: "instrument",
  keywords: ["oscilloscope", "scope", "cro", "dso", "waveform", "trace", "probe", "measure"],
  designatorPrefix: "XSC",
  symbol: {
    bounds: { minX: -300, minY: -300, maxX: 200, maxY: 300 },
    pins: [
      { id: "a", x: -300, y: -200 },
      { id: "b", x: -300, y: -100 },
      { id: "c", x: -300, y: 0 },
      { id: "d", x: -300, y: 100 },
      { id: "com", x: -300, y: 200 },
    ],
    body: { iec: BOX, ansi: BOX },
    labels: { designator: { x: 0, y: -340 }, value: { x: 0, y: 360 } },
  },
  model: {
    pins: [
      { id: "a", name: "Channel A", type: "input", optional: true },
      { id: "b", name: "Channel B", type: "input", optional: true },
      { id: "c", name: "Channel C", type: "input", optional: true },
      { id: "d", name: "Channel D", type: "input", optional: true },
      { id: "com", name: "COM (reference)", type: "input" },
    ],
    properties: [
      {
        kind: "number",
        key: "timePerDiv",
        label: "Time / div",
        quantity: "time",
        default: 1e-3,
        min: 1e-6,
        max: 1,
        display: true,
      },
      ...channelProps("a", 1),
      ...channelProps("b", 2),
      ...channelProps("c", 3),
      ...channelProps("d", 4),
      {
        kind: "choice",
        key: "triggerSource",
        label: "Trigger source",
        options: SCOPE_CHANNELS,
        default: "a",
        optionLabels: { a: "Channel A", b: "Channel B", c: "Channel C", d: "Channel D" },
        display: true,
      },
      {
        kind: "choice",
        key: "triggerSlope",
        label: "Trigger slope",
        options: TRIGGER_SLOPES,
        default: "rising",
        optionLabels: { rising: "Rising edge", falling: "Falling edge" },
        display: true,
      },
      {
        kind: "number",
        key: "triggerLevel",
        label: "Trigger level",
        quantity: "voltage",
        default: 0,
        min: -1e4,
        max: 1e4,
        display: true,
      },
      {
        kind: "choice",
        key: "triggerMode",
        label: "Trigger mode",
        options: TRIGGER_MODES,
        default: "auto",
        optionLabels: { auto: "Auto", normal: "Normal", single: "Single" },
        display: true,
      },
      {
        kind: "number",
        key: "inputResistance",
        label: "Input resistance",
        quantity: "resistance",
        default: 10e6,
        min: 1e3,
        max: 1e12,
      },
    ],
    branches: 0,
    stateSize: 0,
    referencePin: 4,
    create({ props, nodes: [a = 0, b = 0, c = 0, d = 0, com = 0] }) {
      const g = 1 / numberProp(props, "inputResistance");
      const inputs = [a, b, c, d];
      return {
        stamp(ctx) {
          for (const node of inputs) ctx.conductance(node, com, g);
        },
        pinCurrents(solution) {
          const currents = inputs.map(
            (node) => (solution.voltage(node) - solution.voltage(com)) * g,
          );
          return [...currents, -currents.reduce((sum, i) => sum + i, 0)];
        },
        report(solution) {
          return SCOPE_CHANNELS.map((channel, i) => ({
            key: channel,
            label: `Channel ${channel.toUpperCase()}`,
            quantity: "voltage" as const,
            value: solution.voltage(inputs[i] as number) - solution.voltage(com),
          }));
        },
      };
    },
  },
});
