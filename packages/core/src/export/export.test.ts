import { describe, expect, it } from "vitest";
import { PARTS } from "../parts/registry";
import { createProject, type NetLabel, type Part, type Project, type Wire } from "../project";
import { createPart } from "../schematic/selection";
import { BOM_COLUMNS, bomCsv, buildBom, csvCell } from "./bom";
import { exportBaseName, exportFileName } from "./file-name";
import { EXPORT_MARGIN, EXPORT_PALETTES, escapeXml, schematicSvg } from "./schematic-svg";

function project(
  parts: Part[],
  wires: Wire[] = [],
  labels: NetLabel[] = [],
  extra: Partial<Project> = {},
): Project {
  return {
    ...createProject({ name: "RC filter (Day 28)", id: "p1" }),
    parts,
    wires,
    labels,
    ...extra,
  };
}

let next = 0;
function part(
  type: string,
  x: number,
  y: number,
  props: Part["props"] = {},
  existing: Part[] = [],
) {
  const p = createPart(type, { x, y }, existing, { id: `id${next++}` });
  const made = { ...p, props: { ...p.props, ...props } };
  existing.push(made);
  return made;
}

/** Tags open and close in order (a small well-formedness check without a DOM). */
function wellFormed(svg: string): boolean {
  const stack: string[] = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    const [, close, name, self] = m;
    if (!name || self) continue;
    if (close) {
      if (stack.pop() !== name) return false;
    } else stack.push(name);
  }
  return stack.length === 0;
}

