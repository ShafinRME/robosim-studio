/**
 * Project store and edits (ADR 004).
 *
 * The store is a framework-free Zustand store: the web app subscribes to it, tests and Web Workers
 * can use it directly. Every change to the project goes through a named edit, so it can be undone.
 * Edit helpers check their input and throw `ProjectEditError` for values the project format does
 * not allow; an edit on a part that does not exist simply changes nothing.
 */
import type { Draft } from "immer";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  applyEdit,
  emptyHistory,
  redo as redoHistory,
  undo as undoHistory,
  MAX_HISTORY,
  type Edit,
  type History,
} from "./history";
import {
  MAX_NAME_CHARS,
  MAX_NOTES_CHARS,
  MAX_CONTROL_OFFSET,
  MAX_PART_PROPS,
  MAX_PROJECT_LABELS,
  MAX_PROJECT_PARTS,
  MAX_PROJECT_WIRES,
  WIRE_GRID,
  BREADBOARD_PITCH,
  MAX_JUMPERS,
  boardPlacementSchema,
  jumperSchema,
  type Jumper,
  type JumperColor,
  coordinateSchema,
  netLabelSchema,
  type BoardPlacement,
  partSchema,
  propKeySchema,
  propValueSchema,
  WIRE_COLORS,
  wireSchema,
  type NetLabel,
  type Part,
  type PartValue,
  type Project,
  type Wire,
  type WireColor,
  type WirePoint,
} from "./project";
import { pinKey, placedPinsOf } from "./schematic/connectivity";
import { DEFAULT_BREADBOARD } from "./breadboard/board";
import { footprintFor, rotateOffset } from "./breadboard/footprints";
import { rubberBandWire, type PointMover } from "./schematic/rubber-band";
import { simplifyWire, splitWireAt } from "./schematic/wires";
import { blockProgramProblem, type BlockProgram } from "./blocks/program";
import {
  MAX_SKETCHES,
  MAX_SKETCH_FILES,
  MAX_SKETCH_FILE_CHARS,
  MAX_SKETCH_TOTAL_CHARS,
  PYTHON_MAIN,
  createPython,
  createBlockSketch,
  createSketch,
  isPythonName,
  isPythonSketch,
  newFileText,
  sketchBuildSchema,
  sketchNameProblem,
  sketchOf,
  type Sketch,
  type SketchBuild,
} from "./mcu/sketch";

const pointKey = (x: number, y: number) => `${x},${y}`;

/**
 * Runs `change`, which moves the parts in `movedParts` (any way) and the wires / labels in `rigid`
 * by `delta`, then rubber-bands (ADR 009): every other wire whose END sat on a moved pin or on a
 * rigidly moved wire follows it, and free labels on such points move too. A point that is also an
 * unmoved part's pin stays put. All in the same draft, so it is one undo step.
 */
function withRubberBand(
  draft: Draft<Project>,
  movedParts: ReadonlySet<string>,
  rigid: ReadonlySet<string>,
  delta: Point | null,
  change: () => void,
): void {
  const moving = draft.parts.filter((p) => movedParts.has(p.id));
  const rigidWires =
    delta && rigid.size
      ? draft.wires
          .filter((w) => rigid.has(w.id))
          .map((w) => w.points.map(([x, y]): WirePoint => [x, y]))
      : [];
  if (moving.length === 0 && rigidWires.length === 0) return change();
  const oldPins = placedPinsOf(moving);
  const fixed = new Set(
    placedPinsOf(draft.parts.filter((p) => !movedParts.has(p.id))).map((p) => pointKey(p.x, p.y)),
  );
  change();
  const newPins = new Map(placedPinsOf(moving).map((p) => [pinKey(p.part, p.pin), p]));
  const anchors = new Map<string, WirePoint>();
  for (const p of oldPins) {
    const to = newPins.get(pinKey(p.part, p.pin));
    const k = pointKey(p.x, p.y);
    if (to && !anchors.has(k)) anchors.set(k, [to.x, to.y]);
  }
  const move: PointMover = ([x, y]) => {
    const k = pointKey(x, y);
    if (fixed.has(k)) return null;
    const anchor = anchors.get(k);
    if (anchor) return anchor;
    // Wires join only at their ends: a wire ending where a moved wire ends follows it.
    if (delta && rigidWires.some((points) => isEnd(points, x, y))) {
      return [x + delta.x, y + delta.y];
    }
    return null;
  };
  const kept = draft.wires.filter((wire) => {
    if (rigid.has(wire.id)) return true;
    const points = rubberBandWire(wire.points, move);
    if (points === null) return false;
    if (points !== wire.points)
      wire.points = checkWire({ id: wire.id, points: [...points] }).points;
    return true;
  });
  if (kept.length !== draft.wires.length) draft.wires = kept;
  for (const label of draft.labels) {
    if (rigid.has(label.id)) continue;
    const to = move([label.x, label.y]);
    if (to) [label.x, label.y] = to;
  }
}

/** Any id in the project (part, wire or label) is free: ids are unique across all three. */
function idTaken(draft: Draft<Project>, id: string): boolean {
  return (
    draft.parts.some((p) => p.id === id) ||
    draft.wires.some((w) => w.id === id) ||
    draft.labels.some((l) => l.id === id) ||
    (draft.breadboard?.boards.some((b) => b.id === id) ?? false) ||
    (draft.breadboard?.jumpers.some((j) => j.id === id) ?? false)
  );
}

/** The breadboard is written into the project at its first edit (ADR 021 §2). */
function ensureBreadboard(draft: Draft<Project>): void {
  if (draft.breadboard) return;
  for (const board of DEFAULT_BREADBOARD.boards) {
    if (idTaken(draft, board.id)) throw new ProjectEditError(`Id "${board.id}" is taken`);
  }
  draft.breadboard = {
    boards: DEFAULT_BREADBOARD.boards.map((b) => ({ ...b })),
    jumpers: [],
  };
}

