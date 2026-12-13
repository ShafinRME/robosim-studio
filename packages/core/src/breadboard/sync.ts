/**
 * View sync (ADR 022): compare the schematic's connections with the breadboard's for the parts that
 * are on the board, and show the difference as ratsnest lines (Fritzing / KiCad style):
 *  - to build (drawn on the breadboard): one net in the schematic, not yet joined on the board;
 *  - to draw (drawn on the schematic): joined on the board, not (yet) in the schematic; a conflict
 *    when the board joins two nets that the schematic already wires to other things.
 * Plus the fixes: a jumper for a to-build line, a wire for a to-draw line.
 */
import { buildNetlist, NetlistError, type CircuitInput, type PinRef } from "../circuit/netlist";
import type { Breadboard, Jumper, NetLabel, Part, Wire, WirePoint } from "../project";
import { connectivityOf, placedPinsOf } from "../schematic/connectivity";
import { routeL, type Posture } from "../schematic/wires";
import { breadboardOf, holeIndex, holesOf, holeAt, type Hole } from "./board";
import { breadboardConnectivity } from "./connectivity";
import { footprintFor } from "./footprints";

export interface RatsnestLine {
  readonly a: PinRef;
  readonly b: PinRef;
  /** Ends in the coordinates of the view that draws the line (world mils). */
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  /** To draw only: the board joins two nets the schematic already wires elsewhere. */
  readonly conflict: boolean;
  /** Net names: to build → [the schematic net]; to draw → the two schematic nets. */
  readonly nets: readonly string[];
}

export interface ViewSync {
  /** Drawn on the breadboard: connected in the schematic, not yet on the board. */
  readonly toBuild: readonly RatsnestLine[];
  /** Drawn on the schematic: connected on the board, not in the schematic. */
  readonly toDraw: readonly RatsnestLine[];
  /** Parts not on the breadboard that are wired to something in the schematic. */
  readonly wiredOffBoard: readonly string[];
  /** Number of to-draw lines that are conflicts. */
  readonly conflicts: number;
}

const EMPTY: ViewSync = { toBuild: [], toDraw: [], wiredOffBoard: [], conflicts: 0 };
const key = (part: string, pin: string) => `${part}\u0000${pin}`;

interface SyncProject {
  readonly parts: readonly Part[];
  readonly wires: readonly Wire[];
  readonly labels: readonly NetLabel[];
  readonly breadboard?: Breadboard;
}

/** pin key → node, and node → net name, of a circuit input (null when it is not a valid circuit). */
function nodesOf(input: CircuitInput) {
  try {
    const netlist = buildNetlist(input);
    const node = new Map<string, number>();
    const size = new Map<number, number>();
    for (const net of netlist.nets) {
      size.set(net.node, net.pins.length);
      for (const p of net.pins) node.set(key(p.part, p.pin), net.node);
    }
    return { node, size, name: (n: number) => netlist.nets[n]?.name ?? `N${n}` };
  } catch (error) {
    if (error instanceof NetlistError) return null;
    throw error;
  }
}

interface Pt {
  readonly ref: PinRef;
  readonly x: number;
  readonly y: number;
}

/**
 * Lines that join `groups` (each a set of pins already connected) into one: a minimum spanning tree
 * over the groups, each edge the closest pin pair (Kruskal).
 */
function spanning(groups: readonly (readonly Pt[])[]): [Pt, Pt][] {
  const edges: { d: number; i: number; j: number; a: Pt; b: Pt }[] = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      let best: { d: number; a: Pt; b: Pt } | null = null;
      for (const a of groups[i] as readonly Pt[]) {
        for (const b of groups[j] as readonly Pt[]) {
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (!best || d < best.d) best = { d, a, b };
        }
      }
      if (best) edges.push({ ...best, i, j });
    }
  }
  edges.sort((p, q) => p.d - q.d || p.i - q.i || p.j - q.j);
  const parent = groups.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i] as number] as number;
    return i;
  };
  const out: [Pt, Pt][] = [];
  for (const e of edges) {
    const ri = find(e.i);
    const rj = find(e.j);
    if (ri === rj) continue;
    parent[Math.max(ri, rj)] = Math.min(ri, rj);
    out.push([e.a, e.b]);
    if (out.length === groups.length - 1) break;
  }
  return out;
}

/**
 * For each net of `same` (pins → node), the lines that would join its pins' `other` groups,
 * drawn at `at`.
 */
