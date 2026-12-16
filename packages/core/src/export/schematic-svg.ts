/**
 * Schematic → standalone SVG (ADR 025). Framework-free; draws from the same geometry as the
 * canvas (symbols, labels, junctions), so an export always matches the screen.
 *
 * The output is plain SVG 1.1 for any viewer: hex colours, presentation attributes only (no CSS,
 * no scripts, no links, nothing external) and every user text escaped.
 */
import { formatQuantity } from "../circuit/quantities";
import type { NetLabel, Part, Project, Wire, WireColor } from "../project";
import { connectivityOf } from "../schematic/connectivity";
import { LABEL_GAP, LABEL_TEXT_SIZE, partBounds } from "../schematic/selection";
import {
  bodyFor,
  placeLabels,
  placePoint,
  placedBounds,
  placementTransform,
  symbolFor,
  uprightFor,
  type PlacedLabel,
  type Primitive,
  type SymbolStyle,
} from "../schematic/symbols";

export type ExportTheme = "light" | "dark";

export interface SchematicSvgOptions {
  /** Light (default: dark ink on white, for documents and printing) or dark. */
  readonly theme?: ExportTheme;
  /** False: no background rectangle (transparent). Default true. */
  readonly background?: boolean;
  /** IEC (default) or ANSI symbols, like the canvas setting. */
  readonly style?: SymbolStyle;
}

export interface SchematicSvg {
  readonly svg: string;
  /** Drawing size in mils (1 mil = 0.0254 mm), margin included. */
  readonly width: number;
  readonly height: number;
}

interface Palette {
  readonly background: string;
  readonly ink: string;
  readonly wire: string;
  readonly label: string;
  readonly designator: string;
  readonly value: string;
  readonly wires: Readonly<Record<WireColor, string>>;
}

/** Hex versions of the canvas colours (`globals.css`), for viewers without `oklch()`. */
export const EXPORT_PALETTES: Readonly<Record<ExportTheme, Palette>> = {
  light: {
    background: "#ffffff",
    ink: "#1f2937",
    wire: "#15803d",
    label: "#6d28d9",
    designator: "#111827",
    value: "#4b5563",
    wires: {
      red: "#c0262d",
      orange: "#c2570c",
      yellow: "#a16207",
      green: "#3f8f1f",
      blue: "#1d5fc9",
      purple: "#7b3fc4",
    },
  },
  dark: {
    background: "#10151c",
    ink: "#d8e2ea",
    wire: "#5fd38a",
    label: "#c0a8f0",
    designator: "#e5edf3",
    value: "#9fb0bf",
    wires: {
      red: "#f06a5a",
      orange: "#f5a35a",
      yellow: "#f2d34a",
      green: "#8bdc4a",
      blue: "#6aa8f0",
      purple: "#c08af0",
    },
  },
};

/** Line width, junction dot and label sizes in mils, as on the canvas at its normal zoom. */
const STROKE = 8;
const JUNCTION = 20;
const DESIGNATOR_SIZE = 60;
const VALUE_SIZE = 55;
const PIN_TEXT_SIZE = 42;
const UNKNOWN_TEXT_SIZE = 50;
/** Empty space around the drawing. */
export const EXPORT_MARGIN = 200;
/** Monospace advance (≈ 0.6 em), to estimate text extents for the drawing's bounds. */
const CHAR = 0.6;
/** Generic fonts every system has; the app's web font is not available to other programs. */
const FONT = "ui-monospace, 'Cascadia Mono', Consolas, 'DejaVu Sans Mono', Menlo, monospace";
const MM_PER_MIL = 0.0254;

/** Escapes text for an XML text node or a double-quoted attribute. */
export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** A number for an attribute: at most 3 decimals, no "-0". */
function n(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded === 0 ? 0 : rounded);
}

type Anchor = PlacedLabel["anchor"];
type Baseline = PlacedLabel["baseline"];

/** Growing bounding box of everything drawn. */
class Box {
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;
  add(x1: number, y1: number, x2 = x1, y2 = y1) {
    this.minX = Math.min(this.minX, x1, x2);
    this.minY = Math.min(this.minY, y1, y2);
    this.maxX = Math.max(this.maxX, x1, x2);
    this.maxY = Math.max(this.maxY, y1, y2);
  }
  get empty() {
    return this.minX > this.maxX;
  }
}