function checkPlacement(placement: BoardPlacement): BoardPlacement {
  const parsed = boardPlacementSchema.safeParse(placement);
  if (!parsed.success)
    throw new ProjectEditError("A part goes into breadboard holes (100-mil pitch)");
  return parsed.data;
}

const isEnd = (points: readonly WirePoint[], x: number, y: number) => {
  const first = points[0];
  const last = points[points.length - 1];
  return (first?.[0] === x && first[1] === y) || (last?.[0] === x && last[1] === y);
};

/** A free id made from `base` ("w1" → "w1-2", "w1-3", …). */
function freshId(draft: Draft<Project>, base: string): string {
  const stem = base.slice(0, 56);
  for (let n = 2; ; n++) {
    const id = `${stem}-${n}`;
    if (!idTaken(draft, id)) return id;
  }
}

/**
 * A wire end placed on another wire (a click on its corner or the inside of a segment) joins it:
 * that wire is cut in two at the point, so three wire ends meet there (ADR 009, amended Day 22).
 * A wire that only passes over a point joins nothing.
 */
function joinWiresAt(draft: Draft<Project>, point: WirePoint, except: string) {
  for (let w = 0; w < draft.wires.length; w++) {
    const wire = draft.wires[w] as Wire;
    if (wire.id === except) continue;
    const halves = splitWireAt(wire.points, point);
    if (!halves) continue;
    if (draft.wires.length >= MAX_PROJECT_WIRES) {
      throw new ProjectEditError(`A project can have at most ${MAX_PROJECT_WIRES} wires`);
    }
    wire.points = halves[0];
    // Both halves keep the wire's colour.
    draft.wires.splice(w + 1, 0, {
      id: freshId(draft, wire.id),
      ...(wire.color ? { color: wire.color } : {}),
      points: halves[1],
    });
  }
}

function checkWire(wire: Wire): Wire {
  const simplified = {
    id: wire.id,
    ...(wire.color ? { color: wire.color } : {}),
    points: simplifyWire(wire.points),
  };
  const parsed = wireSchema.safeParse(simplified);
  if (!parsed.success) {
    throw new ProjectEditError(`Invalid wire: ${parsed.error.issues[0]?.message ?? "bad points"}`);
  }
  return parsed.data;
}

function countLabel(verb: string, count: number, noun = "item"): string {
  return `${verb} ${count} ${noun}${count === 1 ? "" : "s"}`;
}

export class ProjectEditError extends Error {
  override name = "ProjectEditError";
}

/**
 * An edit of the project. Edits of one part set `part`: the store then names the part in the
 * label ("Move" + "R1" → "Move R1").
 */
export type ProjectEdit = Edit<Project> & { part?: string };

function findPart(draft: Draft<Project>, id: string) {
  return draft.parts.find((part) => part.id === id);
}

function checkName(name: string, what: string, allowEmpty: boolean) {
  const trimmed = name.trim();
  if ((!allowEmpty && trimmed.length === 0) || trimmed.length > MAX_NAME_CHARS) {
    throw new ProjectEditError(
      `${what} must be ${allowEmpty ? "0" : "1"}–${MAX_NAME_CHARS} characters`,
    );
  }
  return trimmed;
}

function checkCoordinate(value: number, axis: string) {
  if (!coordinateSchema.safeParse(value).success) {
    throw new ProjectEditError(`${axis} is out of range`);
  }
  return value;
}

/** Rotation in degrees, normalised to 0 ≤ r < 360. */
export function normalizeRotation(degrees: number): number {
  if (!Number.isFinite(degrees)) throw new ProjectEditError("rotation must be a number");
  const r = ((degrees % 360) + 360) % 360;
  return r === 360 ? 0 : r;
}

export type Point = { x: number; y: number };

/** Default schematic grid in mils (ADR 008): group centres snap to it. */
export const DEFAULT_GRID = 100;