function differences(
  pins: readonly PinRef[],
  same: ReadonlyMap<string, number>,
  other: ReadonlyMap<string, number>,
  at: ReadonlyMap<string, { x: number; y: number }>,
): [Pt, Pt][] {
  const byNet = new Map<number, Map<number, Pt[]>>();
  for (const ref of pins) {
    const k = key(ref.part, ref.pin);
    const s = same.get(k);
    const o = other.get(k);
    const p = at.get(k);
    if (s === undefined || o === undefined || !p) continue;
    const groups = byNet.get(s) ?? new Map<number, Pt[]>();
    groups.set(o, [...(groups.get(o) ?? []), { ref, x: p.x, y: p.y }]);
    byNet.set(s, groups);
  }
  const out: [Pt, Pt][] = [];
  for (const [, groups] of [...byNet].sort((p, q) => p[0] - q[0])) {
    if (groups.size < 2) continue;
    out.push(...spanning([...groups].sort((p, q) => p[0] - q[0]).map(([, g]) => g)));
  }
  return out;
}

/** The ratsnest of a project (ADR 022 §2–3). */
export function viewSync(project: SyncProject): ViewSync {
  const { parts } = project;
  const onBoard = parts.filter((p) => p.board && footprintFor(p.type));
  // The schematic alone: without board placements, connectivityOf adds no strips (ADR 021 §1).
  const drawnOnly = parts.map((p) => (p.board ? { ...p, board: undefined } : p));
  const schematic = connectivityOf({
    parts: drawnOnly as Part[],
    wires: project.wires,
    labels: project.labels,
  }).input;
  const s = nodesOf(schematic);
  if (!s) return EMPTY;
  /** A schematic net that is wired to something: two or more pins, or ground. */
  const wired = (node: number | undefined) =>
    node !== undefined && (node === 0 || (s.size.get(node) ?? 0) >= 2);

  const wiredOffBoard = parts
    .filter(
      (p) =>
        !p.board &&
        footprintFor(p.type) &&
        schematic.parts
          .find((c) => c.id === p.id)
          ?.pins.some((pin) => wired(s.node.get(key(p.id, pin)))),
    )
    .map((p) => p.id);
  if (!onBoard.length) return { ...EMPTY, wiredOffBoard };

  const known = new Set(schematic.parts.map((p) => p.id));
  const onBoardIds = new Set(onBoard.map((p) => p.id));
  const board = breadboardConnectivity(onBoard, breadboardOf(project));
  const b = nodesOf({
    parts: schematic.parts.filter((p) => onBoardIds.has(p.id)),
    connections: board.connections
      .filter(([x, y]) => known.has(x.part) && known.has(y.part))
      .map(([x, y]): [PinRef, PinRef] => [x, y]),
    labels: [],
  });
  if (!b) return { ...EMPTY, wiredOffBoard };
  // Board node of every on-board pin, restricted to the parts the schematic knows.
  const boardNode = new Map<string, number>();
  const schematicNode = new Map<string, number>();
  const pins: PinRef[] = [];
  for (const part of schematic.parts) {
    if (!onBoardIds.has(part.id)) continue;
    for (const pin of part.pins) {
      const k = key(part.id, pin);
      const bn = b.node.get(k);
      const sn = s.node.get(k);
      if (bn === undefined || sn === undefined) continue;
      boardNode.set(k, bn);
      schematicNode.set(k, sn);
      pins.push({ part: part.id, pin });
    }
  }
  const boardAt = new Map(board.pins.map((p) => [key(p.part, p.pin), p]));
  const schematicAt = new Map(placedPinsOf(onBoard).map((p) => [key(p.part, p.pin), p]));

  const toBuild = differences(pins, schematicNode, boardNode, boardAt).map(
    ([p, q]): RatsnestLine => ({
      a: p.ref,
      b: q.ref,
      from: [p.x, p.y],
      to: [q.x, q.y],
      conflict: false,
      nets: [s.name(schematicNode.get(key(p.ref.part, p.ref.pin)) as number)],
    }),
  );
  let conflicts = 0;
  const toDraw = differences(pins, boardNode, schematicNode, schematicAt).map(
    ([p, q]): RatsnestLine => {
      const na = schematicNode.get(key(p.ref.part, p.ref.pin));
      const nb = schematicNode.get(key(q.ref.part, q.ref.pin));
      const conflict = wired(na) && wired(nb);
      if (conflict) conflicts++;
      return {
        a: p.ref,
        b: q.ref,
        from: [p.x, p.y],
        to: [q.x, q.y],
        conflict,
        nets: [s.name(na as number), s.name(nb as number)],
      };
    },
  );
  return { toBuild, toDraw, wiredOffBoard, conflicts };
}

