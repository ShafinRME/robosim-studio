/**
 * Fuse, 5×20 mm glass type (ADR 020 §3): fast (F) or slow (T), rated current 1 A by default.
 * It blows in Run when too much current flows for too long and stays open until Run starts again;
 * the canvas then draws it broken.
 */
import { createFuseDevice, type FuseSpeed } from "../../circuit/fuse";
import { numberProp } from "../../circuit/component";
import { line } from "../draw";
import { definePart } from "../part";

/** IEC 60617: a rectangle with the conductor through it. */
const IEC = [
  line(-200, 0, 200, 0),
  { kind: "rect" as const, x: -120, y: -45, width: 240, height: 90 },
];
const IEC_BLOWN = [
  line(-200, 0, -120, 0),
  line(120, 0, 200, 0),
  { kind: "rect" as const, x: -120, y: -45, width: 240, height: 90 },
  line(-120, 0, -30, 0),
  line(30, 0, 120, 0),
  line(-30, 0, -10, -25),
  line(30, 0, 10, 25),
];

/** ANSI: an S-shaped wire between two leads. */
const S_CURVE: [number, number][] = Array.from({ length: 21 }, (_, k) => {
  const x = -100 + k * 10;
  return [x, -40 * Math.sin((Math.PI * (x + 100)) / 100)] as [number, number];
});
const ANSI = [
  line(-200, 0, -100, 0),
  { kind: "polyline" as const, points: S_CURVE },
  line(100, 0, 200, 0),
];
const ANSI_BLOWN = [
  line(-200, 0, -100, 0),
  { kind: "polyline" as const, points: S_CURVE.slice(0, 8) },
  { kind: "polyline" as const, points: S_CURVE.slice(13) },
  line(100, 0, 200, 0),
];

export default definePart({
  type: "fuse",
  name: "Fuse",
  description:
    "Protects a circuit: it melts and opens when too much current flows for too long (fast or slow-blow).",
  category: "power",
  keywords: ["fuse", "protection", "overcurrent", "polyfuse", "blow", "f"],
  designatorPrefix: "F",
  symbol: {
    bounds: { minX: -200, minY: -60, maxX: 200, maxY: 60 },
    pins: [
      { id: "1", x: -200, y: 0 },
      { id: "2", x: 200, y: 0 },
    ],
    body: { iec: IEC, ansi: ANSI },
    labels: { designator: { x: 0, y: -100 }, value: { x: 0, y: 100 } },
    value: { key: "ratedCurrent", quantity: "current" },
    // The live results add "blown" (never saved): the wire is drawn broken.
    states: [
      { key: "blown", value: true, result: true, body: { iec: IEC_BLOWN, ansi: ANSI_BLOWN } },
    ],
  },
  model: {
    pins: [
      { id: "1", name: "Pin 1", type: "passive" },
      { id: "2", name: "Pin 2", type: "passive" },
    ],
    properties: [
      {
        kind: "number",
        key: "ratedCurrent",
        label: "Rated current",
        quantity: "current",
        default: 1,
        min: 0.001,
        max: 100,
      },
      {
        kind: "choice",
        key: "speed",
        label: "Speed",
        options: ["fast", "slow"],
        optionLabels: { fast: "Fast (F)", slow: "Slow-blow (T)" },
        default: "fast",
      },
    ],
    branches: 0,
    stateSize: 2,
    fuse: { hold: 1.5 },
    create({ props, nodes, stateOffset }) {
      const speed: FuseSpeed = props.speed === "slow" ? "slow" : "fast";
      return createFuseDevice(nodes, stateOffset, numberProp(props, "ratedCurrent"), speed);
    },
  },
});