function shape(p: Primitive, color: string): string {
  const stroke = `stroke="${color}" stroke-width="${STROKE}"`;
  const points = (pts: readonly (readonly [number, number])[]) =>
    pts.map(([x, y]) => `${n(x)},${n(y)}`).join(" ");
  switch (p.kind) {
    case "line":
      return `<line x1="${n(p.x1)}" y1="${n(p.y1)}" x2="${n(p.x2)}" y2="${n(p.y2)}" ${stroke} stroke-linecap="round"/>`;
    case "polyline":
      return `<polyline points="${points(p.points)}" fill="none" ${stroke} stroke-linejoin="round" stroke-linecap="round"/>`;
    case "polygon":
      return `<polygon points="${points(p.points)}" fill="${color}" ${stroke} stroke-linejoin="round"/>`;
    case "rect":
      return `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.width)}" height="${n(p.height)}" fill="none" ${stroke}/>`;
    case "circle":
      return `<circle cx="${n(p.cx)}" cy="${n(p.cy)}" r="${n(p.r)}" fill="none" ${stroke}/>`;
  }
}

/**
 * Text placed like the canvas, with the vertical alignment baked into y: not every viewer
 * supports `dominant-baseline` (librsvg, older Inkscape), every viewer supports a plain baseline.
 */
function text(
  box: Box,
  content: string,
  x: number,
  y: number,
  size: number,
  color: string,
  anchor: Anchor = "middle",
  baseline: Baseline = "middle",
  weight?: number,
): string {
  const shift = baseline === "middle" ? 0.35 * size : baseline === "hanging" ? 0.75 * size : 0;
  const width = content.length * CHAR * size;
  const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
  const top = y + shift - 0.75 * size;
  box.add(left, top, left + width, top + size);
  const weightAttr = weight ? ` font-weight="${weight}"` : "";
  return `<text x="${n(x)}" y="${n(y + shift)}" font-size="${size}" font-family="${FONT}"${weightAttr} text-anchor="${anchor}" fill="${color}">${escapeXml(content)}</text>`;
}

function partSvg(part: Part, style: SymbolStyle, palette: Palette, box: Box): string {
  const symbol = symbolFor(part.type);
  if (!symbol) {
    // A part this version does not know (from a newer file): a dashed box with its name, as on screen.
    const b = partBounds(part);
    box.add(b.minX, b.minY, b.maxX, b.maxY);
    return [
      `<g>`,
      `<rect x="${n(b.minX)}" y="${n(b.minY)}" width="${n(b.maxX - b.minX)}" height="${n(b.maxY - b.minY)}" fill="none" stroke="${palette.ink}" stroke-width="${STROKE}" stroke-dasharray="20 16"/>`,
      text(box, part.name || part.type, part.x, part.y, UNKNOWN_TEXT_SIZE, palette.value),
      `</g>`,
    ].join("");
  }
  const b = placedBounds(part, symbol);
  box.add(b.minX, b.minY, b.maxX, b.maxY);
  const out = [`<g>`, `<g transform="${placementTransform(part)}">`];
  for (const p of bodyFor(symbol, part.props)[style]) out.push(shape(p, palette.ink));
  out.push(`</g>`);
  const upright = uprightFor(symbol, part.props);
  if (upright.length > 0) {
    out.push(`<g transform="translate(${n(part.x)} ${n(part.y)})">`);
    for (const p of upright) out.push(shape(p, palette.ink));
    out.push(`</g>`);
  }
  for (const pin of symbol.pinText ?? []) {
    const at = placePoint(part, pin);
    out.push(text(box, pin.text, at.x, at.y, PIN_TEXT_SIZE, palette.value));
  }
  const labels = placeLabels(part, symbol);
  if (labels && part.name) {
    const d = labels.designator;
    out.push(
      text(
        box,
        part.name,
        d.x,
        d.y,
        DESIGNATOR_SIZE,
        palette.designator,
        d.anchor,
        d.baseline,
        600,
      ),
    );
  }
  const raw = symbol.value ? part.props[symbol.value.key] : undefined;
  if (labels && symbol.value && raw !== undefined) {
    const v = labels.value;
    const content =
      typeof raw === "number" ? formatQuantity(raw, symbol.value.quantity) : String(raw);
    out.push(text(box, content, v.x, v.y, VALUE_SIZE, palette.value, v.anchor, v.baseline));
  }
  out.push(`</g>`);
  return out.join("");
}

