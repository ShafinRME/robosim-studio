/**
 * Program files loaded for microcontroller boards (ADR 029): per project and board part, the Intel
 * HEX text a person picked, checked when it was loaded. Kept for this browser session only: saved
 * programs come with sketches and the compile service (Days 36–37), and the Inspector says so.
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

/** The program files of one project, as the simulation worker takes them (part id → HEX text). */
export function boardProgramsOf(projectId: string): Record<string, string> {
  const prefix = `${projectId}\u0000`;
  const out: Record<string, string> = {};
  for (const [id, program] of programs) {
    if (id.startsWith(prefix)) out[id.slice(prefix.length)] = program.hex;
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
