"use client";

/**
 * Schematic image and BOM downloads (ADR 025). The drawing and the table are made in
 * `@robosim/core`; this file only turns them into files.
 */
import {
  bomCsv,
  buildBom,
  exportFileName,
  schematicSvg,
  type ExportTheme,
  type Project,
  type SymbolStyle,
} from "@robosim/core";
import { downloadBlob, type Post } from "./project-files";

export interface ImageOptions {
  readonly theme?: ExportTheme;
  readonly background?: boolean;
  readonly style?: SymbolStyle;
}

/** PNG resolutions offered, in dots per inch (the drawing is in mils: 1 inch = 1000 mils). */
export const PNG_DPI = [150, 300, 600] as const;
export type PngDpi = (typeof PNG_DPI)[number];
/** Largest PNG side in pixels: bigger canvases fail or exhaust memory on an 8 GB laptop. */
export const MAX_PNG_SIDE = 8192;

const EMPTY = "Nothing to export: the schematic has no parts, wires or labels yet.";

/** True when the schematic has something to draw; otherwise says so in the console. */
export function canExportSchematic(project: Project, post: Post): boolean {
  if (schematicSvg(project)) return true;
  post("warning", EMPTY);
  return false;
}

/** Downloads the schematic as a standalone SVG. */
export function exportSchematicSvg(project: Project, post: Post, options: ImageOptions = {}) {
  const out = schematicSvg(project, options);
  if (!out) {
    post("warning", EMPTY);
    return;
  }
  const name = exportFileName(project.name, "svg");
  downloadBlob(new Blob([out.svg], { type: "image/svg+xml" }), name);
  post("success", `Exported the schematic of “${project.name}” as ${name}.`);
}

/** Pixel size of a drawing of `width` × `height` mils at `dpi`, scaled down to fit the cap. */
export function pngSize(width: number, height: number, dpi: number) {
  const scale = Math.min(dpi / 1000, MAX_PNG_SIDE / width, MAX_PNG_SIDE / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    dpi: Math.round(scale * 1000),
  };
}

/** Draws the SVG onto a canvas and downloads it as PNG (no second renderer: ADR 025 §5). */
export async function exportSchematicPng(
  project: Project,
  post: Post,
  options: ImageOptions & { dpi?: PngDpi } = {},
) {
  const out = schematicSvg(project, options);
  if (!out) {
    post("warning", EMPTY);
    return;
  }
  const size = pngSize(out.width, out.height, options.dpi ?? 300);
  const url = URL.createObjectURL(new Blob([out.svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2D canvas");
    context.drawImage(image, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG encoding failed");
    const name = exportFileName(project.name, "png");
    downloadBlob(blob, name);
    const reduced =
      size.dpi < (options.dpi ?? 300)
        ? ` (reduced to ${size.dpi} dpi to stay under ${MAX_PNG_SIDE} px)`
        : "";
    post(
      "success",
      `Exported the schematic of “${project.name}” as ${name}, ${size.width} × ${size.height} px${reduced}.`,
    );
  } catch {
    post("error", "The PNG could not be made in this browser. Export as SVG instead.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Downloads the bill of materials as CSV. */
export function exportBomCsv(project: Project, post: Post) {
  const rows = buildBom(project);
  if (rows.length === 0) {
    post("warning", "Nothing to export: the project has no components yet.");
    return;
  }
  const name = exportFileName(project.name, "csv", "-bom");
  downloadBlob(new Blob([bomCsv(rows)], { type: "text/csv;charset=utf-8" }), name);
  const count = rows.reduce((sum, r) => sum + r.quantity, 0);
  post(
    "success",
    `Exported the bill of materials of “${project.name}” as ${name}: ${rows.length} ${rows.length === 1 ? "line" : "lines"}, ${count} ${count === 1 ? "item" : "items"}.`,
  );
}
