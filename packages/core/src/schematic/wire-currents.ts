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

/** A piece of drawn wire (between two vertices of the wire graph). */
export interface WirePiece {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/**
 * The wire graph of a drawing, ready for any set of pin currents: build it once per edit, then
 * `currentsOn` is a single pass over typed arrays (fast enough to repeat ~30 times a second while
 * Run plays a big circuit).
 */
export interface WireGraph {
  /** Drawn pieces, in the order `currentsOn` returns their currents. */
  readonly pieces: readonly WirePiece[];
  /** Pins that feed a vertex: `pinKey` and vertex index. */
  readonly pins: readonly { readonly key: string; readonly vertex: number }[];
  readonly vertexCount: number;
  /** Non-root vertices, leaves first (reverse breadth-first order). */
  readonly order: Int32Array;
  /** Tree edge to each vertex's parent (−1 for roots and off-tree), its parent vertex, and the sign. */
  readonly parentEdge: Int32Array;
  readonly parentVertex: Int32Array;
  /** +1 when the tree edge points from the parent to the vertex (a → b), else −1. */
  readonly towardChild: Int8Array;
  /** Index into `pieces` of each edge, or −1 for a virtual link (labels, ground). */
  readonly pieceOf: Int32Array;
}

/** The wire graph of a drawing (ADR 009 rules). */
export function wireGraph(drawing: {
  readonly parts: readonly Part[];
  readonly wires: readonly Wire[];
  readonly labels: readonly NetLabel[];
}): WireGraph {
  const { parts, wires, labels } = drawing;

  // Joints: where things may meet (wire ends and labels, ADR 009). A wire joins a point only at
  // its own ends or where a label sits on it: its bends, and the points it only passes over
  // (another wire's end, a pin), are private to it (rule 1, amended Day 22).
  const joints = new Set<string>();
  for (const wire of wires) {
    const first = wire.points[0];
    const last = wire.points[wire.points.length - 1];
    if (first) joints.add(key(first[0], first[1]));
    if (last) joints.add(key(last[0], last[1]));
  }
  const labelPoints = new Set(labels.map((label) => key(label.x, label.y)));
  for (const k of labelPoints) joints.add(k);

  // Vertices: a wire's ends and label points are shared; any other point is private to its wire.
  const index = new Map<string, number>();
  const points: [number, number][] = [];
  const vertex = (x: number, y: number, owner = -1, end = false) => {
    const shared = key(x, y);
    const k = end || owner < 0 || labelPoints.has(shared) ? shared : `${shared}#${owner}`;
    let v = index.get(k);
    if (v === undefined) {
      v = points.length;
      points.push([x, y]);
      index.set(k, v);
    }
    return v;
  };

  // Points that split a segment: labels on it (a wire passing over another wire's end is not cut).
  const cutsOnRow = new Map<number, number[]>();
  const cutsOnCol = new Map<number, number[]>();
  for (const k of labelPoints) {
    const [x, y] = k.split(",").map(Number) as [number, number];
    (cutsOnRow.get(y) ?? cutsOnRow.set(y, []).get(y))?.push(x);
    (cutsOnCol.get(x) ?? cutsOnCol.set(x, []).get(x))?.push(y);
  }
  for (const list of [...cutsOnRow.values(), ...cutsOnCol.values()]) list.sort((a, b) => a - b);
  /** Sorted cuts strictly between lo and hi (binary search). */
  const between = (list: readonly number[] | undefined, lo: number, hi: number) => {
    if (!list) return [];
    let first = 0;
    let last = list.length;
    while (first < last) {
      const mid = (first + last) >> 1;
      if ((list[mid] as number) <= lo) first = mid + 1;
      else last = mid;
    }
    const out: number[] = [];
    for (let i = first; i < list.length && (list[i] as number) < hi; i++)
      out.push(list[i] as number);
    return out;
  };

  // Edges: drawn pieces and virtual links (labels, ground).
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  const pieceOf: number[] = [];
  const pieces: WirePiece[] = [];
  const addEdge = (a: number, b: number, piece: WirePiece | null) => {
    if (a === b) return;
    edgeA.push(a);
    edgeB.push(b);
    pieceOf.push(piece ? pieces.push(piece) - 1 : -1);
  };
  wires.forEach((wire, w) => {
    const lastIndex = wire.points.length - 1;
    for (let i = 1; i < wire.points.length; i++) {
      const [x1, y1] = wire.points[i - 1] as WirePoint;
      const [x2, y2] = wire.points[i] as WirePoint;
      const horizontal = y1 === y2;
      const from = horizontal ? x1 : y1;
      const to = horizontal ? x2 : y2;
      const inside = between(
        horizontal ? cutsOnRow.get(y1) : cutsOnCol.get(x1),
        Math.min(from, to),
        Math.max(from, to),
      );
      if (from > to) inside.reverse();
      const stops = [from, ...inside, to];
      for (let s = 1; s < stops.length; s++) {
        const c1 = stops[s - 1] as number;
        const c2 = stops[s] as number;
        const [ax, ay, bx, by] = horizontal ? [c1, y1, c2, y1] : [x1, c1, x1, c2];
        const startsWire = i === 1 && s === 1;
        const endsWire = i === lastIndex && s === stops.length - 1;
        addEdge(vertex(ax, ay, w, startsWire), vertex(bx, by, w, endsWire), {
          x1: ax,
          y1: ay,
          x2: bx,
          y2: by,
        });
      }
    }
  });

  // Label points are vertices even with no wire through them (a label on a pin).
  for (const label of labels) vertex(label.x, label.y);

  // Where current enters or leaves the wires: pins at a joint (a wire end or label lands on them).
  const pins: { key: string; vertex: number }[] = [];
  const groundVertices: number[] = [];
  const groundParts = new Set(
    parts.filter((p) => partFor(p.type)?.role === "ground").map((p) => p.id),
  );
  for (const pin of placedPinsOf(parts)) {
    const k = key(pin.x, pin.y);
    const v = joints.has(k) ? index.get(k) : undefined;
    if (v === undefined) continue;
    if (groundParts.has(pin.part)) groundVertices.push(v);
    else pins.push({ key: pinKey(pin.part, pin.pin), vertex: v });
  }
  // Net labels: same name = one node; GND / 0 labels join the ground symbols.
  const byName = new Map<string, number[]>();
  for (const label of labels) {
    const v = index.get(key(label.x, label.y)) as number;
    if (isGroundLabel(label.name)) groundVertices.push(v);
    else (byName.get(label.name) ?? byName.set(label.name, []).get(label.name))?.push(v);
  }
  for (const group of [...byName.values(), groundVertices]) {
    for (let i = 1; i < group.length; i++) addEdge(group[0] as number, group[i] as number, null);
  }

  // Spanning forest by breadth-first search, drawn pieces first (a loop is cut at a wire rather
  // than at a label link).
  const n = points.length;
  const adjacency: number[][] = Array.from({ length: n }, () => []);
  const edgeCount = edgeA.length;
  for (const drawnFirst of [true, false]) {
    for (let e = 0; e < edgeCount; e++) {
      if ((pieceOf[e] as number) >= 0 !== drawnFirst) continue;
      adjacency[edgeA[e] as number]?.push(e);
      adjacency[edgeB[e] as number]?.push(e);
    }
  }
  const seen = new Uint8Array(n);
  const parentEdge = new Int32Array(n).fill(-1);
  const parentVertex = new Int32Array(n).fill(-1);
  const towardChild = new Int8Array(n);
  const visit: number[] = [];
  for (let root = 0; root < n; root++) {
    if (seen[root]) continue;
    seen[root] = 1;
    const start = visit.length;
    visit.push(root);
    for (let head = start; head < visit.length; head++) {
      const v = visit[head] as number;
      for (const e of adjacency[v] ?? []) {
        const a = edgeA[e] as number;
        const to = a === v ? (edgeB[e] as number) : a;
        if (seen[to]) continue;
        seen[to] = 1;
        parentEdge[to] = e;
        parentVertex[to] = v;
        towardChild[to] = a === v ? 1 : -1;
        visit.push(to);
      }
    }
  }
  const order = Int32Array.from(visit.filter((v) => parentEdge[v] !== -1).reverse());
  return {
    pieces,
    pins,
    vertexCount: n,
    order,
    parentEdge,
    parentVertex,
    towardChild,
    pieceOf: Int32Array.from(pieceOf),
  };
}

/**
 * Currents on a wire graph. `pinCurrents` maps `pinKey(part, pin)` to the current flowing INTO
 * that pin of the part (A); pins with no entry take none (floating or unknown parts).
 */
export function currentsOn(
  graph: WireGraph,
  pinCurrents: ReadonlyMap<string, number>,
): WireCurrent[] {
  // What each vertex takes out of the wires, then (leaves first) what each subtree takes: that is
  // the current its tree edge brings in from the parent.
  const taken = new Float64Array(graph.vertexCount);
  for (const pin of graph.pins) {
    const current = pinCurrents.get(pin.key);
    if (current !== undefined && Number.isFinite(current)) {
      taken[pin.vertex] = (taken[pin.vertex] ?? 0) + current;
    }
  }
  const flow = new Float64Array(graph.pieces.length);
  for (const v of graph.order) {
    const subtree = taken[v] as number;
    const parent = graph.parentVertex[v] as number;
    taken[parent] = (taken[parent] ?? 0) + subtree;
    const piece = graph.pieceOf[graph.parentEdge[v] as number] as number;
    if (piece >= 0) flow[piece] = (graph.towardChild[v] as number) * subtree;
  }
  return graph.pieces.map((p, i) => ({ ...p, current: (flow[i] as number) + 0 }));
}

/** Currents along the wires of a drawing (`wireGraph` then `currentsOn`). */
export function wireCurrents(
  drawing: {
    readonly parts: readonly Part[];
    readonly wires: readonly Wire[];
    readonly labels: readonly NetLabel[];
  },
  pinCurrents: ReadonlyMap<string, number>,
): WireCurrent[] {
  return currentsOn(wireGraph(drawing), pinCurrents);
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