describe("schematic SVG export (ADR 025)", () => {
  const parts: Part[] = [];
  const v1 = part("source.dc-voltage", -800, 0, {}, parts);
  const r1 = part("resistor", -300, -400, { resistance: 1000 }, parts);
  const c1 = part("capacitor", 300, 0, { capacitance: 100e-9 }, parts);
  const wires: Wire[] = [
    {
      id: "w1",
      points: [
        [-800, -400],
        [-400, -400],
      ],
    },
    {
      id: "w2",
      points: [
        [-200, -400],
        [300, -400],
        [300, -100],
      ],
      color: "blue",
    },
  ];
  const labels: NetLabel[] = [{ id: "l1", name: "OUT", x: 300, y: -400, rotation: 0 }];

  it("draws parts, values, wires (in their colour) and net labels, with hex colours only", () => {
    const out = schematicSvg(project(parts, wires, labels));
    expect(out).not.toBeNull();
    const svg = out?.svg ?? "";
    expect(
      svg.startsWith(
        '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"',
      ),
    ).toBe(true);
    expect(svg).toContain("<title>RC filter (Day 28)</title>");
    for (const name of [v1.name, r1.name, c1.name]) expect(svg).toContain(`>${name}</text>`);
    expect(svg).toContain(">1 kΩ</text>");
    expect(svg).toContain(">100 nF</text>");
    expect(svg).toContain(">OUT</text>");
    expect(svg).toContain(`stroke="${EXPORT_PALETTES.light.wires.blue}"`);
    expect(svg).toContain(`stroke="${EXPORT_PALETTES.light.wire}"`);
    // Plain SVG for any viewer: no CSS variables, oklch, scripts, styles or links.
    expect(svg).not.toMatch(/var\(|oklch|<script|<style|href|on[a-z]+=|class=/i);
    expect(wellFormed(svg)).toBe(true);
  });

  it("is given in mm at real size, with the margin around everything", () => {
    const out = schematicSvg(project(parts, wires, labels));
    if (!out) throw new Error("no svg");
    const size =
      /width="([\d.]+)mm" height="([\d.]+)mm" viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/.exec(out.svg);
    expect(size).not.toBeNull();
    expect(Number(size?.[1])).toBeCloseTo(out.width * 0.0254, 3);
    expect(Number(size?.[5])).toBe(out.width);
    // V1's body reaches about 100 mils left of its origin, so the view starts left of −900 − margin.
    expect(Number(size?.[3])).toBeLessThanOrEqual(-900 - EXPORT_MARGIN + 50);
  });

  it("has a junction dot where three wires meet", () => {
    const tee: Wire[] = [
      {
        id: "a",
        points: [
          [0, 0],
          [500, 0],
        ],
      },
      {
        id: "b",
        points: [
          [500, 0],
          [1000, 0],
        ],
      },
      {
        id: "c",
        points: [
          [500, 0],
          [500, 500],
        ],
      },
    ];
    const svg = schematicSvg(project([], tee))?.svg ?? "";
    expect(svg).toContain(`<circle cx="500" cy="0" r="20" fill="${EXPORT_PALETTES.light.wire}"/>`);
  });

  it("dark theme and transparent background", () => {
    const dark = schematicSvg(project(parts), { theme: "dark" })?.svg ?? "";
    expect(dark).toContain(`fill="${EXPORT_PALETTES.dark.background}"`);
    expect(dark).toContain(`stroke="${EXPORT_PALETTES.dark.ink}"`);
    const clear = schematicSvg(project(parts), { background: false })?.svg ?? "";
    expect(clear).not.toContain(`fill="${EXPORT_PALETTES.light.background}"`);
  });

  it("IEC and ANSI resistors differ (zigzag vs box)", () => {
    const iec = schematicSvg(project([r1]), { style: "iec" })?.svg;
    const ansi = schematicSvg(project([r1]), { style: "ansi" })?.svg;
    expect(iec).not.toBe(ansi);
  });

  it("escapes user text", () => {
    const evil = { ...r1, name: 'R<1>&"x"' };
    const p = {
      ...project([evil], [], [{ id: "l", name: "A&B", x: 0, y: 0, rotation: 90 }]),
      name: "</title><script>",
    };
    const svg = schematicSvg(p)?.svg ?? "";
    expect(svg).toContain("R&lt;1&gt;&amp;&quot;x&quot;");
    expect(svg).toContain(">A&amp;B</text>");
    expect(svg).toContain("<title>&lt;/title&gt;&lt;script&gt;</title>");
    expect(svg).not.toContain("<script>");
    expect(escapeXml(`'`)).toBe("&apos;");
  });

  it("an empty schematic has nothing to export", () => {
    expect(schematicSvg(project([]))).toBeNull();
  });

  it("every registered part exports as well-formed SVG in both styles", () => {
    for (const definition of PARTS) {
      const p = part(definition.type, 0, 0);
      for (const style of ["iec", "ansi"] as const) {
        const svg = schematicSvg(project([p]), { style })?.svg ?? "";
        expect(wellFormed(svg), `${definition.type} ${style}`).toBe(true);
        expect(svg, definition.type).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });
});

describe("BOM (ADR 025 §6)", () => {
  it("groups equal parts, keeps different ones apart, sorts naturally", () => {
    const parts: Part[] = [];
    part("resistor", 0, 0, { resistance: 10_000 }, parts); // R1
    part("resistor", 0, 0, { resistance: 10_000 }, parts); // R2
    part("resistor", 0, 0, { resistance: 470 }, parts); // R3
    for (let i = 0; i < 6; i++) part("resistor", 0, 0, { resistance: 1000 }, parts); // R4–R9
    part("resistor", 0, 0, { resistance: 10_000 }, parts); // R10
    part("resistor", 0, 0, { resistance: 10_000, powerRating: 1 }, parts); // R11
    part("led", 0, 0, { color: "red" }, parts);
    part("led", 0, 0, { color: "green" }, parts);
    part("ground", 0, 0, {}, parts);
    part("instrument.multimeter", 0, 0, {}, parts);
    part("diode.zener", 0, 0, {}, parts);
    const rows = buildBom(project(parts));
    const r10k = rows.find((r) => r.value === "10 kΩ" && r.details === "");
    expect(r10k?.designators).toEqual(["R1", "R2", "R10"]);
    expect(r10k?.quantity).toBe(3);
    const r1w = rows.find((r) => r.designators.includes("R11"));
    expect(r1w?.details).toBe("Power rating 1 W");
    expect(rows.find((r) => r.value === "1 kΩ")?.quantity).toBe(6);
    // LEDs: a row per colour; grounds and instruments are not components.
    expect(
      rows
        .filter((r) => r.part === "LED")
        .map((r) => r.details)
        .sort(),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Colour green"),
        expect.stringContaining("Colour red"),
      ]),
    );
    expect(
      rows.some((r) => r.part === "Ground" || r.designators.some((d) => d.startsWith("XMM"))),
    ).toBe(false);
    expect(rows.find((r) => r.part === "Zener diode")?.datasheet).toMatch(
      /^https:\/\/www\.vishay\.com\//,
    );
    // Items numbered in order, rows sorted by first designator (D…, LED…, R…).
    expect(rows.map((r) => r.item)).toEqual(rows.map((_, i) => i + 1));
    const firsts = rows.map((r) => r.designators[0] ?? "");
    expect(firsts).toEqual([...firsts].sort(new Intl.Collator("en", { numeric: true }).compare));
  });

  it("lists boards and jumpers only when the breadboard is used", () => {
    const parts: Part[] = [];
    const r = part("resistor", 0, 0, {}, parts);
    const breadboard: Project["breadboard"] = {
      boards: [{ id: "b1", size: "half", x: 0, y: 0 }],
      jumpers: [
        { id: "j1", a: [0, 0], b: [0, 3], color: "red" },
        { id: "j2", a: [1, 0], b: [1, 3], color: "red" },
        { id: "j3", a: [2, 0], b: [2, 3], color: "black" },
      ],
    };
    expect(
      buildBom(project(parts, [], [], { breadboard })).some((x) => x.part === "Breadboard"),
    ).toBe(false);
    const placed = [{ ...r, board: { x: 3, y: 4, rotation: 0 } } as Part];
    const rows = buildBom(project(placed, [], [], { breadboard }));
    expect(rows.find((x) => x.part === "Breadboard")).toMatchObject({
      quantity: 1,
      value: "half size (400 holes)",
    });
    expect(rows.find((x) => x.part === "Jumper wire")).toMatchObject({
      quantity: 3,
      details: "red ×2, black ×1",
    });
  });

  it("writes CSV for spreadsheets: BOM mark, CRLF, quoting, no formula injection", () => {
    const parts: Part[] = [];
    part("resistor", 0, 0, { resistance: 4700 }, parts);
    part("resistor", 0, 0, { resistance: 4700 }, parts);
    const csv = bomCsv(buildBom(project(parts)));
    expect(csv.startsWith("﻿Item,Quantity,Designators,Part,Value,Details,Datasheet\r\n")).toBe(
      true,
    );
    expect(csv).toContain('1,2,"R1, R2",Resistor,4.7 kΩ,,\r\n');
    expect(csv.split("\r\n")).toHaveLength(3);
    expect(BOM_COLUMNS).toHaveLength(7);
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1+2")).toBe("'-1+2");
    expect(csvCell("@SUM")).toBe("'@SUM");
    expect(csvCell("+x,y")).toBe(`"'+x,y"`);
    expect(csvCell(-3)).toBe("-3");
  });
});

describe("export file names", () => {
  it("slugs the project name with a suffix and extension", () => {
    expect(exportFileName("RC filter (Day 28)", "svg")).toBe("rc-filter-day-28.svg");
    expect(exportFileName("RC filter (Day 28)", "csv", "-bom")).toBe("rc-filter-day-28-bom.csv");
    expect(exportBaseName("")).toBe("circuit");
    // A cut at 60 characters never ends on a dash.
    expect(exportBaseName(`${"a".repeat(59)} b`)).toBe("a".repeat(59));
  });
});