function wireSvg(wire: Wire, palette: Palette, box: Box): string {
  for (const [x, y] of wire.points) box.add(x, y);
  const color = wire.color ? palette.wires[wire.color] : palette.wire;
  const points = wire.points.map(([x, y]) => `${n(x)},${n(y)}`).join(" ");
  return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** A net label as on the canvas: text along its wire, a small square at its point. */
function labelSvg(label: NetLabel, palette: Palette, box: Box): string {
  const { x, y, rotation } = label;
  const vertical = rotation === 90 || rotation === 270;
  const atEnd = rotation === 180 || rotation === 270;
  const inner = new Box();
  const body = [
    text(
      inner,
      label.name,
      atEnd ? x - 10 : x + 10,
      y - LABEL_GAP,
      LABEL_TEXT_SIZE,
      palette.label,
      atEnd ? "end" : "start",
      "auto",
      600,
    ),
    `<rect x="${n(x - 10)}" y="${n(y - 10)}" width="20" height="20" fill="${palette.label}"/>`,
  ].join("");
  inner.add(x - 10, y - 10, x + 10, y + 10);
  // Turned −90° about (x, y) for a vertical label: (dx, dy) → (dy, −dx).
  if (vertical) {
    box.add(x + (inner.minY - y), y - (inner.maxX - x), x + (inner.maxY - y), y - (inner.minX - x));
  } else {
    box.add(inner.minX, inner.minY, inner.maxX, inner.maxY);
  }
  return vertical ? `<g transform="rotate(-90 ${n(x)} ${n(y)})">${body}</g>` : `<g>${body}</g>`;
}

/**
 * The project's schematic as a standalone SVG document, or null when there is nothing to draw.
 * The size is given in mm, so it prints at real size (the 100-mil grid is 2.54 mm).
 */
export function schematicSvg(
  project: Pick<Project, "name" | "parts" | "wires" | "labels">,
  options: SchematicSvgOptions = {},
): SchematicSvg | null {
  const { theme = "light", background = true, style = "iec" } = options;
  const palette = EXPORT_PALETTES[theme];
  const box = new Box();
  const wires = project.wires.map((w) => wireSvg(w, palette, box));
  const { junctions } = connectivityOf(project);
  const dots = junctions.map(
    ([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${JUNCTION}" fill="${palette.wire}"/>`,
  );
  const parts = project.parts.map((p) => partSvg(p, style, palette, box));
  const labels = project.labels.map((l) => labelSvg(l, palette, box));
  if (box.empty) return null;

  const minX = Math.floor(box.minX - EXPORT_MARGIN);
  const minY = Math.floor(box.minY - EXPORT_MARGIN);
  const width = Math.ceil(box.maxX + EXPORT_MARGIN) - minX;
  const height = Math.ceil(box.maxY + EXPORT_MARGIN) - minY;
  const title = escapeXml(project.name || "Schematic");
  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${n(width * MM_PER_MIL)}mm" height="${n(height * MM_PER_MIL)}mm" viewBox="${minX} ${minY} ${width} ${height}">`,
    `<title>${title}</title>`,
    `<desc>Schematic exported by RoboSim Studio. Units: mils (1/1000 inch).</desc>`,
    background
      ? `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${palette.background}"/>`
      : "",
    `<g id="wires">${wires.join("")}${dots.join("")}</g>`,
    `<g id="parts">${parts.join("")}</g>`,
    `<g id="labels">${labels.join("")}</g>`,
    `</svg>`,
    ``,
  ]
    .filter((line) => line !== "")
    .join("\n");
  return { svg: `${svg}\n`, width, height };
}
