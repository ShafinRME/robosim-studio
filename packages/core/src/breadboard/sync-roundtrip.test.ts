/**
 * Day 26 "done when": round-trip tests pass (ADR 022). Random circuits are edited in either view
 * through the real project edits; following the ratsnest to the end must leave both views
 * describing one and the same circuit, and every edit (fix, delete, undo, save–load) must keep the
 * views and the netlist consistent.
 */
import { describe, expect, it } from "vitest";
import { readArchive, writeArchive } from "../archive";
import { buildNetlist } from "../circuit/netlist";
import { applyEdit, emptyHistory, undo, type History } from "../history";
import { createProject, type Part, type Project } from "../project";
import { projectEdits, ProjectEditError } from "../project-store";
import { connectivityOf } from "../schematic/connectivity";
import { ROW_Y } from "./board";
import { boardPinsOf } from "./footprints";
import { SyncFixError, jumperForLine, viewSync, wireForLine } from "./sync";

const P = 100;

/** Small seeded generator (mulberry32): every run tests the same circuits. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (part: string, pin: string) => `${part}\u0000${pin}`;

/** Pin → node of a netlist, as a partition: each pin's node renamed to the first pin in it. */
function partition(nodes: ReadonlyMap<string, number>, only?: ReadonlySet<string>) {
  const first = new Map<number, string>();
  const out = new Map<string, string>();
  for (const k of [...nodes.keys()].sort()) {
    if (only && !only.has(k)) continue;
    const n = nodes.get(k) as number;
    if (!first.has(n)) first.set(n, k);
    out.set(k, first.get(n) as string);
  }
  return out;
}

function nodesOf(project: Pick<Project, "parts" | "wires" | "labels" | "breadboard">) {
  const netlist = buildNetlist(connectivityOf(project).input);
  const nodes = new Map<string, number>();
  for (const net of netlist.nets) for (const p of net.pins) nodes.set(key(p.part, p.pin), net.node);
  return nodes;
}
const withoutBoard = (project: Project): Project => ({
  ...project,
  parts: project.parts.map((p) => {
    const copy: Part = { ...p };
    delete copy.board;
    return copy;
  }),
});
/** Board-only connectivity: parts on the board, no schematic wires or labels. */
const boardOnly = (project: Project) =>
  ({ ...project, parts: project.parts.filter((p) => p.board), wires: [], labels: [] }) as Project;
const onBoardPins = (project: Project) =>
  new Set(
    project.parts
      .filter((p) => p.board)
      .flatMap((p) => boardPinsOf(p).map((q) => key(q.part, q.pin))),
  );

/**
 * A random circuit: resistors and LEDs, some on the board (lying along a row, never two leads in
 * one hole), some schematic wires and some jumpers, all made with the real edits.
 */
function randomProject(seed: number): Project {
  const r = rng(seed);
  let project = createProject({ name: `sync ${seed}`, now: new Date("2026-12-13T00:00:00Z") });
  const apply = (edit: ReturnType<typeof projectEdits.addPart>) => {
    try {
      project = applyEdit(project, emptyHistory(), edit).state;
      return true;
    } catch (error) {
      if (error instanceof ProjectEditError || error instanceof SyncFixError) return false;
      throw error;
    }
  };
  const used = new Set<string>();
  const count = 3 + Math.floor(r() * 6);
  const rows = Object.values(ROW_Y);
  for (let i = 0; i < count; i++) {
    const type = r() < 0.7 ? "resistor" : "led";
    const span = type === "resistor" ? 4 : 1;
    const id = `p${i}`;
    const part: Part = {
      id,
      type,
      name: `${type === "resistor" ? "R" : "D"}${i + 1}`,
      x: (i % 4) * 1200,
      y: Math.floor(i / 4) * 1200,
      rotation: 0,
      flip: false,
      props: {},
    };
    if (r() < 0.8) {
      for (let tries = 0; tries < 20; tries++) {
        const column = 1 + Math.floor(r() * (30 - span));
        const y = rows[Math.floor(r() * rows.length)] as number;
        const holes = [`${(column + 1) * P},${y * P}`, `${(column + 1 + span) * P},${y * P}`];
        if (holes.some((h) => used.has(h))) continue;
        holes.forEach((h) => used.add(h));
        part.board = { x: (column + 1) * P, y: y * P, rotation: 0 };
        break;
      }
    }
    apply(projectEdits.addPart(part));
  }
  const pins = project.parts.flatMap((p) =>
    ["1", "2", "a", "k"].map((pin) => ({ part: p.id, pin })),
  );
  const real = pins.filter((ref) => {
    const part = project.parts.find((p) => p.id === ref.part);
    return part?.type === "resistor"
      ? ref.pin === "1" || ref.pin === "2"
      : ref.pin === "a" || ref.pin === "k";
  });
  const pick = () => real[Math.floor(r() * real.length)] as (typeof real)[number];
  const wires = Math.floor(r() * 5);
  for (let i = 0; i < wires; i++) {
    const a = pick();
    const b = pick();
    if (a.part === b.part && a.pin === b.pin) continue;
    try {
      apply(projectEdits.addWire(wireForLine(project, { a, b }, `w${i}`)));
    } catch (error) {
      if (!(error instanceof SyncFixError)) throw error;
    }
  }
  const jumpers = Math.floor(r() * 3);
  for (let i = 0; i < jumpers; i++) {
    const a = pick();
    const b = pick();
    try {
      apply(projectEdits.addJumper(jumperForLine(project, { a, b }, `j${i}`)));
    } catch (error) {
      if (!(error instanceof SyncFixError)) throw error;
    }
  }
  return project;
}

