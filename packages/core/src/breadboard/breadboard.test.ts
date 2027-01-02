import { describe, expect, it } from "vitest";
import { solveCircuitDc } from "../circuit/dc";
import { buildNetlist } from "../circuit/netlist";
import { testCircuit } from "../circuit/testing";
import { LIBRARY } from "../parts/library";
import { componentFor } from "../parts/registry";
import type { Board, BoardPlacement, Breadboard, Part } from "../project";
import { connectivityOf } from "../schematic/connectivity";
import { BOARD_SIZE, DEFAULT_BREADBOARD, ROW_Y, holeAt, holeIndex, holesOf, railX } from "./board";
import { breadboardConnectivity } from "./connectivity";
import { boardBoundsOf, boardPinsOf, footprintFor, rotateOffset } from "./footprints";

const half: Board = { id: "bb1", size: "half", x: 0, y: 0 };
const P = 100;
/** Schematic positions far apart, so nothing touches in the schematic. */
let nextX = 0;

const part = (
  id: string,
  type: string,
  board?: BoardPlacement,
  props: Part["props"] = {},
): Part => ({
  id,
  type,
  name: id.toUpperCase(),
  x: (nextX += 5000),
  y: 0,
  rotation: 0,
  flip: false,
  props,
  ...(board ? { board } : {}),
});

describe("board geometry", () => {
  it("a half-size board has 400 tie points, a full-size one 830", () => {
    expect(holesOf(half)).toHaveLength(400);
    expect(holesOf({ id: "f", size: "full", x: 0, y: 0 })).toHaveLength(830);
    expect(BOARD_SIZE.half.columns).toBe(30);
  });

  it("a1–e1 are one strip; f1–j1 another; a1 and a2 are not joined; a rail is one strip", () => {
    const index = holeIndex([half]);
    const at = (row: keyof typeof ROW_Y, column: number) =>
      holeAt(index, (column + 1) * P, ROW_Y[row] * P);
    expect(at("a", 1)?.strip).toBe(at("e", 1)?.strip);
    expect(at("f", 1)?.strip).toBe(at("j", 1)?.strip);
    expect(at("e", 1)?.strip).not.toBe(at("f", 1)?.strip);
    expect(at("a", 1)?.strip).not.toBe(at("a", 2)?.strip);
    expect(at("c", 7)?.name).toBe("c7");
    const rail = (i: number, y: number) => holeAt(index, railX(i) * P, y * P);
    expect(rail(0, 2)?.strip).toBe(rail(24, 2)?.strip);
    expect(rail(0, 2)?.name).toBe("top+ 1");
    expect(rail(0, 1)?.strip).not.toBe(rail(0, 2)?.strip);
    // Groups of five: no hole in the sixth place.
    expect(holeAt(index, 8 * P, 2 * P)).toBeUndefined();
    expect(rail(5, 2)?.x).toBe(9 * P);
  });

  it("a board elsewhere moves its holes; a project without a breadboard has one half board", () => {
    const moved = holesOf({ ...half, x: 1000, y: -500 })[0];
    expect(moved?.x).toBe(1000 + 2 * P);
    expect(moved?.y).toBe(-500 + 4 * P);
    expect(DEFAULT_BREADBOARD.boards).toEqual([half]);
  });
});

