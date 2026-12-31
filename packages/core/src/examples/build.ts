/**
 * Builds a project from a compact spec (ADR 026 §1): parts at fixed points (mils) and wires drawn
 * from pin to pin. Used by the example gallery and by the browser tests' circuits, so both go
 * through the real file loader.
 */
import {
  createProject,
  loadProject,
  type Breadboard,
  type PartValue,
  type Project,
} from "../project";
import { placedPinsOf } from "../schematic/connectivity";
import type { BlockProgram } from "../blocks/program";
import type { SketchFile } from "../mcu/sketch";

export interface PlacedPartSpec {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly rotation?: 0 | 90 | 180 | 270;
  /** Mirrored left-right (before the rotation). */
  readonly flip?: boolean;
  readonly props?: Readonly<Record<string, PartValue>>;
  /** On the breadboard (ADR 021): footprint origin (mils, 100-mil pitch) and rotation. */
  readonly board?: { x: number; y: number; rotation: 0 | 90 | 180 | 270 };
}

/**
 * A wire from one pin ("Q1.b", by part name) to another, or to a point already on a wire: "hv"
 * goes across first, "vh" down first; or give the corner points yourself.
 */
export type PlacedWireSpec = readonly [
  from: string,
  to: string | readonly [number, number],
  route?: "hv" | "vh" | readonly (readonly [number, number])[],
];

export interface NetLabelSpec {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

export interface BuildOptions {
  readonly id?: string;
  readonly now?: Date;
  readonly labels?: readonly NetLabelSpec[];
  readonly breadboard?: Breadboard;
  readonly notes?: string;
  /** Arduino sketches (ADR 032): a board's sketch, shown in the Code panel. */
  readonly sketches?: readonly {
    readonly part: string;
    readonly files: readonly SketchFile[];
    readonly blocks?: BlockProgram;
  }[];
}

export function buildProject(
  name: string,
  parts: readonly PlacedPartSpec[],
  wires: readonly PlacedWireSpec[],
  options: BuildOptions = {},
): Project {
  const base = createProject({
    name,
    now: options.now ?? new Date("2026-12-31T00:00:00Z"),
    ...(options.id ? { id: options.id } : {}),
  });
  const placed = parts.map((p) => ({
    id: p.id,
    type: p.type,
    name: p.name,
    x: p.x,
    y: p.y,
    rotation: p.rotation ?? 0,
    flip: p.flip ?? false,
    props: { ...p.props },
    ...(p.board ? { board: p.board } : {}),
  }));
  const pins = placedPinsOf(placed);
  const pin = (ref: string): [number, number] => {
    const [partName, pinId] = ref.split(".");
    const part = placed.find((p) => p.name === partName);
    const found = pins.find((q) => q.part === part?.id && q.pin === pinId);
    if (!found) throw new Error(`no pin ${ref}`);
    return [found.x, found.y];
  };
  const point = (ref: string | readonly [number, number]): [number, number] =>
    typeof ref === "string" ? pin(ref) : [ref[0], ref[1]];
  const drawn = wires.map(([from, to, route = "hv"], i) => {
    const a = point(from);
    const b = point(to);
    const corners: readonly (readonly [number, number])[] =
      route === "hv" ? [[b[0], a[1]]] : route === "vh" ? [[a[0], b[1]]] : route;
    const path: [number, number][] = [];
    for (const p of [a, ...corners, b]) {
      const last = path[path.length - 1];
      if (last && last[0] === p[0] && last[1] === p[1]) continue;
      path.push([p[0], p[1]]);
    }
    return { id: `w${i + 1}`, points: path };
  });
  // T-joints are written as "a wire end on another wire's middle" (format v3). Loading them as v3
  // runs the real migration, which cuts those wires so the joints stay (ADR 009, amended Day 22).
  const loaded = loadProject({
    ...base,
    version: 3,
    parts: placed,
    wires: drawn,
    labels: (options.labels ?? []).map((l) => ({ ...l, rotation: 0 })),
    ...(options.breadboard ? { breadboard: options.breadboard } : {}),
    ...(options.notes ? { notes: options.notes } : {}),
    ...(options.sketches ? { sketches: options.sketches } : {}),
  });
  if (!loaded.ok) throw new Error(`bad circuit "${name}": ${loaded.issues.join("; ")}`);
  return loaded.project;
}