/** Rounds half to even, so ties go the same way from both sides (a flip, then a flip back). */
function roundHalfEven(v: number): number {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/**
 * Centre of the parts' positions, snapped to the grid (so rotated or mirrored parts stay on the
 * grid). Half-even rounding makes flipping twice an exact undo.
 */
function groupCenter(parts: readonly { x: number; y: number }[], grid = DEFAULT_GRID): Point {
  if (parts.length === 0) return { x: 0, y: 0 };
  const xs = parts.map((p) => p.x);
  const ys = parts.map((p) => p.y);
  // `+ 0` turns −0 into 0 (JSON cannot keep −0).
  const snap = (v: number) => (grid > 0 ? roundHalfEven(v / grid) * grid + 0 : v);
  return {
    x: snap((Math.min(...xs) + Math.max(...xs)) / 2),
    y: snap((Math.min(...ys) + Math.max(...ys)) / 2),
  };
}

/**
 * One undoable edit over several parts. A single part is named in the label ("Rotate R1"),
 * several are counted ("Rotate 3 parts"). Unknown ids are skipped.
 */
function groupEdit(
  verb: string,
  ids: readonly string[],
  change: (parts: Draft<Project>["parts"]) => void,
): ProjectEdit {
  const unique = [...new Set(ids)];
  if (unique.length > MAX_PROJECT_PARTS) throw new ProjectEditError("too many parts");
  const wanted = new Set(unique);
  const recipe = (draft: Draft<Project>) => {
    const parts = draft.parts.filter((part) => wanted.has(part.id));
    if (parts.length) withRubberBand(draft, wanted, new Set(), null, () => change(parts));
  };
  if (unique.length === 1) return { label: verb, part: unique[0], recipe };
  return { label: `${verb} ${unique.length} parts`, recipe };
}

/** Ready-made, validated edits. Each returns a named command for `store.apply`. */
export const projectEdits = {
  renameProject(name: string): ProjectEdit {
    const value = checkName(name, "Project name", false);
    return {
      label: "Rename project",
      recipe: (draft) => {
        draft.name = value;
      },
    };
  },

  /** Project notes (ADR 026 §6): plain text; empty or only spaces removes them. */
  setNotes(text: string): ProjectEdit {
    if (text.length > MAX_NOTES_CHARS) {
      throw new ProjectEditError(`Notes can be at most ${MAX_NOTES_CHARS} characters`);
    }
    const value = text.trim() === "" ? null : text;
    return {
      label: "Edit notes",
      recipe: (draft) => {
        if (value === null) delete draft.notes;
        else draft.notes = value;
      },
    };
  },

  addPart(part: Part): ProjectEdit {
    const parsed = partSchema.safeParse(part);
    if (!parsed.success)
      throw new ProjectEditError(`Invalid part: ${parsed.error.issues[0]?.message}`);
    const value = parsed.data;
    return {
      label: `Add ${value.name || value.type}`,
      recipe: (draft) => {
        if (idTaken(draft, value.id)) throw new ProjectEditError(`Part id "${value.id}" is taken`);
        if (draft.parts.length >= MAX_PROJECT_PARTS) {
          throw new ProjectEditError(`A project can have at most ${MAX_PROJECT_PARTS} parts`);
        }
        if (value.board) ensureBreadboard(draft);
        draft.parts.push(value);
      },
    };
  },

  /** Puts a part on the breadboard, moves it there, or takes it off (null) — ADR 021. */
  placeOnBoard(id: string, placement: BoardPlacement | null): ProjectEdit {
    const value = placement ? checkPlacement(placement) : null;
    return {
      label: value ? "Place on breadboard" : "Take off breadboard",
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (!part) return;
        if (value) {
          ensureBreadboard(draft);
          part.board = value;
        } else delete part.board;
      },
    };
  },

  /** Moves parts on the breadboard by whole pitches (parts not on it are skipped). */
  moveOnBoard(ids: readonly string[], dx: number, dy: number): ProjectEdit {
    if (dx % BREADBOARD_PITCH !== 0 || dy % BREADBOARD_PITCH !== 0) {
      throw new ProjectEditError("A part moves on the breadboard by whole holes");
    }
    return groupEdit("Move on breadboard", ids, (parts) => {
      for (const part of parts) {
        if (!part.board) continue;
        part.board = checkPlacement({
          ...part.board,
          x: part.board.x + dx,
          y: part.board.y + dy,
        });
      }
    });
  },

  /**
   * Turns parts on the breadboard a quarter turn clockwise about the middle of their pins (snapped
   * to the holes), so a part turns where it is.
   */
  rotateOnBoard(ids: readonly string[]): ProjectEdit {
    return groupEdit("Rotate on breadboard", ids, (parts) => {
      for (const part of parts) {
        if (!part.board) continue;
        const pins = Object.values(footprintFor(part.type)?.pins ?? {});
        const xs = pins.map((p) => p[0]);
        const ys = pins.map((p) => p[1]);
        const centre: [number, number] = pins.length
          ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
          : [0, 0];
        const from = part.board.rotation;
        const to = ((from + 90) % 360) as BoardPlacement["rotation"];
        const [ax, ay] = rotateOffset(centre, from);
        const [bx, by] = rotateOffset(centre, to);
        part.board = checkPlacement({
          x: part.board.x + Math.round(ax - bx) * BREADBOARD_PITCH,
          y: part.board.y + Math.round(ay - by) * BREADBOARD_PITCH,
          rotation: to,
        });
      }
    });
  },

  /** Draws a jumper wire between two holes (ADR 021 §3). */
  addJumper(jumper: Jumper): ProjectEdit {
    const parsed = jumperSchema.safeParse(jumper);
    if (!parsed.success) throw new ProjectEditError("A jumper joins two different holes");
    const value = parsed.data;
    return {
      label: "Draw jumper",
      recipe: (draft) => {
        if (idTaken(draft, value.id)) throw new ProjectEditError(`Id "${value.id}" is taken`);
        ensureBreadboard(draft);
        const jumpers = draft.breadboard?.jumpers;
        if (!jumpers) return;
        if (jumpers.length >= MAX_JUMPERS)
          throw new ProjectEditError(`A breadboard can have at most ${MAX_JUMPERS} jumpers`);
        jumpers.push(value);
      },
    };
  },

  /** Recolours jumpers (the colour is only a drawing aid, like a real kit's colours). */
  setJumperColor(ids: readonly string[], color: JumperColor): ProjectEdit {
    const set = new Set(ids);
    return {
      label: set.size === 1 ? "Change jumper colour" : `Change ${set.size} jumper colours`,
      recipe: (draft) => {
        for (const j of draft.breadboard?.jumpers ?? []) if (set.has(j.id)) j.color = color;
      },
    };
  },

  /**
   * Deletes from the breadboard view as one undo step: jumpers, and parts (which leave the
   * project, like a delete in the schematic).
   */
  removeBoardItems(ids: readonly string[]): ProjectEdit {
    const remove = new Set(ids);
    const count = remove.size;
    return {
      label: count === 1 ? "Delete 1 item" : `Delete ${count} items`,
      recipe: (draft) => {
        const parts = draft.parts.some((p) => remove.has(p.id));
        const jumpers = draft.breadboard?.jumpers.some((j) => remove.has(j.id)) ?? false;
        if (parts) draft.parts = draft.parts.filter((p) => !remove.has(p.id));
        if (jumpers && draft.breadboard)
          draft.breadboard.jumpers = draft.breadboard.jumpers.filter((j) => !remove.has(j.id));
      },
    };
  },

  /**
   * Takes parts off the breadboard (ADR 022 §1): they stay in the project and the schematic, with
   * their wires; only their board placement goes.
   */
  takeOffBoard(ids: readonly string[]): ProjectEdit {
    const take = new Set(ids);
    return {
      label: countLabel("Take off the breadboard:", take.size, "part"),
      recipe: (draft) => {
        for (const part of draft.parts) if (take.has(part.id) && part.board) delete part.board;
      },
    };
  },

  removePart(id: string): ProjectEdit {
    return {
      label: "Remove",
      part: id,
      recipe: (draft) => {
        const index = draft.parts.findIndex((part) => part.id === id);
        if (index >= 0) draft.parts.splice(index, 1);
        dropSketches(draft, new Set([id]));
      },
    };
  },

  movePart(id: string, x: number, y: number): ProjectEdit {
    checkCoordinate(x, "x");
    checkCoordinate(y, "y");
    return {
      label: "Move",
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (!part) return;
        part.x = x;
        part.y = y;
      },
    };
  },

  rotatePart(id: string, degrees: number): ProjectEdit {
    const rotation = normalizeRotation(degrees);
    return {
      label: "Rotate",
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (part) part.rotation = rotation;
      },
    };
  },

  /** Mirrors one part about its own vertical axis (keeps its position). */
  setPartFlip(id: string, flip: boolean): ProjectEdit {
    return {
      label: flip ? "Flip" : "Unflip",
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (part) part.flip = flip;
      },
    };
  },

  /** Moves several parts by (dx, dy) as one undo step. */
  moveParts(ids: readonly string[], dx: number, dy: number): ProjectEdit {
    checkCoordinate(dx, "dx");
    checkCoordinate(dy, "dy");
    return groupEdit("Move", ids, (parts) => {
      for (const part of parts) {
        part.x = checkCoordinate(part.x + dx, "x");
        part.y = checkCoordinate(part.y + dy, "y");
      }
    });
  },

  /** Deletes several parts as one undo step. */
  removeParts(ids: readonly string[]): ProjectEdit {
    const remove = new Set(ids);
    return {
      ...groupEdit("Delete", ids, () => undefined),
      recipe: (draft) => {
        if (!draft.parts.some((part) => remove.has(part.id))) return;
        draft.parts = draft.parts.filter((part) => !remove.has(part.id));
        dropSketches(draft, remove);
      },
    };
  },

  /**
   * Rotates parts clockwise by `quarterTurns` × 90° about `center` (default: the centre of their
   * positions, snapped to `grid`), so a group keeps its layout (ADR 008). One part turns in place.
   */
  rotateParts(
    ids: readonly string[],
    quarterTurns: number,
    options: { center?: Point; grid?: number } = {},
  ): ProjectEdit {
    if (!Number.isInteger(quarterTurns)) throw new ProjectEditError("quarter turns must be whole");
    const turns = ((quarterTurns % 4) + 4) % 4;
    return groupEdit("Rotate", ids, (parts) => {
      const c = options.center ?? groupCenter(parts, options.grid);
      for (const part of parts) {
        let dx = part.x - c.x;
        let dy = part.y - c.y;
        // Clockwise on screen (y points down): (dx, dy) → (−dy, dx).
        for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
        part.x = checkCoordinate(c.x + dx, "x");
        part.y = checkCoordinate(c.y + dy, "y");
        part.rotation = normalizeRotation(part.rotation + turns * 90);
      }
    });
  },

  /**
   * Mirrors parts left–right (`"x"`) or top–bottom (`"y"`) about `center` (default as rotateParts).
   * With transform = rotate(r) ∘ mirror(f): mirror-X gives rotate(−r) ∘ mirror(¬f);
   * mirror-Y = rotate(180°) ∘ mirror-X gives rotate(180° − r) ∘ mirror(¬f).
   */
  flipParts(
    ids: readonly string[],
    axis: "x" | "y",
    options: { center?: Point; grid?: number } = {},
  ): ProjectEdit {
    return groupEdit("Flip", ids, (parts) => {
      const c = options.center ?? groupCenter(parts, options.grid);
      for (const part of parts) {
        if (axis === "x") part.x = checkCoordinate(2 * c.x - part.x, "x");
        else part.y = checkCoordinate(2 * c.y - part.y, "y");
        part.flip = !part.flip;
        part.rotation = normalizeRotation(axis === "x" ? -part.rotation : 180 - part.rotation);
      }
    });
  },

  /** Draws a wire (cleaned: no repeats, straight runs merged). Refuses diagonals and off-grid points. */
  addWire(wire: Wire): ProjectEdit {
    const value = checkWire(wire);
    return {
      label: "Draw wire",
      recipe: (draft) => {
        if (idTaken(draft, value.id)) throw new ProjectEditError(`Id "${value.id}" is taken`);
        if (draft.wires.length >= MAX_PROJECT_WIRES) {
          throw new ProjectEditError(`A project can have at most ${MAX_PROJECT_WIRES} wires`);
        }
        draft.wires.push(value);
        const first = value.points[0] as WirePoint;
        const last = value.points[value.points.length - 1] as WirePoint;
        joinWiresAt(draft, first, value.id);
        joinWiresAt(draft, last, value.id);
      },
    };
  },

  /** Colours wires (ADR 023 §2); `undefined` gives them the theme's usual colour again. */
  setWireColor(ids: readonly string[], color: WireColor | undefined): ProjectEdit {
    if (color !== undefined && !WIRE_COLORS.includes(color)) {
      throw new ProjectEditError(`Unknown wire colour "${String(color)}"`);
    }
    return {
      label: countLabel(color ? `Colour ${color}:` : "Default colour:", ids.length, "wire"),
      recipe: (draft) => {
        const wanted = new Set(ids);
        for (const wire of draft.wires) {
          if (!wanted.has(wire.id)) continue;
          if (color) wire.color = color;
          else delete wire.color;
        }
      },
    };
  },

  /** Replaces a wire's points (rubber-banding, editing corners). */
  setWirePoints(id: string, points: readonly WirePoint[]): ProjectEdit {
    const value = checkWire({ id, points: [...points] });
    return {
      label: "Edit wire",
      recipe: (draft) => {
        const wire = draft.wires.find((w) => w.id === id);
        if (!wire) return;
        const before = wire.points;
        wire.points = value.points;
        // An end moved onto another wire joins it; an end that stayed put changes nothing.
        for (const end of [value.points[0], value.points[value.points.length - 1]]) {
          if (end && !isEnd(before, end[0], end[1])) joinWiresAt(draft, end, id);
        }
      },
    };
  },

  addLabel(label: NetLabel): ProjectEdit {
    const parsed = netLabelSchema.safeParse(label);
    if (!parsed.success) {
      throw new ProjectEditError(`Invalid net label: ${parsed.error.issues[0]?.message ?? ""}`);
    }
    const value = parsed.data;
    return {
      label: `Add label ${value.name}`,
      recipe: (draft) => {
        if (idTaken(draft, value.id)) throw new ProjectEditError(`Id "${value.id}" is taken`);
        if (draft.labels.length >= MAX_PROJECT_LABELS) {
          throw new ProjectEditError(`A project can have at most ${MAX_PROJECT_LABELS} labels`);
        }
        draft.labels.push(value);
      },
    };
  },

  /** Turns labels by `quarterTurns` × 90° about their own point (the text follows its wire). */
  rotateLabels(ids: readonly string[], quarterTurns: number): ProjectEdit {
    if (!Number.isInteger(quarterTurns)) throw new ProjectEditError("quarter turns must be whole");
    const turn = new Set(ids);
    return {
      label: countLabel("Rotate", turn.size, "label"),
      recipe: (draft) => {
        for (const label of draft.labels) {
          if (!turn.has(label.id)) continue;
          label.rotation = normalizeRotation(
            label.rotation + quarterTurns * 90,
          ) as NetLabel["rotation"];
        }
      },
    };
  },

  /**
   * Adds parts, wires and labels as one undo step (paste, duplicate). Every item is checked with
   * the project schemas; ids must be free.
   */
  addItems(
    items: {
      readonly parts?: readonly Part[];
      readonly wires?: readonly Wire[];
      readonly labels?: readonly NetLabel[];
    },
    verb = "Paste",
  ): ProjectEdit {
    const parts = (items.parts ?? []).map((part) => {
      const parsed = partSchema.safeParse(part);
      if (!parsed.success)
        throw new ProjectEditError(`Invalid part: ${parsed.error.issues[0]?.message}`);
      return parsed.data;
    });
    const wires = (items.wires ?? []).map(checkWire);
    const labels = (items.labels ?? []).map((label) => {
      const parsed = netLabelSchema.safeParse(label);
      if (!parsed.success)
        throw new ProjectEditError(`Invalid net label: ${parsed.error.issues[0]?.message}`);
      return parsed.data;
    });
    const ids = [...parts, ...wires, ...labels].map((item) => item.id);
    if (new Set(ids).size !== ids.length) throw new ProjectEditError("Duplicate ids");
    return {
      label: countLabel(verb, ids.length),
      recipe: (draft) => {
        for (const id of ids)
          if (idTaken(draft, id)) throw new ProjectEditError(`Id "${id}" is taken`);
        if (
          draft.parts.length + parts.length > MAX_PROJECT_PARTS ||
          draft.wires.length + wires.length > MAX_PROJECT_WIRES ||
          draft.labels.length + labels.length > MAX_PROJECT_LABELS
        ) {
          throw new ProjectEditError("The project would be too big");
        }
        draft.parts.push(...parts);
        draft.wires.push(...wires);
        draft.labels.push(...labels);
      },
    };
  },

  renameLabel(id: string, name: string): ProjectEdit {
    if (!netLabelSchema.shape.name.safeParse(name).success) {
      throw new ProjectEditError("A net name has 1–32 letters, digits or _ + . -");
    }
    return {
      label: `Rename label to ${name}`,
      recipe: (draft) => {
        const label = draft.labels.find((l) => l.id === id);
        if (label) label.name = name;
      },
    };
  },

  /** Deletes parts, wires and labels with these ids as one undo step ("Delete 2 parts": `noun`). */
  removeItems(ids: readonly string[], noun = "item"): ProjectEdit {
    const remove = new Set(ids);
    return {
      label: countLabel("Delete", remove.size, noun),
      recipe: (draft) => {
        const touches =
          draft.parts.some((p) => remove.has(p.id)) ||
          draft.wires.some((w) => remove.has(w.id)) ||
          draft.labels.some((l) => remove.has(l.id));
        if (!touches) return;
        draft.parts = draft.parts.filter((p) => !remove.has(p.id));
        draft.wires = draft.wires.filter((w) => !remove.has(w.id));
        draft.labels = draft.labels.filter((l) => !remove.has(l.id));
        dropSketches(draft, remove);
      },
    };
  },

  /**
   * Moves parts, wires and labels rigidly by (dx, dy) as one undo step; other wires attached to
   * them stretch (rubber-banding, ADR 009). `noun` names what is counted in the undo label.
   */
  moveItems(ids: readonly string[], dx: number, dy: number, noun = "item"): ProjectEdit {
    if (dx % WIRE_GRID !== 0 || dy % WIRE_GRID !== 0) {
      throw new ProjectEditError(`moves must be whole ${WIRE_GRID}-mil grid steps`);
    }
    checkCoordinate(dx, "dx");
    checkCoordinate(dy, "dy");
    const move = new Set(ids);
    const moveRigidly = (draft: Draft<Project>) => {
      for (const part of draft.parts) {
        if (!move.has(part.id)) continue;
        part.x = checkCoordinate(part.x + dx, "x");
        part.y = checkCoordinate(part.y + dy, "y");
      }
      for (const wire of draft.wires) {
        if (!move.has(wire.id)) continue;
        wire.points = wire.points.map(([x, y]) => [
          checkCoordinate(x + dx, "x"),
          checkCoordinate(y + dy, "y"),
        ]);
      }
      for (const label of draft.labels) {
        if (!move.has(label.id)) continue;
        label.x = checkCoordinate(label.x + dx, "x");
        label.y = checkCoordinate(label.y + dy, "y");
      }
    };
    return {
      label: countLabel("Move", move.size, noun),
      recipe: (draft) => {
        if (dx === 0 && dy === 0) return;
        const movedParts = new Set(draft.parts.filter((p) => move.has(p.id)).map((p) => p.id));
        withRubberBand(draft, movedParts, move, { x: dx, y: dy }, () => moveRigidly(draft));
      },
    };
  },

  renamePart(id: string, name: string): ProjectEdit {
    const value = checkName(name, "Part name", true);
    return {
      label: "Rename",
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (part) part.name = value;
      },
    };
  },

  /** Moves a part's on-canvas control (offset in mils from its usual place); null puts it back. */
  setControlOffset(id: string, offset: { x: number; y: number } | null): ProjectEdit {
    let clean: { x: number; y: number } | undefined;
    if (offset) {
      const x = Math.round(offset.x);
      const y = Math.round(offset.y);
      if (![x, y].every((v) => Number.isFinite(v) && Math.abs(v) <= MAX_CONTROL_OFFSET)) {
        throw new ProjectEditError("Control moved too far from its part");
      }
      if (x !== 0 || y !== 0) clean = { x, y };
    }
    return {
      label: clean ? "Move control of" : "Reset control of",
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (!part) return;
        if (clean) part.controlOffset = clean;
        else delete part.controlOffset;
      },
    };
  },

  setPartProp(id: string, key: string, value: PartValue): ProjectEdit {
    if (!propKeySchema.safeParse(key).success)
      throw new ProjectEditError(`Invalid property "${key}"`);
    if (!propValueSchema.safeParse(value).success) {
      throw new ProjectEditError(`Invalid value for "${key}"`);
    }
    return {
      label: `Set ${key} of`,
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (!part) return;
        if (!Object.hasOwn(part.props, key) && Object.keys(part.props).length >= MAX_PART_PROPS) {
          throw new ProjectEditError(`A part can have at most ${MAX_PART_PROPS} properties`);
        }
        part.props[key] = value;
      },
    };
  },

  /** Sets one property on several parts as one undo step ("Set resistance of 3 parts"). */
  setPartsProp(ids: readonly string[], key: string, value: PartValue): ProjectEdit {
    if (!propKeySchema.safeParse(key).success)
      throw new ProjectEditError(`Invalid property "${key}"`);
    if (!propValueSchema.safeParse(value).success) {
      throw new ProjectEditError(`Invalid value for "${key}"`);
    }
    const wanted = new Set(ids);
    if (wanted.size > MAX_PROJECT_PARTS) throw new ProjectEditError("too many parts");
    const recipe = (draft: Draft<Project>) => {
      for (const part of draft.parts) {
        if (!wanted.has(part.id)) continue;
        if (!Object.hasOwn(part.props, key) && Object.keys(part.props).length >= MAX_PART_PROPS) {
          throw new ProjectEditError(`A part can have at most ${MAX_PART_PROPS} properties`);
        }
        part.props[key] = value;
      }
    };
    const [only] = wanted;
    if (wanted.size === 1 && only !== undefined)
      return { label: `Set ${key} of`, part: only, recipe };
    return { label: `Set ${key} of ${wanted.size} parts`, recipe };
  },

  removePartProp(id: string, key: string): ProjectEdit {
    return {
      label: `Remove ${key} of`,
      part: id,
      recipe: (draft) => {
        const part = findPart(draft, id);
        if (part && Object.hasOwn(part.props, key)) delete part.props[key];
      },
    };
  },

  // ─── Sketches (ADR 032) ─────────────────────────────────────────────────────────────────────────

  /** Gives a board part its sketch: one main file named after `stem`. Nothing if it has one. */
  addSketch(part: string, stem: string, text?: string): ProjectEdit {
    const sketch = createSketch(part, stem, text);
    return {
      label: "Add sketch to",
      part,
      recipe: (draft) => {
        if (!findPart(draft, part) || findSketch(draft, part)) return;
        if ((draft.sketches?.length ?? 0) >= MAX_SKETCHES) {
          throw new ProjectEditError(`A project can have at most ${MAX_SKETCHES} sketches`);
        }
        (draft.sketches ??= []).push(sketch as Draft<Sketch>);
      },
    };
  },

  /**
   * Sets the blocks a board's sketch is made of, and with them its C++ (ADR 043 §3). A board without a
   * sketch gets one named after `stem`; a typed sketch is replaced (Undo brings it back).
   */
  setBlocks(part: string, stem: string, blocks: BlockProgram): ProjectEdit {
    const problem = blockProgramProblem(blocks);
    if (problem) throw new ProjectEditError(`These blocks cannot be saved: ${problem}`);
    return {
      label: "Edit blocks of",
      part,
      recipe: (draft) => {
        const board = findPart(draft, part);
        if (!board) return;
        const made = createBlockSketch(part, stem, blocks, board.type);
        const sketch = findSketch(draft, part);
        if (!sketch) {
          if ((draft.sketches?.length ?? 0) >= MAX_SKETCHES) {
            throw new ProjectEditError(`A project can have at most ${MAX_SKETCHES} sketches`);
          }
          (draft.sketches ??= []).push(made as Draft<Sketch>);
          return;
        }
        const main = sketch.files[0]?.name ?? made.files[0]!.name;
        if (JSON.stringify(sketch.blocks) === JSON.stringify(blocks)) return;
        sketch.files = [{ name: main, content: made.files[0]!.content }];
        sketch.blocks = blocks as Draft<BlockProgram>;
      },
    };
  },

  /** Makes a sketch of blocks an ordinary one: its C++ stays, to be typed in; the blocks go. */
  dropBlocks(part: string): ProjectEdit {
    return {
      label: "Edit as C++ the sketch of",
      part,
      recipe: (draft) => {
        const sketch = findSketch(draft, part);
        if (sketch?.blocks) delete sketch.blocks;
      },
    };
  },

  /** Gives a Pico its Python files: main.py with `text`. Nothing if it has them. */
  addPython(part: string, text?: string): ProjectEdit {
    const python = createPython(part, text);
    return {
      label: "Add main.py to",
      part,
      recipe: (draft) => {
        if (!findPart(draft, part) || findSketch(draft, part, PYTHON_MAIN)) return;
        if ((draft.sketches?.length ?? 0) >= MAX_SKETCHES) {
          throw new ProjectEditError(`A project can have at most ${MAX_SKETCHES} programs`);
        }
        (draft.sketches ??= []).push(python as Draft<Sketch>);
      },
    };
  },

  /** Sets a Pico to run its Python files. */
  usePython(part: string): ProjectEdit {
    return {
      label: "Upload Python files to",
      part,
      recipe: (draft) => {
        const board = findPart(draft, part);
        if (board && findSketch(draft, part, PYTHON_MAIN)) board.props.program = "python";
      },
    };
  },

  /**
   * Sets the text of one sketch file. Typing in the same file merges into one undo step until
   * another edit comes between (the history then keeps only the first and the newest text).
   */
  /** `label`: a change made for the person (its own undo step), not typing. */
  setSketchText(
    part: string,
    file: string,
    content: string,
    { label }: { label?: string } = {},
  ): ProjectEdit {
    if (content.length > MAX_SKETCH_FILE_CHARS) {
      throw new ProjectEditError(
        `A sketch file can be at most ${MAX_SKETCH_FILE_CHARS.toLocaleString("en")} characters`,
      );
    }
    if (content.includes("\u0000")) throw new ProjectEditError("A sketch file cannot hold NUL");
    return {
      label: label ?? `Edit ${file} of`,
      part,
      ...(label ? {} : { merge: `sketch-text:${part}:${file}` }),
      recipe: (draft) => {
        const sketch = findSketch(draft, part, file);
        const target = sketch?.files.find((f) => f.name === file);
        if (!sketch || !target || target.content === content) return;
        refuseBlocks(sketch);
        target.content = content;
        checkSketchSize(sketch.files);
      },
    };
  },

  /** Adds a file (a new tab) to a board's sketch. */
  addSketchFile(part: string, name: string, content: string = newFileText(name)): ProjectEdit {
    if (content.length > MAX_SKETCH_FILE_CHARS) {
      throw new ProjectEditError("That file is too large for a sketch");
    }
    return {
      label: `Add ${name} to`,
      part,
      recipe: (draft) => {
        const sketch = findSketch(draft, part, name);
        if (!sketch) return;
        refuseBlocks(sketch);
        const problem = sketchNameProblem(
          name,
          sketch.files.map((f) => f.name),
          isPythonSketch(sketch),
        );
        if (problem) throw new ProjectEditError(problem);
        if (sketch.files.length >= MAX_SKETCH_FILES) {
          throw new ProjectEditError(`A sketch can have at most ${MAX_SKETCH_FILES} files`);
        }
        sketch.files.push({ name, content });
        checkSketchSize(sketch.files);
      },
    };
  },

  /** Renames a sketch file. The main file stays a .ino file (it names the sketch). */
  renameSketchFile(part: string, from: string, to: string): ProjectEdit {
    return {
      label: `Rename ${from} of`,
      part,
      recipe: (draft) => {
        const sketch = findSketch(draft, part, from);
        const index = sketch?.files.findIndex((f) => f.name === from) ?? -1;
        const file = sketch?.files[index];
        if (!sketch || !file || from === to) return;
        const problem = sketchNameProblem(
          to,
          sketch.files.filter((f) => f !== file).map((f) => f.name),
          isPythonSketch(sketch),
        );
        if (problem) throw new ProjectEditError(problem);
        if (index === 0 && isPythonSketch(sketch)) {
          throw new ProjectEditError("MicroPython starts main.py: it keeps its name");
        }
        if (index === 0 && !to.toLowerCase().endsWith(".ino")) {
          throw new ProjectEditError("The main file names the sketch and stays a .ino file");
        }
        file.name = to;
      },
    };
  },

  /** Removes a file from a sketch; the main file cannot be removed. */
  removeSketchFile(part: string, name: string): ProjectEdit {
    return {
      label: `Delete ${name} of`,
      part,
      recipe: (draft) => {
        const sketch = findSketch(draft, part, name);
        const index = sketch?.files.findIndex((f) => f.name === name) ?? -1;
        if (!sketch || index < 0) return;
        if (index === 0) throw new ProjectEditError("The main file of a sketch cannot be deleted");
        sketch.files.splice(index, 1);
      },
    };
  },

  /**
   * Uploads a compiled program to the board: saved as the sketch's build, and the board set to run
   * its sketch. One undo step (Undo puts the previous program back).
   */
  uploadSketch(part: string, build: SketchBuild): ProjectEdit {
    const parsed = sketchBuildSchema.safeParse(build);
    if (!parsed.success) throw new ProjectEditError("Invalid program");
    return {
      label: "Upload sketch to",
      part,
      recipe: (draft) => {
        const sketch = findSketch(draft, part);
        const board = findPart(draft, part);
        if (!sketch || !board) return;
        sketch.build = parsed.data;
        board.props.program = "sketch";
      },
    };
  },
};