describe("footprints", () => {
  it("every part in the library has one, with exactly its pins", () => {
    for (const definition of LIBRARY) {
      const footprint = footprintFor(definition.type);
      expect(footprint, definition.type).toBeDefined();
      const pins = Object.keys(footprint?.pins ?? {}).sort();
      expect(pins, definition.type).toEqual(definition.symbol.pins.map((p) => p.id).sort());
    }
  });

  it("every part fits the board with each pin in its own strip", () => {
    for (const definition of LIBRARY) {
      // The Mega's 77 leads need the full-size breadboard.
      const size = definition.type === "board.arduino-mega-2560" ? "full" : "half";
      const index = holeIndex([{ ...half, size }]);
      // Try every row and column as the origin; the part must fit somewhere (a board's 27 leads
      // only from column 2).
      const fits = Object.values(ROW_Y).some((y) =>
        Array.from({ length: 11 }, (_, i) => i + 1).some((x) => {
          const pins = boardPinsOf(part("x", definition.type, { x: x * P, y: y * P, rotation: 0 }));
          const holes = pins.map((pin) => holeAt(index, pin.x, pin.y));
          if (holes.some((h) => !h)) return false;
          return new Set(holes.map((h) => h?.strip)).size === pins.length;
        }),
      );
      expect(fits, definition.type).toBe(true);
    }
  });

  it("a Nano sits across the channel, and its two GND pins join their strips", () => {
    const nano = part("a1", "board.arduino-nano", { x: 5 * P, y: 12.5 * P, rotation: 0 });
    const y = Object.values(ROW_Y).find((row) =>
      boardPinsOf({ ...nano, board: { x: 5 * P, y: row * P, rotation: 0 } }).every((pin) =>
        holeAt(holeIndex([half]), pin.x, pin.y),
      ),
    )!;
    const placed = { ...nano, board: { x: 5 * P, y: y * P, rotation: 0 as const } };
    const pins = boardPinsOf(placed);
    expect(pins).toHaveLength(30);
    const c = breadboardConnectivity([placed], { ...DEFAULT_BREADBOARD, jumpers: [] });
    const strips = (id: string) =>
      pins
        .filter((pin) => pin.pin === id)
        .map((pin) => c.groupOfStrip(holeAt(holeIndex([half]), pin.x, pin.y)!.strip));
    expect(strips("GND")).toHaveLength(2);
    expect(new Set(strips("GND")).size).toBe(1);
    expect(new Set(strips("RESET")).size).toBe(1);
    expect(new Set([...strips("GND"), ...strips("RESET"), ...strips("D2")]).size).toBe(3);
    expect(c.connections).toEqual([]);
  });

  it("a Pico fits a half-size board across the channel, its eight GND pins joined", () => {
    const placed = part("a1", "board.raspberry-pi-pico", { x: 4 * P, y: ROW_Y.h * P, rotation: 0 });
    const pins = boardPinsOf(placed);
    const index = holeIndex([half]);
    expect(pins).toHaveLength(40);
    const hole = (pin: (typeof pins)[number]) => holeAt(index, pin.x, pin.y);
    expect(pins.every(hole)).toBe(true);
    const at = (id: string) => hole(pins.find((pin) => pin.pin === id)!)!.name;
    // Pin 1 at the USB end below, pin 40 across from it.
    expect(at("GP0").slice(1)).toBe(at("VBUS").slice(1));
    expect(at("GP15").slice(1)).toBe(at("GP16").slice(1));
    const c = breadboardConnectivity([placed], { ...DEFAULT_BREADBOARD, jumpers: [] });
    const grounds = pins.filter((pin) => pin.pin === "GND").map((pin) => hole(pin)!.strip);
    expect(new Set(grounds).size).toBe(8);
    expect(new Set(grounds.map((strip) => c.groupOfStrip(strip))).size).toBe(1);
  });

  it("an ESP32 board leaves one free row of holes on each side, its three GND pins joined", () => {
    const placed = part("a1", "board.esp32-devkit", { x: 4 * P, y: ROW_Y.i * P, rotation: 0 });
    const pins = boardPinsOf(placed);
    const index = holeIndex([half]);
    expect(pins).toHaveLength(38);
    const at = (id: string) => {
      const pin = pins.find((p) => p.pin === id)!;
      return holeAt(index, pin.x, pin.y)?.name;
    };
    // The USB end to the left; the antenna end to the right (DevKitC: 3V3 across from GND).
    expect([at("V5"), at("IO6"), at("V3V3"), at("IO23")]).toEqual(["b3", "i3", "b21", "i20"]);
    const c = breadboardConnectivity([placed], { ...DEFAULT_BREADBOARD, jumpers: [] });
    const grounds = pins.filter((p) => p.pin === "GND").map((p) => holeAt(index, p.x, p.y)!.strip);
    expect(new Set(grounds).size).toBe(3);
    expect(new Set(grounds.map((strip) => c.groupOfStrip(strip))).size).toBe(1);
  });

  it("a DIP-8 straddles the channel: pins 1–4 on row f, pin 8 on row e", () => {
    const pins = boardPinsOf(part("u1", "opamp.lm358", { x: 5 * P, y: 11 * P, rotation: 0 }));
    const index = holeIndex([half]);
    const names = Object.fromEntries(pins.map((p) => [p.pin, holeAt(index, p.x, p.y)?.name]));
    expect(names).toEqual({ out: "f4", "-": "f5", "+": "f6", "v-": "f7", "v+": "e4" });
  });

  it("rotates clockwise in quarter turns", () => {
    expect(rotateOffset([4, 0], 90)).toEqual([0, 4]);
    expect(rotateOffset([4, 0], 180)).toEqual([-4, 0]);
    expect(rotateOffset([4, 0], 270)).toEqual([0, -4]);
    const bounds = boardBoundsOf(part("r1", "resistor", { x: 1000, y: 1000, rotation: 90 }));
    expect(bounds).toEqual({ minX: 950, minY: 1000, maxX: 1050, maxY: 1400 });
  });
});