// ─── Fixes (ADR 022 §4) ─────────────────────────────────────────────────────────────────────────

export class SyncFixError extends Error {
  override name = "SyncFixError";
}

const nameOf = (parts: readonly Part[], ref: PinRef) =>
  `${parts.find((p) => p.id === ref.part)?.name ?? ref.part} pin ${ref.pin}`;

/**
 * The jumper that builds a to-build line: from a free hole of one pin's strip to a free hole of the
 * other's, the closest pair. Throws `SyncFixError` with what to do when there is none.
 */
export function jumperForLine(
  project: Pick<SyncProject, "parts" | "breadboard">,
  line: Pick<RatsnestLine, "a" | "b">,
  id: string,
  color: Jumper["color"] = "orange",
): Jumper {
  const breadboard = breadboardOf(project);
  const onBoard = project.parts.filter((p) => p.board);
  const c = breadboardConnectivity(onBoard, breadboard);
  const holeOf = (ref: PinRef) => {
    const hole = c.pinHoles.get(key(ref.part, ref.pin));
    if (!hole)
      throw new SyncFixError(
        `${nameOf(project.parts, ref)} is not in a hole: move it onto the board first`,
      );
    return hole;
  };
  const ha = holeOf(line.a);
  const hb = holeOf(line.b);
  if (c.groupOfStrip(ha.strip) === c.groupOfStrip(hb.strip))
    throw new SyncFixError(
      `${nameOf(project.parts, line.a)} and ${nameOf(project.parts, line.b)} are already connected on the breadboard`,
    );
  const used = new Set<string>(c.occupied.keys());
  for (const j of breadboard.jumpers) {
    used.add(`${j.a[0]},${j.a[1]}`);
    used.add(`${j.b[0]},${j.b[1]}`);
  }
  const index = holeIndex(breadboard.boards);
  const all = breadboard.boards
    .flatMap(holesOf)
    .filter((h) => holeAt(index, h.x, h.y)?.board === h.board);
  const free = (strip: string) =>
    all.filter((h) => h.strip === strip && !used.has(`${h.x},${h.y}`));
  const fa = free(ha.strip);
  const fb = free(hb.strip);
  const full = (h: Hole, ref: PinRef) =>
    new SyncFixError(`No free hole left in the strip of ${nameOf(project.parts, ref)} (${h.name})`);
  if (!fa.length) throw full(ha, line.a);
  if (!fb.length) throw full(hb, line.b);
  let best: { d: number; p: Hole; q: Hole } | null = null;
  for (const p of fa) {
    for (const q of fb) {
      // Prefer short jumpers that start near the pins themselves.
      const d =
        Math.hypot(p.x - q.x, p.y - q.y) +
        0.25 * (Math.hypot(p.x - ha.x, p.y - ha.y) + Math.hypot(q.x - hb.x, q.y - hb.y));
      if (!best || d < best.d) best = { d, p, q };
    }
  }
  const { p, q } = best as { p: Hole; q: Hole };
  return { id, a: [p.x, p.y], b: [q.x, q.y], color };
}

/** True when the point is on the wire but not one of its two ends. */
function passesOver(points: readonly WirePoint[], [x, y]: WirePoint) {
  const first = points[0];
  const last = points[points.length - 1];
  if ((first && first[0] === x && first[1] === y) || (last && last[0] === x && last[1] === y))
    return false;
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1] as WirePoint;
    const [x2, y2] = points[i] as WirePoint;
    if (
      x >= Math.min(x1, x2) &&
      x <= Math.max(x1, x2) &&
      y >= Math.min(y1, y2) &&
      y <= Math.max(y1, y2) &&
      (x1 === x2 || y1 === y2)
    )
      return true;
  }
  return false;
}

/** Points of a segment strictly between its ends that are pin points. */
function pinsOnPath(points: readonly WirePoint[], pinPoints: ReadonlySet<string>) {
  let n = 0;
  for (const k of pinPoints) {
    const [x, y] = k.split(",").map(Number) as [number, number];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i - 1] as WirePoint;
      const [x2, y2] = points[i] as WirePoint;
      const onH = y1 === y2 && y === y1 && x > Math.min(x1, x2) && x < Math.max(x1, x2);
      const onV = x1 === x2 && x === x1 && y > Math.min(y1, y2) && y < Math.max(y1, y2);
      const corner = i < points.length - 1 && x === x2 && y === y2;
      if (onH || onV || corner) n++;
    }
  }
  return n;
}