/** A deleted board takes its programs with it (Undo brings both back). */
function dropSketches(draft: Draft<Project>, parts: ReadonlySet<string>) {
  if (!draft.sketches?.some((sketch) => parts.has(sketch.part))) return;
  draft.sketches = draft.sketches.filter((sketch) => !parts.has(sketch.part));
  if (draft.sketches.length === 0) delete draft.sketches;
}

/** The program of a board that `file` belongs to: its Python files for a .py name, else its sketch. */
function findSketch(draft: Draft<Project>, part: string, file = "") {
  return sketchOf(draft, part, isPythonName(file));
}

/** The text of a sketch made of blocks is theirs: typed over, the two would no longer agree. */
function refuseBlocks(sketch: { blocks?: unknown }) {
  if (sketch.blocks) {
    throw new ProjectEditError("This sketch is made of blocks; press Edit as C++ first");
  }
}

function checkSketchSize(files: readonly { content: string }[]) {
  const total = files.reduce((sum, file) => sum + file.content.length, 0);
  if (total > MAX_SKETCH_TOTAL_CHARS) {
    throw new ProjectEditError(
      `A sketch can hold at most ${MAX_SKETCH_TOTAL_CHARS.toLocaleString("en")} characters in all its files`,
    );
  }
}

function fullLabel(edit: ProjectEdit, project: Project): string {
  if (edit.part === undefined) return edit.label;
  const part = project.parts.find((p) => p.id === edit.part);
  return `${edit.label} ${part?.name || part?.type || edit.part}`;
}

