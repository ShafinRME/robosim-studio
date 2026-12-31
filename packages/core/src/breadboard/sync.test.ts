import { describe, expect, it } from "vitest";
import type { Board, BoardPlacement, Breadboard, Jumper, NetLabel, Part, Wire } from "../project";
import { placedPinsOf } from "../schematic/connectivity";
import { SyncFixError, jumperForLine, pinNets, probeNet, viewSync, wireForLine } from "./sync";

const P = 100;
const half: Board = { id: "bb1", size: "half", x: 0, y: 0 };

/** Parts far apart in the schematic (nothing touches unless wired). */
const part = (
  id: string,
  type: string,
  at: [number, number],
  board?: BoardPlacement,
  props: Part["props"] = {},
): Part => ({
  id,
  type,
  name: id.toUpperCase(),
  x: at[0],
  y: at[1],
  rotation: 0,
  flip: false,
  props,
  ...(board ? { board } : {}),
});

/** A resistor lying along row a from column `c` (pins in columns c and c + 4). */
const onRowA = (c: number): BoardPlacement => ({ x: (c + 1) * P, y: 4 * P, rotation: 0 });

interface Proj {
  parts: Part[];
  wires: Wire[];
  labels: NetLabel[];
  breadboard: Breadboard;
}
const proj = (parts: Part[], wires: Wire[] = [], jumpers: Jumper[] = []): Proj => ({
  parts,
  wires,
  labels: [],
  breadboard: { boards: [half], jumpers },
});

/** A schematic wire from pin to pin (L-route). */
const wire = (p: Proj, id: string, a: [string, string], b: [string, string]): Wire =>
  wireForLine(p, { a: { part: a[0], pin: a[1] }, b: { part: b[0], pin: b[1] } }, id);