describe("breadboard connectivity", () => {
  it("a resistor upright inside one a–e strip is shorted (as on a real board)", () => {
    const r = part("r1", "resistor", { x: 3 * P, y: 4 * P, rotation: 90 });
    // Pins at a2 and e2 (4 pitches apart).
    const c = breadboardConnectivity([r], { boards: [half], jumpers: [] });
    expect(c.connections).toEqual([
      [
        { part: "r1", pin: "1" },
        { part: "r1", pin: "2" },
      ],
    ]);
  });

  it("pins off the board connect to nothing; a jumper joins two strips", () => {
    const r1 = part("r1", "resistor", { x: 3 * P, y: 4 * P, rotation: 0 }); // a2 – a6
    const r2 = part("r2", "resistor", { x: 10 * P, y: 4 * P, rotation: 0 }); // a9 – a13
    const off = part("r3", "resistor", { x: 3 * P, y: 40 * P, rotation: 0 });
    const plain: Breadboard = { boards: [half], jumpers: [] };
    expect(breadboardConnectivity([r1, r2, off], plain).connections).toEqual([]);
    const joined: Breadboard = {
      boards: [half],
      jumpers: [{ id: "j1", a: [7 * P, 6 * P], b: [10 * P, 8 * P], color: "red" }], // c6 – e9
    };
    const c = breadboardConnectivity([r1, r2, off], joined);
    expect(c.connections).toEqual([
      [
        { part: "r1", pin: "2" },
        { part: "r2", pin: "1" },
      ],
    ]);
    expect(c.pinHoles.get("r3\u00002")).toBeUndefined();
    expect(c.pinHoles.get("r1\u00002")?.name).toBe("a6");
  });

  /** 9 V battery on the top rails, 330 Ω from + to c3, red LED d3 → d4, a jumper a4 → top−. */
  const ledOnBoard = (): { parts: Part[]; breadboard: Breadboard } => ({
    parts: [
      part("bt1", "source.battery", { x: 3 * P, y: 2 * P, rotation: 270 }), // + top+ 1, − top− 1
      part("r1", "resistor", { x: 4 * P, y: 2 * P, rotation: 90 }, { resistance: 330 }), // top+ 2 – c3
      part("led1", "led", { x: 4 * P, y: 7 * P, rotation: 0 }), // a d3, k d4
      part("gnd1", "ground", { x: 6 * P, y: 1 * P, rotation: 0 }), // top− 4
    ],
    breadboard: {
      boards: [half],
      jumpers: [{ id: "j1", a: [5 * P, 4 * P], b: [5 * P, 1 * P], color: "black" }],
    },
  });

  it("an LED circuit built only on the breadboard gives the right nets", () => {
    const { parts, breadboard } = ledOnBoard();
    const { input } = connectivityOf({ parts, wires: [], labels: [], breadboard });
    const netlist = buildNetlist(input);
    const nodeOf = (id: string, pin: string) =>
      netlist.components.find((c) => c.id === id)?.pins.find((p) => p.id === pin)?.node;
    expect(nodeOf("bt1", "-")).toBe(0);
    expect(nodeOf("led1", "k")).toBe(0);
    expect(nodeOf("bt1", "+")).toBe(nodeOf("r1", "1"));
    expect(nodeOf("r1", "2")).toBe(nodeOf("led1", "a"));
    expect(nodeOf("r1", "2")).not.toBe(nodeOf("bt1", "+"));
  });

  it("…and the same results as the circuit wired as a schematic", () => {
    const { parts, breadboard } = ledOnBoard();
    const board = solveCircuitDc(
      connectivityOf({ parts, wires: [], labels: [], breadboard }).input,
      componentFor,
    );
    const schematic = solveCircuitDc(
      testCircuit(
        [
          ["BT1", "source.battery"],
          ["R1", "resistor", { resistance: 330 }],
          ["LED1", "led"],
        ],
        [
          ["BT1.+", "R1.1"],
          ["R1.2", "LED1.a"],
          ["LED1.k", "BT1.-", "0"],
        ],
      ),
      componentFor,
    );
    if (!board.ok || !schematic.ok) throw new Error("did not solve");
    const current = (r: typeof board, designator: string) =>
      r.parts.find((p) => p.designator === designator)?.readouts.find((x) => x.key === "current")
        ?.value ?? Number.NaN;
    expect(current(board, "LED1")).toBeGreaterThan(0.015);
    expect(current(board, "LED1")).toBeCloseTo(current(schematic, "LED1"), 9);
  });

  it("a part not on the breadboard keeps only its schematic connections", () => {
    const { parts, breadboard } = ledOnBoard();
    const without = parts.map((p) => (p.id === "led1" ? { ...p, board: undefined } : p));
    const { input } = connectivityOf({ parts: without, wires: [], labels: [], breadboard });
    expect(input.connections.flat().some((pin) => pin.part === "led1")).toBe(false);
  });
});
