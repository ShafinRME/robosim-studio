/**
 * Bill of materials (ADR 025 §6–7): the parts of a project grouped into rows, and a CSV that opens
 * correctly in Excel, LibreOffice Calc and BOM tools.
 */
import type { PropertyDefinition } from "../circuit/component";
import { formatQuantity } from "../circuit/quantities";
import { datasheetFor } from "../parts/datasheets";
import { partFor } from "../parts/registry";
import type { JumperColor, Part, Project } from "../project";

export interface BomRow {
  /** 1, 2, 3… in table order. */
  readonly item: number;
  readonly quantity: number;
  /** "R1, R2, R10" (natural order). Empty for boards and jumpers, which have no designator. */
  readonly designators: readonly string[];
  /** The part's catalogue name: "Resistor", "Zener diode". */
  readonly part: string;
  /** The value shown on the schematic: "4.7 kΩ", "5.1 V". */
  readonly value: string;
  /** Other properties that tell rows apart: "Colour red; Power rating 1 W". */
  readonly details: string;
  readonly datasheet: string;
}

const NATURAL = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Properties that describe the part itself: not instrument settings, held buttons or live controls. */
function electrical(properties: readonly PropertyDefinition[]): PropertyDefinition[] {
  return properties.filter((p) => !p.display && !p.momentary && !p.live);
}

function formatProperty(property: PropertyDefinition, value: unknown): string {
  if (property.kind === "number" && typeof value === "number") {
    return formatQuantity(value, property.quantity);
  }
  if (property.kind === "boolean") return value ? "yes" : "no";
  return String(value);
}

function jumperDetails(colors: readonly JumperColor[]): string {
  const counts = new Map<JumperColor, number>();
  for (const color of colors) counts.set(color, (counts.get(color) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([color, count]) => `${color} ×${count}`)
    .join(", ");
}

/**
 * The project's BOM. Parts are grouped by type and every electrical property (two 10 kΩ resistors
 * share a row; 10 kΩ 0.25 W and 10 kΩ 1 W do not). Grounds and instruments are not components and
 * are left out. Boards and jumpers are listed when any part sits on the breadboard.
 */
export function buildBom(project: Pick<Project, "parts" | "breadboard">): BomRow[] {
  const groups = new Map<
    string,
    { part: string; value: string; details: string; datasheet: string; names: string[] }
  >();
  for (const part of project.parts) {
    const definition = partFor(part.type);
    if (!definition) {
      // A part from a newer version: still a component, listed by its type.
      add(groups, `?${part.type}`, part, {
        part: part.type,
        value: "",
        details: "",
        datasheet: "",
      });
      continue;
    }
    if (definition.role === "ground" || definition.category === "instrument") continue;
    const properties = electrical(definition.component?.properties ?? []);
    // Value: the one shown on the schematic, else the first choice (an LED's colour: "LED, red").
    const valueKey =
      definition.symbol.value?.key ?? properties.find((p) => p.kind === "choice")?.key;
    const resolved = properties.map((p) => [p, part.props[p.key] ?? p.default] as const);
    const value = resolved.find(([p]) => p.key === valueKey);
    // Details: every choice (an LED's colour) and every number that differs from its default.
    const details = resolved
      .filter(([p, v]) => p.key !== valueKey && (p.kind === "choice" || v !== p.default))
      .map(([p, v]) => `${p.label} ${formatProperty(p, v)}`)
      .join("; ");
    const key = JSON.stringify([part.type, resolved.map(([p, v]) => [p.key, v])]);
    add(groups, key, part, {
      part: definition.name,
      value: value ? formatProperty(value[0], value[1]) : "",
      details,
      datasheet: datasheetFor(part.type)?.url ?? "",
    });
  }

  const rows: Omit<BomRow, "item">[] = [...groups.values()]
    .map((g) => ({
      quantity: g.names.length,
      designators: [...g.names].sort(NATURAL.compare),
      part: g.part,
      value: g.value,
      details: g.details,
      datasheet: g.datasheet,
    }))
    // EDA order: by the first designator (C1, D1, Q1, R1, R5…).
    .sort((a, b) => NATURAL.compare(a.designators[0] ?? "", b.designators[0] ?? ""));

  const board = project.breadboard;
  if (board && project.parts.some((p) => p.board)) {
    for (const size of ["half", "full"] as const) {
      const count = board.boards.filter((b) => b.size === size).length;
      if (count === 0) continue;
      rows.push({
        quantity: count,
        designators: [],
        part: "Breadboard",
        value: size === "half" ? "half size (400 holes)" : "full size (830 holes)",
        details: "",
        datasheet: "",
      });
    }
    if (board.jumpers.length > 0) {
      rows.push({
        quantity: board.jumpers.length,
        designators: [],
        part: "Jumper wire",
        value: "",
        details: jumperDetails(board.jumpers.map((j) => j.color)),
        datasheet: "",
      });
    }
  }
  return rows.map((row, i) => ({ item: i + 1, ...row }));
}

function add(
  groups: Map<
    string,
    { part: string; value: string; details: string; datasheet: string; names: string[] }
  >,
  key: string,
  part: Part,
  info: { part: string; value: string; details: string; datasheet: string },
) {
  const group = groups.get(key) ?? { ...info, names: [] };
  group.names.push(part.name || "?");
  groups.set(key, group);
}

export const BOM_COLUMNS = [
  "Item",
  "Quantity",
  "Designators",
  "Part",
  "Value",
  "Details",
  "Datasheet",
] as const;

/**
 * One CSV cell (RFC 4180): quoted when it holds a comma, quote or line break. A cell that a
 * spreadsheet would run as a formula (=, +, -, @, tab, CR) gets a leading ' (OWASP CSV injection):
 * part names are user text.
 */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The BOM as CSV: header row, CRLF line ends, UTF-8 byte-order mark (Excel reads Ω and µ). */
export function bomCsv(rows: readonly BomRow[]): string {
  const lines = [
    BOM_COLUMNS.map(csvCell).join(","),
    ...rows.map((r) =>
      [r.item, r.quantity, r.designators.join(", "), r.part, r.value, r.details, r.datasheet]
        .map(csvCell)
        .join(","),
    ),
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}