export type ProjectStoreState = {
  project: Project;
  history: History;
  /** Runs an edit. Returns false if it changed nothing (then nothing is recorded). */
  apply: (edit: ProjectEdit) => boolean;
  /** Undoes the last edit; returns its label, or null if there was nothing to undo. */
  undo: () => string | null;
  /** Redoes the last undone edit; returns its label, or null. */
  redo: () => string | null;
  /** Replaces the project (open / new) and clears the history. */
  replace: (project: Project) => void;
};

export type ProjectStore = StoreApi<ProjectStoreState>;

export function createProjectStore(
  project: Project,
  options: { historyLimit?: number } = {},
): ProjectStore {
  const limit = options.historyLimit ?? MAX_HISTORY;
  return createStore<ProjectStoreState>()((set, get) => ({
    project,
    history: emptyHistory(),
    apply: (edit) => {
      const state = get();
      const named = {
        label: fullLabel(edit, state.project),
        recipe: edit.recipe,
        ...(edit.merge !== undefined ? { merge: edit.merge } : {}),
      };
      const result = applyEdit(state.project, state.history, named, limit);
      if (!result.changed) return false;
      set({ project: result.state, history: result.history });
      return true;
    },
    undo: () => {
      const state = get();
      const result = undoHistory(state.project, state.history);
      if (result.label !== null) set({ project: result.state, history: result.history });
      return result.label;
    },
    redo: () => {
      const state = get();
      const result = redoHistory(state.project, state.history);
      if (result.label !== null) set({ project: result.state, history: result.history });
      return result.label;
    },
    replace: (next) => set({ project: next, history: emptyHistory() }),
  }));
}

