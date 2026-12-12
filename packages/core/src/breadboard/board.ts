/**
 * Breadboard geometry (ADR 021 §2): holes, the strips that join them, and where they are.
 *
 * Board-local coordinates are in pitches (100 mil): column c (1-based) at x = c + 1; rows a–e at
 * y = 4…8 and f–j at y = 11…15 (3 pitches across the centre channel, so a DIP straddles it);
 * rails at y = 1, 2 (top) and 17, 18 (bottom), rail hole i (0-based) at x = 3 + i + ⌊i/5⌋.
 */
import { BREADBOARD_PITCH, type Board, type Breadboard } from "../project";

export const ROW_NAMES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"] as const;
export type RowName = (typeof ROW_NAMES)[number];
export type RailName = "top-" | "top+" | "bottom+" | "bottom-";

export interface BoardSize {
  readonly columns: number;
  readonly railHoles: number;
  /** Board outline in pitches (local): 0 … width × 0 … height. */
  readonly width: number;
  readonly height: number;
}

export const BOARD_SIZE: Readonly<Record<Board["size"], BoardSize>> = {
  half: { columns: 30, railHoles: 25, width: 33, height: 20 },
  full: { columns: 63, railHoles: 50, width: 66, height: 20 },
};

/** y (local pitches) of each row and rail. */
export const ROW_Y: Readonly<Record<RowName, number>> = {
  a: 4,
  b: 5,
  c: 6,
  d: 7,
  e: 8,
  f: 11,
  g: 12,
  h: 13,
  i: 14,
  j: 15,
};
export const RAIL_Y: Readonly<Record<RailName, number>> = {
  "top-": 1,
  "top+": 2,
  "bottom+": 17,
  "bottom-": 18,
};
export const RAILS: readonly RailName[] = ["top-", "top+", "bottom+", "bottom-"];

/** A hole on a board. */
export interface Hole {
  readonly board: string;
  /** World position (mils). */
  readonly x: number;
  readonly y: number;
  /** "a12", or "top+ 7" for a rail hole (1-based along the rail). */
  readonly name: string;
  /** Strip id: holes with the same strip are connected. */
  readonly strip: string;
}

export const columnX = (column: number) => column + 1;
export const railX = (index: number) => 3 + index + Math.floor(index / 5);

/** Every hole of a board, in world mils. */
export function holesOf(board: Board): Hole[] {
  const size = BOARD_SIZE[board.size];
  const at = (lx: number, ly: number) => ({
    x: board.x + lx * BREADBOARD_PITCH,
    y: board.y + ly * BREADBOARD_PITCH,
  });
  const holes: Hole[] = [];
  for (let c = 1; c <= size.columns; c++) {
    for (const row of ROW_NAMES) {
      const half = ROW_Y[row] < 10 ? "ae" : "fj";
      holes.push({
        board: board.id,
        ...at(columnX(c), ROW_Y[row]),
        name: `${row}${c}`,
        strip: `${board.id}:${half}${c}`,
      });
    }
  }
  for (const rail of RAILS) {
    for (let i = 0; i < size.railHoles; i++) {
      holes.push({
        board: board.id,
        ...at(railX(i), RAIL_Y[rail]),
        name: `${rail} ${i + 1}`,
        strip: `${board.id}:${rail}`,
      });
    }
  }
  return holes;
}

/** One half-size board at the origin: what a project without a breadboard shows (ADR 021 §2). */
export const DEFAULT_BREADBOARD: Breadboard = {
  boards: [{ id: "bb1", size: "half", x: 0, y: 0 }],
  jumpers: [],
};

export const breadboardOf = (project: { readonly breadboard?: Breadboard }): Breadboard =>
  project.breadboard ?? DEFAULT_BREADBOARD;

const key = (x: number, y: number) => `${x},${y}`;

/** Every hole of every board by world position (boards that overlap: the first one wins). */
export function holeIndex(boards: readonly Board[]): ReadonlyMap<string, Hole> {
  const index = new Map<string, Hole>();
  for (const board of boards) {
    for (const hole of holesOf(board)) {
      const k = key(hole.x, hole.y);
      if (!index.has(k)) index.set(k, hole);
    }
  }
  return index;
}

export const holeAt = (index: ReadonlyMap<string, Hole>, x: number, y: number) =>
  index.get(key(x, y));

/** Board outline in world mils. */
export function boardRect(board: Board) {
  const size = BOARD_SIZE[board.size];
  return {
    minX: board.x,
    minY: board.y,
    maxX: board.x + size.width * BREADBOARD_PITCH,
    maxY: board.y + size.height * BREADBOARD_PITCH,
  };
}