/** The schematic wire that draws a to-draw line: pin to pin with one corner (ADR 022 §4). */
export function wireForLine(
  project: Pick<SyncProject, "parts"> & { readonly wires?: readonly Wire[] },
  line: Pick<RatsnestLine, "a" | "b">,
  id: string,
): Wire {
  const placed = placedPinsOf(project.parts);
  const at = (ref: PinRef): WirePoint => {
    const p = placed.find((q) => q.part === ref.part && q.pin === ref.pin);
    if (!p) throw new SyncFixError(`${nameOf(project.parts, ref)} has no place in the schematic`);
    return [p.x, p.y];
  };
  const a = at(line.a);
  const b = at(line.b);
  if (a[0] === b[0] && a[1] === b[1])
    throw new SyncFixError("These pins are at the same point already");
  // A wire that passes over a pin does not touch it (ADR 009 rule 1); ending a new wire there would
  // cut that wire and join its net without the user seeing it. Refuse instead.
  for (const [ref, point] of [
    [line.a, a],
    [line.b, b],
  ] as const) {
    const over = (project.wires ?? []).find((w) => passesOver(w.points, point));
    if (over)
      throw new SyncFixError(
        `A wire passes over ${nameOf(project.parts, ref)} without touching it: move the part or that wire first`,
      );
  }
  const pinPoints = new Set(placed.map((p) => `${p.x},${p.y}`));
  pinPoints.delete(`${a[0]},${a[1]}`);
  pinPoints.delete(`${b[0]},${b[1]}`);
  const postures: Posture[] = ["horizontal-first", "vertical-first"];
  const routes = postures.map((posture) => routeL(a, b, posture));
  const scores = routes.map((r) => pinsOnPath(r, pinPoints));
  const points = (scores[1] as number) < (scores[0] as number) ? routes[1] : routes[0];
  return { id, points: points as WirePoint[] };
}

// ─── Cross-probing (ADR 022 §6) ─────────────────────────────────────────────────────────────────

export interface ProbedNet {
  /** The net's name in the full netlist (both views joined). */
  readonly name: string;
  /** `part\0pin` of every pin on the net. */
  readonly pins: ReadonlySet<string>;
}

/**
 * The net a schematic wire or label, or a breadboard jumper, belongs to, in the full netlist (both
 * views joined), so the other view can light it up. Null for an unknown id or a loose conductor
 * that reaches no pin.
 */
export function probeNet(project: SyncProject, id: string): ProbedNet | null {
  const full = connectivityOf(project);
  const nodes = nodesOf(full.input);
  if (!nodes) return null;
  let pin: PinRef | undefined;
  const group = full.groupOf.get(id);
  if (group !== undefined) pin = full.groupPin.get(group);
  else {
    const breadboard = breadboardOf(project);
    const jumper = breadboard.jumpers.find((j) => j.id === id);
    if (!jumper) return null;
    const board = breadboardConnectivity(
      project.parts.filter((p) => p.board),
      breadboard,
    );
    const hole = holeAt(holeIndex(breadboard.boards), jumper.a[0], jumper.a[1]);
    if (!hole) return null;
    const target = board.groupOfStrip(hole.strip);
    for (const [k, h] of board.pinHoles) {
      if (board.groupOfStrip(h.strip) !== target) continue;
      const [part = "", p = ""] = k.split("\u0000");
      pin = { part, pin: p };
      break;
    }
  }
  if (!pin) return null;
  const node = nodes.node.get(key(pin.part, pin.pin));
  if (node === undefined) return null;
  const pins = new Set<string>();
  for (const [k, n] of nodes.node) if (n === node) pins.add(k);
  return { name: nodes.name(node), pins };
}

/**
 * The name of each pin's net in the full netlist (schematic and breadboard together), keyed
 * `part\u0000pin` — what the pin tooltip shows (ADR 023 §1). Empty while the netlist cannot be built.
 */
export function pinNets(project: SyncProject): ReadonlyMap<string, string> {
  const nodes = nodesOf(connectivityOf(project).input);
  const out = new Map<string, string>();
  if (!nodes) return out;
  for (const [pin, node] of nodes.node) out.set(pin, nodes.name(node));
  return out;
}
