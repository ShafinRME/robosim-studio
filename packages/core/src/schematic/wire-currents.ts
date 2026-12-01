/**
 * Current along every drawn wire (ADR 015 §3), for the animated current-flow dots.
 *
 * The solver gives the current into each part pin. Inside a net, the wires form a graph; Kirchhoff's
 * current law on it says how that current spreads along the wires. The graph follows the drawing
 * rules of ADR 009 exactly: a wire END joins a pin end, another wire's end or the inside of another
 * wire (a T, which splits that wire there); wires that only cross do not join; net labels with one
 * name, and all ground symbols (and GND / 0 labels), join their points without a drawn wire.
 *
 * Each connected graph is solved on a spanning tree (current of an edge = what the vertices beyond
 * it take out). A closed loop of wires has no resistance of its own, so how current splits around it
 * is not defined: the edge that closes the loop carries none — the totals are still right.
 */
import { partFor } from "../parts/registry";
import type { NetLabel, Part, Wire, WirePoint } from "../project";
import { placedPinsOf, pinKey } from "./connectivity";

/** One straight piece of wire and the current along it, + from (x1, y1) to (x2, y2). */
export interface WireCurrent {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  /** Amperes; positive = from point 1 to point 2 (conventional current). */
  readonly current: number;
}

/** Below this (A) a wire is shown without dots. */
export const CURRENT_DOTS_MIN = 1e-9;

const key = (x: number, y: number) => `${x},${y}`;
const isGroundLabel = (name: string) => name === "0" || name.toUpperCase() === "GND";

/**
 * Currents along the wires of a drawing. `pinCurrents` maps `pinKey(part, pin)` to the current
 * flowing INTO that pin of the part (A); pins with no entry take none (floating or unknown parts).
 */
