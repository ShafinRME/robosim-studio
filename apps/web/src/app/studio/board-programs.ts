/**
 * Programs for microcontroller boards (ADR 029, ADR 032): per project and board part, the Intel HEX
 * a person loaded from a file (checked when it was loaded, kept for this browser session only), and
 * the programs uploaded from the project's sketches (saved with the project, published here by
 * `SketchPrograms` so the simulation can take them without reading the project itself).
 */
import { useSyncExternalStore } from "react";

export type BoardProgram = {
  /** File name as picked ("blink.ino.hex"). */
  readonly name: string;
  readonly hex: string;
  /** Bytes of flash the program uses. */
  readonly bytes: number;
};

const programs = new Map<string, BoardProgram>();
const listeners = new Set<() => void>();
const key = (projectId: string, partId: string) => `${projectId}\u0000${partId}`;

export function boardProgram(projectId: string, partId: string): BoardProgram | undefined {
  return programs.get(key(projectId, partId));
}

export function setBoardProgram(projectId: string, partId: string, program: BoardProgram): void {
  programs.set(key(projectId, partId), program);
  for (const listener of listeners) listener();
}

/** Uploaded sketch programs of each project (part id → HEX text). */
const sketchPrograms = new Map<string, Readonly<Record<string, string>>>();

export function setSketchPrograms(
  projectId: string,
  byPart: Readonly<Record<string, string>>,
): void {
  sketchPrograms.set(projectId, byPart);
}

export function sketchProgramsOf(projectId: string): Readonly<Record<string, string>> {
  return sketchPrograms.get(projectId) ?? {};
}

/**
 * The programs of one project as the simulation worker takes them (part id → HEX text): for a
 * board set to run its sketch, the uploaded sketch; otherwise the program file loaded for it.
 */
export function boardProgramsOf(
  projectId: string,
  parts: readonly { id: string; props: Readonly<Record<string, unknown>> }[],
): Record<string, string> {
  const uploaded = sketchPrograms.get(projectId) ?? {};
  const out: Record<string, string> = {};
  for (const part of parts) {
    const hex =
      part.props.program === "sketch"
        ? uploaded[part.id]
        : programs.get(key(projectId, part.id))?.hex;
    if (hex !== undefined) out[part.id] = hex;
  }
  return out;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The program file loaded for a board part, updating when another is loaded. */
export function useBoardProgram(projectId: string, partId: string): BoardProgram | undefined {
  return useSyncExternalStore(
    subscribe,
    () => boardProgram(projectId, partId),
    () => undefined,
  );
}
