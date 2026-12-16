import { describe, expect, it } from "vitest";
import { speedBudget } from "../speed-budget";
import { solveCircuitDc } from "../circuit/dc";
import type { NetLabel, Part, Wire, WirePoint } from "../project";
import { componentFor } from "../parts/registry";
import { connectivityOf } from "./connectivity";
import {
  currentsOn,
  pinCurrentMap,
  wireCurrents,
  wireGraph,
  type WireCurrent,
} from "./wire-currents";

/**
 * Current along every wire (ADR 015 §3): Kirchhoff's current law on each net's wire graph, with the
 * drawing rules of ADR 009. Positions in mils: a horizontal resistor at (x, y) has pin 1 at x − 200
 * and pin 2 at x + 200; a voltage source has + at y − 200 and − at y + 200; ground's pin is at (x, y).
 */
const part = (id: string, type: string, x: number, y: number, props = {}): Part => ({
  id,
  type,
  name: id.toUpperCase(),
  x,
  y,
  rotation: 0,
  flip: false,
  props,
});
const resistor = (id: string, x: number, y: number) =>
  part(id, "resistor", x, y, { resistance: 1000 });
const source = (id: string, x: number, y: number) =>
  part(id, "source.dc-voltage", x, y, { voltage: 9 });
const ground = (id: string, x: number, y: number) => part(id, "ground", x, y);
const wire = (id: string, ...points: WirePoint[]): Wire => ({ id, points });
const label = (id: string, x: number, y: number, name: string): NetLabel => ({
  id,
  x,
  y,
  name,
  rotation: 0,
});

