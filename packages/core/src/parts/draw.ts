/**
 * Small helpers for drawing symbol artwork in part files (mils, rotation 0, y down).
 */
import type { Primitive } from "../schematic/symbols";

export const line = (x1: number, y1: number, x2: number, y2: number): Primitive => ({
  kind: "line",
  x1,
  y1,
  x2,
  y2,
});

/** The same artwork in IEC and ANSI style. */
export const both = (primitives: readonly Primitive[]) => ({ iec: primitives, ansi: primitives });

/** "+" sign drawn as lines (crisp at every zoom, no font needed). */
export const plus = (cx: number, cy: number, s = 22): Primitive[] => [
  line(cx - s, cy, cx + s, cy),
  line(cx, cy - s, cx, cy + s),
];

/** "−" sign drawn as a line. */
export const minus = (cx: number, cy: number, s = 22): Primitive[] => [
  line(cx - s, cy, cx + s, cy),
];

/** ANSI resistor zig-zag between x = −100 and 100: six peaks, ±40 mil. */
export const ZIGZAG: readonly (readonly [number, number])[] = [
  [-100, 0],
  [-83, -40],
  [-50, 40],
  [-17, -40],
  [17, 40],
  [50, -40],
  [83, 40],
  [100, 0],
];

/**
 * Diode artwork, anode (pin "a") left at x = −200, cathode (pin "k") right at x = 200. IEC draws the
 * triangle open, ANSI filled. `bar`: a plain cathode bar or a Zener's bent one; `light`: the two
 * arrows of an LED.
 */
export function diodeBody(bar: "plain" | "zener" = "plain", light = false) {
  const triangle: readonly (readonly [number, number])[] = [
    [-50, -50],
    [-50, 50],
    [50, 0],
  ];
  const cathodeBar: Primitive =
    bar === "zener"
      ? {
          kind: "polyline",
          points: [
            [30, -62],
            [50, -50],
            [50, 50],
            [70, 62],
          ],
        }
      : line(50, -50, 50, 50);
  const arrows: Primitive[] = light
    ? [0, 40].flatMap((dx) => [
        line(-10 + dx, -60, 26 + dx, -96),
        {
          kind: "polygon",
          points: [
            [34 + dx, -104],
            [12 + dx, -96],
            [26 + dx, -82],
          ],
        } satisfies Primitive,
      ])
    : [];
  const leads = [line(-200, 0, -50, 0), line(50, 0, 200, 0)];
  return {
    iec: [
      ...leads,
      {
        kind: "polyline",
        points: [...triangle, triangle[0] as readonly [number, number]],
      } satisfies Primitive,
      cathodeBar,
      ...arrows,
    ],
    ansi: [
      ...leads,
      { kind: "polygon", points: triangle } satisfies Primitive,
      cathodeBar,
      ...arrows,
    ],
  };
}

/** Pins of every diode-like part: anode left, cathode right. */
export const DIODE_PINS = [
  { id: "a", x: -200, y: 0 },
  { id: "k", x: 200, y: 0 },
] as const;

/** Inductor coil between x = −120 and 120: four half-circle humps of radius 30 above the axis. */
export function coilHumps(): Primitive {
  const points: [number, number][] = [];
  for (let hump = 0; hump < 4; hump++) {
    const cx = -90 + hump * 60;
    for (let k = 0; k <= 8; k++) {
      const angle = Math.PI - (k * Math.PI) / 8; // left to right over the top
      const x = Math.round((cx + 30 * Math.cos(angle)) * 10) / 10;
      const y = Math.round(-30 * Math.sin(angle) * 10) / 10;
      if (points.length > 0 && points[points.length - 1]?.[0] === x) continue;
      points.push([x, y]);
    }
  }
  return { kind: "polyline", points };
}
