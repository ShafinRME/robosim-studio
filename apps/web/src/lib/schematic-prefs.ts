"use client";

/**
 * Schematic preferences (ADR 008): symbol style (IEC 60617 / ANSI IEEE 315) and the unit the status
 * bar shows positions in. Kept in this browser only (localStorage), validated on read, shared by
 * every canvas through a tiny external store so changing it redraws all symbols at once.
 */
import type { LengthUnit, SymbolStyle } from "@robosim/core";
import { useSyncExternalStore } from "react";

export const SCHEMATIC_PREFS_KEY = "robosim-schematic";

export type SchematicPrefs = {
  symbolStyle: SymbolStyle;
  lengthUnit: LengthUnit;
  /** Live DC voltages on the schematic and V / I / P in the Inspector (ADR 011). */
  showDcResults: boolean;
  /** Animated dots along the wires showing where current flows (ADR 015). */
  showCurrentFlow: boolean;
  /** A buzzer's tone through the speakers while Run plays (ADR 019 §3). */
  playSound: boolean;
  /** Frames per second and the slowest frame, in the status bar (ADR 027 §3, Day 31). */
  showFrameRate: boolean;
};

export const DEFAULT_SCHEMATIC_PREFS: SchematicPrefs = {
  symbolStyle: "iec",
  lengthUnit: "mm",
  showDcResults: true,
  showCurrentFlow: true,
  playSound: true,
  showFrameRate: false,
};

/** Reads stored prefs; anything unexpected falls back to the default for that field. */
export function parseSchematicPrefs(text: string | null): SchematicPrefs {
  if (!text || text.length > 200) return DEFAULT_SCHEMATIC_PREFS;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return DEFAULT_SCHEMATIC_PREFS;
  }
  const record = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  return {
    symbolStyle:
      record.symbolStyle === "ansi" || record.symbolStyle === "iec"
        ? record.symbolStyle
        : DEFAULT_SCHEMATIC_PREFS.symbolStyle,
    lengthUnit:
      record.lengthUnit === "in" || record.lengthUnit === "mm"
        ? record.lengthUnit
        : DEFAULT_SCHEMATIC_PREFS.lengthUnit,
    showDcResults:
      typeof record.showDcResults === "boolean"
        ? record.showDcResults
        : DEFAULT_SCHEMATIC_PREFS.showDcResults,
    showCurrentFlow:
      typeof record.showCurrentFlow === "boolean"
        ? record.showCurrentFlow
        : DEFAULT_SCHEMATIC_PREFS.showCurrentFlow,
    playSound:
      typeof record.playSound === "boolean" ? record.playSound : DEFAULT_SCHEMATIC_PREFS.playSound,
    showFrameRate:
      typeof record.showFrameRate === "boolean"
        ? record.showFrameRate
        : DEFAULT_SCHEMATIC_PREFS.showFrameRate,
  };
}

let current: SchematicPrefs | null = null;
const listeners = new Set<() => void>();

function read(): SchematicPrefs {
  if (current) return current;
  try {
    current = parseSchematicPrefs(window.localStorage.getItem(SCHEMATIC_PREFS_KEY));
  } catch {
    current = DEFAULT_SCHEMATIC_PREFS;
  }
  return current;
}

/** Current prefs outside React (commands). */
export function getSchematicPrefs(): SchematicPrefs {
  return read();
}

export function setSchematicPrefs(change: Partial<SchematicPrefs>): void {
  current = { ...read(), ...change };
  try {
    window.localStorage.setItem(SCHEMATIC_PREFS_KEY, JSON.stringify(current));
  } catch {
    // Storage full or blocked: the choice still applies until the page closes.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSchematicPrefs(): SchematicPrefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_SCHEMATIC_PREFS);
}
