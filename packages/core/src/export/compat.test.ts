/**
 * Compatibility of the exported files with the tools people open them in (Day 29 · Step 6): the
 * SPICE deck stays within what both ngspice and LTspice read, the SVG within plain SVG 1.1 (what
 * Inkscape, KiCad's image import and LibreOffice read; no CSS, scripts or links), and the CSV
 * within RFC 4180 (Excel, LibreOffice Calc, Google Sheets).
 */
import { describe, expect, it } from "vitest";
import { PARTS } from "../parts/registry";
import { createProject, type Part } from "../project";
import { createPart } from "../schematic/selection";
import { exportSpice } from "../spice/export";
import { REFERENCE_CIRCUITS } from "../spice/reference-circuits";
import { BOM_COLUMNS, bomCsv, csvCell, type BomRow } from "./bom";
import { schematicSvg } from "./schematic-svg";

describe("SPICE deck: portable between ngspice and LTspice", () => {
  // Element letters both tools share (SPICE 3).
  const ELEMENT = /^[RCLVIDQMSEGFHBXK][A-Za-z0-9_]*$/;
  const decks = REFERENCE_CIRCUITS.flatMap((ref) => [
    { id: ref.id, text: exportSpice(ref.input, { title: ref.title }).text },
    {
      id: `${ref.id} (dc sweep)`,
      text: exportSpice(ref.input, { title: ref.title, analyses: [".dc V1 0 10 0.1"] }).text,
    },
  ]);

  it("uses SPICE 3 cards only: no ngspice control blocks, includes or parameters", () => {
    for (const { id, text } of decks) {
      const lines = text.trimEnd().split("\n");
      expect(lines.at(-1), id).toBe(".end");
      for (const line of lines.slice(1)) {
        // Printable ASCII: LTspice's older versions read decks as 8-bit text.
        expect(line, id).toMatch(/^[\x20-\x7e]*$/);
        if (line.startsWith("*")) continue;
        expect(line, id).not.toMatch(/^\.(control|endc|include|lib|param|func|measure)\b/i);
        expect(line, id).not.toMatch(/[{}]/);
        if (line.startsWith(".")) {
          expect(line, id).toMatch(/^\.(model|op|dc|ac|tran|end)\b/);
          continue;
        }
        expect(line.split(" ")[0], `${id}: ${line}`).toMatch(ELEMENT);
      }
    }
  });

  it("defines every model it uses, once", () => {
    for (const { id, text } of decks) {
      const lines = text.split("\n");
      const defined = lines.filter((l) => l.startsWith(".model ")).map((l) => l.split(" ")[1]);
      expect(new Set(defined).size, id).toBe(defined.length);
      for (const line of lines) {
        if (!/^[DQM]/.test(line)) continue;
        const words = line.split(" ");
        // Diode: D a k model; BJT: Q c b e model; MOSFET: M d g s b model.
        const model = words[/^D/.test(line) ? 3 : /^Q/.test(line) ? 4 : 5];
        expect(defined, `${id}: ${line}`).toContain(model);
      }
    }
  });

  it("writes numbers without unit letters (SPICE reads M as milli, not mega)", () => {
    for (const { id, text } of decks) {
      for (const line of text.split("\n").slice(1)) {
        if (/^[*.]/.test(line)) continue;
        for (const word of line.split(/[ ()]+/).slice(3)) {
          if (/^[-\d.]/.test(word))
            expect(word, `${id}: ${line}`).toMatch(/^-?\d+(\.\d+)?(e-?\d+)?$/);
        }
      }
    }
  });
});