/**
 * Whether moving `ids` only shifts selected items (Day 31): every wire and label the move changes
 * is selected and moves by the same offset, and nothing is added or removed. Checked once per
 * drag with the real move edit, so it never disagrees with what the drop will do.
 */
export function isPureMove(project: Project, ids: readonly string[]): boolean {
  const selected = new Set(ids);
  const dx = 1000;
  let moved: Project;
  try {
    moved = applyEdit(project, emptyHistory(), projectEdits.moveItems(ids, dx, 0)).state;
  } catch (error) {
    if (error instanceof ProjectEditError) return false;
    throw error;
  }
  if (moved.wires.length !== project.wires.length) return false;
  if (moved.labels.length !== project.labels.length) return false;
  const before = new Map(project.wires.map((w) => [w.id, w]));
  for (const wire of moved.wires) {
    const old = before.get(wire.id);
    if (!old || old.points.length !== wire.points.length) return false;
    const same = wire.points.every(
      ([x, y], i) => x === old.points[i]?.[0] && y === old.points[i]?.[1],
    );
    if (same) continue;
    const shifted = wire.points.every(
      ([x, y], i) => x === (old.points[i]?.[0] ?? NaN) + dx && y === old.points[i]?.[1],
    );
    if (!shifted || !selected.has(wire.id)) return false;
  }
  const labels = new Map(project.labels.map((l) => [l.id, l]));
  for (const label of moved.labels) {
    const old = labels.get(label.id);
    if (!old) return false;
    if (label.x === old.x && label.y === old.y) continue;
    if (label.x !== old.x + dx || label.y !== old.y || !selected.has(label.id)) return false;
  }
  return true;
}
