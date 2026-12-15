"use client";

/**
 * The Export image window's last choices (ADR 025 §6): format, theme, background, symbols and PNG
 * resolution. Kept in this browser only (localStorage) and validated on read, so the window opens
 * the way it was last used.
 */
import type { ExportTheme } from "@robosim/core";

export const EXPORT_PREFS_KEY = "robosim-export";

export type ExportFormat = "svg" | "png";
/** "canvas" follows the symbol style the schematic shows (View menu). */
export type ExportSymbols = "canvas" | "iec" | "ansi";
export type ExportDpi = 150 | 300 | 600;

export type ExportPrefs = {
  format: ExportFormat;
  theme: ExportTheme;
  /** false: transparent, for slides and documents with their own background. */
  background: boolean;
  symbols: ExportSymbols;
  dpi: ExportDpi;
};

export const DEFAULT_EXPORT_PREFS: ExportPrefs = {
  format: "svg",
  theme: "light",
  background: true,
  symbols: "canvas",
  dpi: 300,
};

const pick = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

/** Reads stored prefs; anything unexpected falls back to the default for that field. */
export function parseExportPrefs(text: string | null): ExportPrefs {
  if (!text || text.length > 200) return DEFAULT_EXPORT_PREFS;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return DEFAULT_EXPORT_PREFS;
  }
  const r = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  const d = DEFAULT_EXPORT_PREFS;
  return {
    format: pick(r.format, ["svg", "png"] as const, d.format),
    theme: pick(r.theme, ["light", "dark"] as const, d.theme),
    background: typeof r.background === "boolean" ? r.background : d.background,
    symbols: pick(r.symbols, ["canvas", "iec", "ansi"] as const, d.symbols),
    dpi: pick(r.dpi, [150, 300, 600] as const, d.dpi),
  };
}

export function loadExportPrefs(): ExportPrefs {
  try {
    return parseExportPrefs(window.localStorage.getItem(EXPORT_PREFS_KEY));
  } catch {
    return DEFAULT_EXPORT_PREFS;
  }
}

export function saveExportPrefs(prefs: ExportPrefs): void {
  try {
    window.localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: the choice still applies to this export.
  }
}