export function wireCurrents(
  drawing: {
    readonly parts: readonly Part[];
    readonly wires: readonly Wire[];
    readonly labels: readonly NetLabel[];
  },
  pinCurrents: ReadonlyMap<string, number>,
): WireCurrent[] {
  const { parts, wires, labels } = drawing;

  // Joints: where things may meet (wire ends and labels, ADR 009). A wire's own bend is private
  // to that wire: another wire bending or crossing at the same point does not join it.
  const joints = new Set<string>();
  for (const wire of wires) {
    const first = wire.points[0];
    const last = wire.points[wire.points.length - 1];
    if (first) joints.add(key(first[0], first[1]));
    if (last) joints.add(key(last[0], last[1]));
  }
  for (const label of labels) joints.add(key(label.x, label.y));

  // Vertices: joints (shared) and bends (one per wire).
  const index = new Map<string, number>();
  const points: [number, number][] = [];
  const vertex = (x: number, y: number, owner = -1) => {
    const shared = key(x, y);
    const k = joints.has(shared) || owner < 0 ? shared : `${shared}#${owner}`;
    let v = index.get(k);
    if (v === undefined) {
      v = points.length;
      points.push([x, y]);
      index.set(k, v);
    }
    return v;
  };

  // Points that split a segment: other wires' ends (T-junctions) and labels on it.
  const cuts = [...joints].map((k) => k.split(",").map(Number) as [number, number]);
  const cutsOnRow = new Map<number, number[]>();
  const cutsOnCol = new Map<number, number[]>();
  for (const [x, y] of cuts) {
    (cutsOnRow.get(y) ?? cutsOnRow.set(y, []).get(y))?.push(x);
    (cutsOnCol.get(x) ?? cutsOnCol.set(x, []).get(x))?.push(y);
  }

  // Edges: drawn pieces (with their wire geometry) and virtual links (labels, ground).
  type Edge = { a: number; b: number; drawn: boolean };
  const edges: Edge[] = [];
  const addEdge = (a: number, b: number, drawn: boolean) => {
    if (a !== b) edges.push({ a, b, drawn });
  };
  wires.forEach((wire, w) => {
    for (let i = 1; i < wire.points.length; i++) {
      const [x1, y1] = wire.points[i - 1] as WirePoint;
      const [x2, y2] = wire.points[i] as WirePoint;
      const horizontal = y1 === y2;
      const from = horizontal ? x1 : y1;
      const to = horizontal ? x2 : y2;
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const inside = [
        ...new Set(
          ((horizontal ? cutsOnRow.get(y1) : cutsOnCol.get(x1)) ?? []).filter(
            (c) => c > lo && c < hi,
          ),
        ),
      ].sort((p, q) => (from < to ? p - q : q - p));
      const stops = [from, ...inside, to];
      for (let s = 1; s < stops.length; s++) {
        const c1 = stops[s - 1] as number;
        const c2 = stops[s] as number;
        addEdge(
          horizontal ? vertex(c1, y1, w) : vertex(x1, c1, w),
          horizontal ? vertex(c2, y1, w) : vertex(x1, c2, w),
          true,
        );
      }
    }
  });

  // Label points are vertices even with no wire through them (a label on a pin).
  for (const label of labels) vertex(label.x, label.y);

  // Where current enters or leaves the wires: pins at a vertex (a wire end lands on them).
  const demand = new Map<number, number>();
  const groundVertices: number[] = [];
  const pinsAt = placedPinsOf(parts);
  const partById = new Map(parts.map((p) => [p.id, p]));
  for (const pin of pinsAt) {
    const k = key(pin.x, pin.y);
    const v = joints.has(k) ? index.get(k) : undefined; // only a wire end or label joins a pin
    if (v === undefined) continue;
    const part = partById.get(pin.part);
    if (part && partFor(part.type)?.role === "ground") {
      groundVertices.push(v);
      continue;
    }
    const current = pinCurrents.get(pinKey(pin.part, pin.pin));
    if (current !== undefined && Number.isFinite(current)) {
      demand.set(v, (demand.get(v) ?? 0) + current);
    }
  }
  // Net labels: same name = one node; GND / 0 labels join the ground symbols.
  const byName = new Map<string, number[]>();
  for (const label of labels) {
    const v = index.get(key(label.x, label.y)) as number;
    if (isGroundLabel(label.name)) groundVertices.push(v);
    else (byName.get(label.name) ?? byName.set(label.name, []).get(label.name))?.push(v);
  }
  for (const group of [...byName.values(), groundVertices]) {
    for (let i = 1; i < group.length; i++) addEdge(group[0] as number, group[i] as number, false);
  }

  // Spanning forest by breadth-first search (drawn edges first, so loops are cut at wires
  // rather than at label links), then each edge carries what its subtree takes out.
  const adjacency: { edge: number; to: number }[][] = points.map(() => []);
  const order = edges
    .map((_, i) => i)
    .sort((p, q) => Number(edges[q]?.drawn) - Number(edges[p]?.drawn));
  for (const i of order) {
    const edge = edges[i] as Edge;
    adjacency[edge.a]?.push({ edge: i, to: edge.b });
    adjacency[edge.b]?.push({ edge: i, to: edge.a });
  }
  const flow = new Float64Array(edges.length); // + from a to b
  const seen = new Uint8Array(points.length);
  const parentEdge = new Int32Array(points.length).fill(-1);
  for (let root = 0; root < points.length; root++) {
    if (seen[root]) continue;
    const visit: number[] = [root];
    seen[root] = 1;
    for (let head = 0; head < visit.length; head++) {
      const v = visit[head] as number;
      for (const { edge, to } of adjacency[v] ?? []) {
        if (seen[to]) continue;
        seen[to] = 1;
        parentEdge[to] = edge;
        visit.push(to);
      }
    }
    // Leaves first: the current an edge brings to a vertex is what that vertex and everything
    // beyond it takes out of the wires.
    const subtree = new Float64Array(points.length);
    for (let i = visit.length - 1; i > 0; i--) {
      const v = visit[i] as number;
      const taken = (subtree[v] ?? 0) + (demand.get(v) ?? 0);
      const e = parentEdge[v] as number;
      const edge = edges[e] as Edge;
      const parent = edge.a === v ? edge.b : edge.a;
      flow[e] = edge.b === v ? taken : -taken;
      subtree[parent] = (subtree[parent] ?? 0) + taken;
    }
  }

  const result: WireCurrent[] = [];
  edges.forEach((edge, i) => {
    if (!edge.drawn) return;
    const [x1, y1] = points[edge.a] as [number, number];
    const [x2, y2] = points[edge.b] as [number, number];
    result.push({ x1, y1, x2, y2, current: (flow[i] ?? 0) + 0 });
  });
  return result;
}

/** `pinKey(part, pin)` → current into the pin, from solved parts (DC or at time t). */
export function pinCurrentMap(
  parts: readonly {
    readonly id: string;
    readonly type: string;
    readonly pinCurrents: readonly number[];
  }[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const part of parts) {
    const pins = partFor(part.type)?.component?.pins ?? [];
    part.pinCurrents.forEach((current, i) => {
      const pin = pins[i];
      if (pin) map.set(pinKey(part.id, pin.id), current);
    });
  }
  return map;
}