/** Follows the ratsnest: draws every to-draw wire and builds every to-build jumper (no conflicts). */
function syncAll(project: Project, history: History = emptyHistory()) {
  let state = project;
  let hist = history;
  let fixes = 0;
  for (let round = 0; round < 200; round++) {
    const s = viewSync(state);
    const line = s.toDraw.find((l) => !l.conflict) ?? s.toBuild[0];
    if (!line) break;
    const before = s.toDraw.length + s.toBuild.length;
    try {
      const edit = s.toDraw.includes(line)
        ? projectEdits.addWire(wireForLine(state, line, `fix-w${round}`))
        : projectEdits.addJumper(jumperForLine(state, line, `fix-j${round}`));
      const next = applyEdit(state, hist, edit);
      state = next.state;
      hist = next.history;
      fixes++;
      // Every fix makes progress.
      const after = viewSync(state);
      expect(after.toDraw.length + after.toBuild.length).toBeLessThan(before);
    } catch (error) {
      if (error instanceof SyncFixError || error instanceof ProjectEditError) break;
      throw error;
    }
  }
  return { state, history: hist, fixes };
}

describe("view sync round trip (ADR 022, Day 26 done-when)", () => {
  const seeds = Array.from({ length: 120 }, (_, i) => 1000 + i);

  it("following the ratsnest ends with one circuit: schematic nets = board nets on the board", () => {
    let synced = 0;
    for (const seed of seeds) {
      const { state } = syncAll(randomProject(seed));
      const s = viewSync(state);
      if (s.conflicts || s.toBuild.length || s.toDraw.length) continue; // a conflict or a full strip
      synced++;
      const only = onBoardPins(state);
      expect(partition(nodesOf(withoutBoard(state)), only), `seed ${seed}`).toEqual(
        partition(nodesOf(boardOnly(state)), only),
      );
    }
    // Most random circuits sync completely (the rest have a conflict the user must decide).
    expect(synced).toBeGreaterThan(seeds.length * 0.6);
  });

  it("after a full sync the breadboard adds nothing: the full netlist is the schematic's", () => {
    for (const seed of seeds.slice(0, 60)) {
      const { state } = syncAll(randomProject(seed));
      const s = viewSync(state);
      if (s.conflicts || s.toBuild.length || s.toDraw.length) continue;
      expect(partition(nodesOf(state)), `seed ${seed}`).toEqual(
        partition(nodesOf(withoutBoard(state))),
      );
    }
  });

  it("undoing every fix gives back the first ratsnest exactly", () => {
    for (const seed of seeds.slice(0, 40)) {
      const start = randomProject(seed);
      const first = viewSync(start);
      const run = syncAll(start);
      let { state, history } = run;
      for (let i = 0; i < run.fixes; i++) ({ state, history } = undo(state, history));
      expect(viewSync(state), `seed ${seed}`).toEqual(first);
    }
  });

  it("saving and loading (.rsim) keeps the ratsnest and the netlist", () => {
    for (const seed of seeds.slice(0, 40)) {
      const project = randomProject(seed);
      const read = readArchive(writeArchive(project));
      if (!read.ok) throw new Error(`seed ${seed}: archive did not load`);
      expect(viewSync(read.project), `seed ${seed}`).toEqual(viewSync(project));
      expect(partition(nodesOf(read.project))).toEqual(partition(nodesOf(project)));
    }
  });

  it("deleting a part from either view removes it from both and from every ratsnest line", () => {
    for (const seed of seeds.slice(0, 40)) {
      const project = randomProject(seed);
      const victim = project.parts.find((p) => p.board) ?? project.parts[0];
      if (!victim) continue;
      const after = applyEdit(project, emptyHistory(), projectEdits.removeParts([victim.id])).state;
      expect(after.parts.some((p) => p.id === victim.id)).toBe(false);
      const s = viewSync(after);
      const refs = [...s.toBuild, ...s.toDraw].flatMap((l) => [l.a.part, l.b.part]);
      expect(refs, `seed ${seed}`).not.toContain(victim.id);
      expect([...nodesOf(after).keys()].some((k) => k.startsWith(`${victim.id}\u0000`))).toBe(
        false,
      );
    }
  });

  it("removing a part from the breadboard keeps it in the schematic; its wires are still there", () => {
    for (const seed of seeds.slice(0, 40)) {
      const project = randomProject(seed);
      const victim = project.parts.find((p) => p.board);
      if (!victim) continue;
      const after = applyEdit(
        project,
        emptyHistory(),
        projectEdits.takeOffBoard([victim.id]),
      ).state;
      const kept = after.parts.find((p) => p.id === victim.id);
      expect(kept, `seed ${seed}`).toBeDefined();
      expect(kept?.board).toBeUndefined();
      expect(after.wires).toEqual(project.wires);
    }
  });

  it("changing a value in one view is the same part in the other (one part, ADR 022 §1)", () => {
    const project = randomProject(7);
    const r = project.parts.find((p) => p.type === "resistor" && p.board);
    if (!r) throw new Error("no resistor on the board");
    const after = applyEdit(
      project,
      emptyHistory(),
      projectEdits.setPartProp(r.id, "resistance", 4700),
    ).state;
    const same = after.parts.find((p) => p.id === r.id);
    expect(same?.props.resistance).toBe(4700);
    expect(same?.board).toEqual(r.board);
    expect(viewSync(after)).toEqual(viewSync(project));
  });
});