describe("view sync: ratsnest (ADR 022)", () => {
  it("a schematic wire not built on the board is one line to build, drawn between the pins' holes", () => {
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [0, 2000], onRowA(10)),
    ]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r2", "1"]));
    const s = viewSync(p);
    expect(s.toDraw).toEqual([]);
    expect(s.toBuild).toHaveLength(1);
    const line = s.toBuild[0];
    expect([line?.a, line?.b]).toEqual([
      { part: "r1", pin: "2" },
      { part: "r2", pin: "1" },
    ]);
    expect(line?.from).toEqual([6 * P, 4 * P]); // a5
    expect(line?.to).toEqual([11 * P, 4 * P]); // a10
  });

  it("the jumper for that line ends in free holes of both strips and clears the ratsnest", () => {
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [0, 2000], onRowA(10)),
    ]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r2", "1"]));
    const line = viewSync(p).toBuild[0];
    if (!line) throw new Error("no line");
    const j = jumperForLine(p, line, "j1");
    // Strip a5–e5 and strip a10–e10; a5 and a10 hold the leads, so the jumper uses b5 → b10.
    expect(j.a).toEqual([6 * P, 5 * P]);
    expect(j.b).toEqual([11 * P, 5 * P]);
    p.breadboard.jumpers.push(j);
    expect(viewSync(p)).toMatchObject({ toBuild: [], toDraw: [], conflicts: 0 });
  });

  it("a strip joining pins the schematic leaves apart is a line to draw; its wire clears it", () => {
    // r2 starts in column 5, the column r1 ends in: one strip.
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [0, 2000], onRowA(5)),
    ]);
    p.parts[1] = { ...(p.parts[1] as Part), board: { x: 6 * P, y: 5 * P, rotation: 0 } }; // b5 – b9
    const s = viewSync(p);
    expect(s.toBuild).toEqual([]);
    expect(s.toDraw).toHaveLength(1);
    expect(s.toDraw[0]?.conflict).toBe(false);
    const pins = placedPinsOf(p.parts);
    const at = (id: string, pin: string) => pins.find((q) => q.part === id && q.pin === pin);
    expect(s.toDraw[0]?.from).toEqual([at("r1", "2")?.x, at("r1", "2")?.y]);
    const w = wireForLine(p, s.toDraw[0] as NonNullable<(typeof s.toDraw)[0]>, "w1");
    p.wires.push(w);
    expect(viewSync(p)).toMatchObject({ toBuild: [], toDraw: [], conflicts: 0 });
  });

  it("the board joining two nets the schematic wires elsewhere is a conflict", () => {
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [0, 2000], { x: 6 * P, y: 5 * P, rotation: 0 }), // b5 shares r1's strip
      part("r3", "resistor", [3000, 0]),
      part("r4", "resistor", [3000, 2000]),
    ]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r3", "1"]));
    p.wires.push(wire(p, "w2", ["r2", "1"], ["r4", "1"]));
    const s = viewSync(p);
    expect(s.conflicts).toBe(1);
    expect(s.toDraw[0]?.conflict).toBe(true);
    expect(s.toDraw[0]?.nets).toHaveLength(2);
    // r3 and r4 are wired but not on the board: offered first in the tray.
    expect(s.wiredOffBoard).toEqual(["r3", "r4"]);
  });

  it("a net over three strips needs two lines (a spanning tree of the shortest links)", () => {
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)), // a1 – a5
      part("r2", "resistor", [0, 2000], onRowA(10)), // a10 – a14
      part("r3", "resistor", [0, 4000], onRowA(20)), // a20 – a24
    ]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r2", "1"]));
    p.wires.push(wire(p, "w2", ["r2", "1"], ["r3", "1"]));
    const s = viewSync(p);
    expect(s.toBuild).toHaveLength(2);
    // r1.2 (a5) – r2.1 (a10) and r2.1 (a10) – r3.1 (a20): never the long a5 – a20.
    const spans = s.toBuild.map((l) => Math.abs(l.to[0] - l.from[0])).sort((a, b) => a - b);
    expect(spans).toEqual([5 * P, 10 * P]);
  });

  it("net labels and ground symbols count as schematic connections", () => {
    const parts = [
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [5000, 5000], onRowA(10)),
      part("g1", "ground", [10000, 0]),
      part("g2", "ground", [20000, 0]),
    ];
    const pins = placedPinsOf(parts);
    const at = (id: string, pin: string) => pins.find((q) => q.part === id && q.pin === pin);
    const p = proj(parts);
    // r1.1 and r2.2 to ground through two separate ground symbols (not on the board).
    p.parts[2] = {
      ...(p.parts[2] as Part),
      x: (at("r1", "1")?.x ?? 0) - (at("g1", "1")?.x ?? 0) + (p.parts[2]?.x ?? 0),
      y: (at("r1", "1")?.y ?? 0) - (at("g1", "1")?.y ?? 0) + (p.parts[2]?.y ?? 0),
    };
    p.parts[3] = {
      ...(p.parts[3] as Part),
      x: (at("r2", "2")?.x ?? 0) - (at("g2", "1")?.x ?? 0) + (p.parts[3]?.x ?? 0),
      y: (at("r2", "2")?.y ?? 0) - (at("g2", "1")?.y ?? 0) + (p.parts[3]?.y ?? 0),
    };
    const s = viewSync(p);
    expect(s.toBuild).toHaveLength(1);
    expect(s.toBuild[0]?.nets).toEqual(["GND"]);
    expect(new Set([s.toBuild[0]?.a.part, s.toBuild[0]?.b.part])).toEqual(new Set(["r1", "r2"]));
  });

  it("a pin in no hole cannot get a jumper: the message says what to do", () => {
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [0, 2000], { x: 11 * P, y: 40 * P, rotation: 0 }), // off the board
    ]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r2", "1"]));
    const line = viewSync(p).toBuild[0];
    expect(line).toBeDefined();
    expect(() => jumperForLine(p, line as NonNullable<typeof line>, "j1")).toThrow(SyncFixError);
    expect(() => jumperForLine(p, line as NonNullable<typeof line>, "j1")).toThrow(
      /R2 pin 1 is not in a hole/,
    );
  });

  it("the fix wire takes the corner that passes over no other pin", () => {
    const parts = [
      part("r1", "resistor", [0, 0]),
      part("r2", "resistor", [2000, 1000]),
      part("r3", "resistor", [0, 1000]), // sits on the vertical-first route
    ];
    const pins = placedPinsOf(parts);
    const r1b = pins.find((q) => q.part === "r1" && q.pin === "2");
    const w = wireForLine(
      { parts },
      { a: { part: "r1", pin: "2" }, b: { part: "r2", pin: "1" } },
      "w",
    );
    expect(w.points[0]).toEqual([r1b?.x, r1b?.y]);
    // Every point after the first stays clear of r3's pins.
    const r3 = pins.filter((q) => q.part === "r3").map((q) => `${q.x},${q.y}`);
    for (const pt of w.points.slice(1, -1)) expect(r3).not.toContain(`${pt[0]},${pt[1]}`);
  });

  it("parts only in the schematic make no ratsnest; nothing on the board → empty", () => {
    const p = proj([part("r1", "resistor", [0, 0]), part("r2", "resistor", [0, 2000])]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r2", "1"]));
    expect(viewSync(p)).toEqual({
      toBuild: [],
      toDraw: [],
      wiredOffBoard: ["r1", "r2"],
      conflicts: 0,
    });
  });

  // The check itself is short; building the drawing is not, on a busy machine.
  it("500 parts: fast enough to recompute on every edit", { timeout: 30_000 }, () => {
    const parts: Part[] = [];
    for (let i = 0; i < 500; i++)
      parts.push(
        part(
          `r${i}`,
          "resistor",
          [(i % 25) * 1000, Math.floor(i / 25) * 1000],
          i < 60 ? onRowA(1 + (i % 26)) : undefined,
        ),
      );
    const p = proj(parts);
    for (let i = 1; i < 500; i++)
      p.wires.push(wire(p, `w${i}`, [`r${i - 1}`, "2"], [`r${i}`, "1"]));
    const t = Date.now();
    viewSync(p);
    expect(Date.now() - t).toBeLessThan(400);
  });
});