function currents(parts: Part[], wires: Wire[], labels: NetLabel[] = []) {
  const c = connectivityOf({ parts, wires, labels });
  const result = solveCircuitDc(c.input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const list = wireCurrents({ parts, wires, labels }, pinCurrentMap(result.parts));
  /** Current from (x1, y1) to (x2, y2) along the piece of wire between them (either direction). */
  const along = (x1: number, y1: number, x2: number, y2: number) => {
    const hit = list.find(
      (w: WireCurrent) =>
        (w.x1 === x1 && w.y1 === y1 && w.x2 === x2 && w.y2 === y2) ||
        (w.x1 === x2 && w.y1 === y2 && w.x2 === x1 && w.y2 === y1),
    );
    if (!hit) throw new Error(`no wire piece (${x1},${y1})–(${x2},${y2})`);
    return hit.x1 === x1 && hit.y1 === y1 ? hit.current : -hit.current;
  };
  return { list, along };
}

const MA = 1e-3;

describe("wireCurrents", () => {
  it("a series loop: 9 mA out of + through R1, back into − through the two grounds", () => {
    const { along, list } = currents(
      [source("v1", 0, 0), resistor("r1", 600, -400), ground("g1", 0, 400), ground("g2", 800, 400)],
      [
        wire("w1", [0, -200], [0, -400], [400, -400]),
        wire("w2", [800, -400], [800, 400]),
        wire("w3", [0, 200], [0, 400]),
      ],
    );
    expect(list).toHaveLength(4);
    // Conventional current leaves the + terminal…
    expect(along(0, -200, 0, -400)).toBeCloseTo(9 * MA, 9);
    expect(along(0, -400, 400, -400)).toBeCloseTo(9 * MA, 9);
    // …goes down to ground after R1, and comes back up into the − terminal (through "ground").
    expect(along(800, -400, 800, 400)).toBeCloseTo(9 * MA, 9);
    expect(along(0, 400, 0, 200)).toBeCloseTo(9 * MA, 9);
  });

  it("splits at a T-junction and joins again (two 1 kΩ in parallel: 18 mA = 9 + 9)", () => {
    const { along } = currents(
      [
        source("v1", 0, 0),
        resistor("r1", 600, -400),
        resistor("r2", 600, -800),
        ground("g1", 0, 400),
        ground("g2", 1000, 400),
      ],
      [
        // T-joints are three wire ends at one point (the wire drawn onto is cut there).
        wire("w1", [0, -200], [0, -400]),
        wire("w1c", [0, -400], [0, -800], [400, -800]),
        wire("w1b", [0, -400], [400, -400]),
        wire("w2", [800, -800], [1000, -800], [1000, -400]),
        wire("w2c", [1000, -400], [1000, 400]),
        wire("w2b", [800, -400], [1000, -400]),
        wire("w3", [0, 200], [0, 400]),
      ],
    );
    expect(along(0, -200, 0, -400)).toBeCloseTo(18 * MA, 9);
    expect(along(0, -400, 400, -400)).toBeCloseTo(9 * MA, 9);
    expect(along(0, -400, 0, -800)).toBeCloseTo(9 * MA, 9);
    expect(along(0, -800, 400, -800)).toBeCloseTo(9 * MA, 9);
    expect(along(1000, -800, 1000, -400)).toBeCloseTo(9 * MA, 9);
    expect(along(800, -400, 1000, -400)).toBeCloseTo(9 * MA, 9);
    expect(along(1000, -400, 1000, 400)).toBeCloseTo(18 * MA, 9);
  });

  it("carries current through same-name net labels (no wire between them)", () => {
    const { along } = currents(
      [source("v1", 0, 0), resistor("r1", 600, -400), ground("g1", 0, 400), ground("g2", 800, 400)],
      [
        wire("w1", [0, -200], [0, -400]),
        wire("w1b", [300, -400], [400, -400]),
        wire("w2", [800, -400], [800, 400]),
        wire("w3", [0, 200], [0, 400]),
      ],
      [label("a1", 0, -400, "VIN"), label("a2", 300, -400, "VIN")],
    );
    expect(along(0, -200, 0, -400)).toBeCloseTo(9 * MA, 9);
    expect(along(300, -400, 400, -400)).toBeCloseTo(9 * MA, 9);
  });

  it("a loop of wires keeps the total; crossing and loose wires carry nothing", () => {
    const { along } = currents(
      [source("v1", 0, 0), resistor("r1", 600, -400), ground("g1", 0, 400), ground("g2", 800, 400)],
      [
        wire("w1", [0, -200], [0, -400], [400, -400]),
        // A second path from V1+ to R1's pin 1: a loop of wire.
        wire("w1c", [0, -400], [0, -600], [400, -600], [400, -400]),
        wire("w2", [800, -400], [800, 400]),
        wire("w3", [0, 200], [0, 400]),
        // Crosses w2 without joining it, and joins nothing.
        wire("x", [700, 0], [900, 0]),
      ],
    );
    expect(along(0, -200, 0, -400)).toBeCloseTo(9 * MA, 9);
    const direct = along(0, -400, 400, -400);
    const around = along(0, -400, 0, -600);
    expect(direct + around).toBeCloseTo(9 * MA, 9);
    expect(along(700, 0, 900, 0)).toBe(0);
    expect(along(800, -400, 800, 400)).toBeCloseTo(9 * MA, 9);
  });

  it("is empty-handed for wires of parts with no result (floating)", () => {
    const parts = [resistor("r1", 600, -400)];
    const wires = [wire("w", [800, -400], [1000, -400])];
    expect(wireCurrents({ parts, wires, labels: [] }, new Map())).toEqual([
      { x1: 800, y1: -400, x2: 1000, y2: -400, current: 0 },
    ]);
  });
});

describe("wireCurrents speed", () => {
  it("handles a ladder of 1 000 resistors (3 000 wire pieces) fast: graph once per edit, currents per update under 5 ms", () => {
    // V1 feeds a rail; each resistor hangs from it to a ground rail through two short wires.
    const parts: Part[] = [source("v1", -400, 200), ground("g", -400, 1000)];
    // The rails are cut at every tap: T-joints are wire ends meeting (ADR 009, amended Day 22).
    const wires: Wire[] = [wire("top", [-400, 0], [-400, -400], [400, -400])];
    wires.push(wire("v-", [-400, 400], [-400, 1000]));
    wires.push(wire("bottom", [-400, 1000], [400, 1000]));
    for (let i = 0; i < 1000; i++) {
      const x = 400 + i * 600;
      parts.push({ ...resistor(`r${i}`, x, 0), rotation: 90 });
      wires.push(wire(`a${i}`, [x, -200], [x, -400]));
      wires.push(wire(`b${i}`, [x, 200], [x, 1000]));
      if (i < 999) {
        wires.push(wire(`t${i}`, [x, -400], [x + 600, -400]));
        wires.push(wire(`u${i}`, [x, 1000], [x + 600, 1000]));
      }
    }
    const c = connectivityOf({ parts, wires, labels: [] });
    const result = solveCircuitDc(c.input, componentFor);
    if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
    const map = pinCurrentMap(result.parts);
    // The graph is built once per edit; the currents are worked out on every update.
    let start = Date.now();
    const graph = wireGraph({ parts, wires, labels: [] });
    expect(Date.now() - start).toBeLessThan(speedBudget(200));
    currentsOn(graph, map); // warm-up
    start = Date.now();
    for (let k = 0; k < 10; k++) currentsOn(graph, map);
    const elapsed = (Date.now() - start) / 10;
    const list = currentsOn(graph, map);
    expect(list.length).toBeGreaterThan(3000);
    // The source's wire carries all 1 000 × 9 mA = 9 A.
    const feed = list.find((w) => w.x1 === -400 && w.y1 === 0 && w.x2 === -400 && w.y2 === -400);
    expect(feed?.current).toBeCloseTo(9, 6);
    expect(elapsed).toBeLessThan(speedBudget(5));
  });
});