describe("SVG: plain SVG 1.1 that Inkscape, KiCad and LibreOffice read", () => {
  const ELEMENTS = new Set([
    "svg",
    "title",
    "desc",
    "g",
    "rect",
    "circle",
    "ellipse",
    "line",
    "polyline",
    "polygon",
    "path",
    "text",
  ]);
  const ATTRIBUTES = new Set([
    "xmlns",
    "version",
    "width",
    "height",
    "viewBox",
    "id",
    "transform",
    "x",
    "y",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "x1",
    "y1",
    "x2",
    "y2",
    "points",
    "d",
    "fill",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "font-size",
    "font-family",
    "font-weight",
    "text-anchor",
  ]);

  const drawings = PARTS.flatMap((definition) => {
    const parts: Part[] = [];
    parts.push(createPart(definition.type, { x: 0, y: 0 }, parts, { id: "p" }));
    const project = { ...createProject({ name: definition.type, id: "x" }), parts };
    return (["iec", "ansi"] as const).flatMap((style) =>
      (["light", "dark"] as const).map((theme) => ({
        id: `${definition.type} ${style} ${theme}`,
        svg: schematicSvg(project, { style, theme })?.svg ?? "",
      })),
    );
  });

  it("uses only SVG 1.1 elements and presentation attributes", () => {
    for (const { id, svg } of drawings) {
      const body = svg.replace(/^<\?xml[^>]*\?>\n/, "");
      for (const [, name, attrs = ""] of body.matchAll(/<([a-zA-Z]+)([^>]*)>/g)) {
        expect(ELEMENTS.has(name ?? ""), `${id}: <${name}>`).toBe(true);
        for (const [, attr] of attrs.matchAll(/([a-zA-Z:-]+)="/g)) {
          expect(ATTRIBUTES.has(attr ?? ""), `${id}: <${name} ${attr}>`).toBe(true);
        }
      }
    }
  });

  it("has no CSS, scripts, links or non-numbers; colours are #rrggbb or none", () => {
    for (const { id, svg } of drawings) {
      expect(svg, id).not.toMatch(/<style|<script|href=|url\(|var\(|NaN|Infinity|undefined/);
      for (const [, colour] of svg.matchAll(/(?:fill|stroke)="([^"]*)"/g)) {
        expect(colour, id).toMatch(/^(#[0-9a-f]{6}|none)$/);
      }
    }
  });

  it("states its real size: width and height in mm match the viewBox in mils", () => {
    for (const { id, svg } of drawings) {
      const [, w, h, vw, vh] =
        /width="([\d.]+)mm" height="([\d.]+)mm" viewBox="-?[\d.]+ -?[\d.]+ ([\d.]+) ([\d.]+)"/.exec(
          svg,
        ) ?? [];
      expect(Number(w), id).toBeCloseTo(Number(vw) * 0.0254, 2);
      expect(Number(h), id).toBeCloseTo(Number(vh) * 0.0254, 2);
    }
  });
});

describe("CSV: RFC 4180, read back exactly", () => {
  /** A strict RFC 4180 reader: quoted fields, doubled quotes, CRLF records. */
  function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"' && field === "") quoted = true;
      else if (c === ",") {
        row.push(field);
        field = "";
      } else if (c === "\r" && text[i + 1] === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else {
        expect(c, `bare ${JSON.stringify(c)} outside quotes`).not.toMatch(/["\r\n]/);
        field += c;
      }
    }
    if (field !== "" || row.length) rows.push([...row, field]);
    return rows;
  }

  it("every awkward value survives: commas, quotes, line breaks, Ω µ, leading formula signs", () => {
    const awkward = [
      "R1, R2",
      'Say "hi"',
      "two\nlines",
      "CR\rLF\r\n",
      "470 Ω · 10 µF",
      "=1+1",
      "+5 V",
      "-12 V",
      "@SUM",
      "\tTab",
      "",
    ];
    const rows: BomRow[] = awkward.map((text, i) => ({
      item: i + 1,
      quantity: 1,
      designators: [text],
      part: text,
      value: text,
      details: text,
      datasheet: "",
    }));
    const csv = bomCsv(rows);
    expect(csv.startsWith("﻿")).toBe(true);
    const parsed = parseCsv(csv.slice(1));
    expect(parsed[0]).toEqual([...BOM_COLUMNS]);
    awkward.forEach((text, i) => {
      // A leading = + - @ tab or CR is shown as text with a ' in front (no formula runs).
      const shown = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      expect(parsed[i + 1], JSON.stringify(text)).toEqual([
        String(i + 1),
        "1",
        shown,
        shown,
        shown,
        shown,
        "",
      ]);
      expect(csvCell(text).length).toBeGreaterThanOrEqual(text.length);
    });
    expect(parsed).toHaveLength(awkward.length + 1);
  });
});