describe("cross-probing (ADR 022 §6)", () => {
  it("a schematic wire and a breadboard jumper name the same net and its pins", () => {
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [0, 2000], onRowA(10)),
    ]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r2", "1"]));
    const line = viewSync(p).toBuild[0];
    if (!line) throw new Error("no line");
    p.breadboard.jumpers.push(jumperForLine(p, line, "j1"));
    const fromWire = probeNet(p, "w1");
    const fromJumper = probeNet(p, "j1");
    expect(fromWire?.pins).toEqual(new Set(["r1\u00002", "r2\u00001"]));
    expect(fromJumper).toEqual(fromWire);
    expect(probeNet(p, "nope")).toBeNull();
  });

  it("a jumper between empty strips reaches no pin: null", () => {
    const p = proj(
      [part("r1", "resistor", [0, 0], onRowA(1))],
      [],
      [{ id: "j1", a: [20 * P, 11 * P], b: [25 * P, 11 * P], color: "red" }],
    );
    expect(probeNet(p, "j1")).toBeNull();
  });
});

describe("pin tooltips: net names (ADR 023 §1)", () => {
  it("pins joined in either view share one net name", () => {
    const p = proj([
      part("r1", "resistor", [0, 0], onRowA(1)),
      part("r2", "resistor", [0, 2000], onRowA(10)),
    ]);
    p.wires.push(wire(p, "w1", ["r1", "2"], ["r2", "1"]));
    const nets = pinNets(p);
    const shared = nets.get("r1\u00002");
    expect(shared).toBeDefined();
    expect(nets.get("r2\u00001")).toBe(shared);
    expect(nets.get("r1\u00001")).not.toBe(shared);
  });
});
