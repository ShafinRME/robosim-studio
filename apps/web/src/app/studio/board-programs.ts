/**
 * Programs for microcontroller boards (ADR 029, ADR 032): per project and board part, the Intel HEX
 * a person loaded from a file (checked when it was loaded, kept for this browser session only), and
 * the programs uploaded from the project's sketches (saved with the project, published here by
 * `SketchPrograms` so the simulation can take them without reading the project itself).
 */
import type { BoardDefinition, SketchFile } from "@robosim/core";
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

const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;
/**
 * How large a program is, for messages. The virtual ESP32's module says nothing about the flash a real
 * board would need, so it is not compared with it.
 */
export const programSize = (mcu: BoardDefinition["mcu"], bytes: number): string =>
  mcu.emulator === "esp32-wasm"
    ? `${kb(bytes)} for the virtual ESP32`
    : `${kb(bytes)} of ${kb(mcu.flashBytes)} flash`;

/** Uploaded sketch programs of each project (part id → HEX text, for an ESP32 base64). */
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

/** Python files of each project's Picos, as they are in the project now (part id → files). */
type FilesByPart = Readonly<Record<string, readonly SketchFile[]>>;
const pythonFiles = new Map<string, FilesByPart>();

export function setPythonFiles(projectId: string, byPart: FilesByPart): void {
  pythonFiles.set(projectId, byPart);
}

export function pythonFilesOf(projectId: string): FilesByPart {
  return pythonFiles.get(projectId) ?? {};
}

/** What each Pico started its present (or last) run with. */
let started: ReadonlyMap<string, readonly SketchFile[]> = new Map();

/**
 * The Python files a run starts with, for the boards set to them; remembered, so the Code panel can
 * tell when the files on the screen are newer, and an error finds the line it means.
 */
export function startPython(
  projectId: string,
  parts: readonly { id: string; props: Readonly<Record<string, unknown>> }[],
): Record<string, readonly SketchFile[]> {
  const all = pythonFilesOf(projectId);
  const out: Record<string, readonly SketchFile[]> = {};
  const next = new Map(started);
  for (const part of parts) {
    const files = part.props.program === "python" ? all[part.id] : undefined;
    if (files) out[part.id] = files;
    if (files) next.set(key(projectId, part.id), files);
    else next.delete(key(projectId, part.id));
  }
  started = next;
  for (const listener of listeners) listener();
  return out;
}

export const startedPython = (projectId: string, partId: string) =>
  started.get(key(projectId, partId));

export function useStartedPython(projectId: string, partId: string) {
  return useSyncExternalStore(
    subscribe,
    () => startedPython(projectId, partId),
    () => undefined,
  );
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

/** Puts the sketches of these board parts on their boards; resolves with whether all are there now. */
type Uploader = (partIds: readonly string[]) => Promise<boolean>;
let uploader: Uploader | null = null;
/** The studio registers how a sketch is uploaded (the simulation does not know the compile service). */
export function onRunNeedsUpload(upload: Uploader): () => void {
  uploader = upload;
  return () => {
    if (uploader === upload) uploader = null;
  };
}

/**
 * Before a run: a board set to its sketch, with none on it yet, gets it now (ADR 044 §5), so Run
 * is enough. False: a sketch could not be compiled, and the Console says why.
 */
export async function uploadBeforeRun(
  projectId: string,
  parts: readonly { id: string; props: Readonly<Record<string, unknown>> }[],
): Promise<boolean> {
  const waiting = parts
    .filter((part) => part.props.program === "sketch" && !sketchProgramsOf(projectId)[part.id])
    .map((part) => part.id);
  return waiting.length === 0 || !uploader ? true : uploader(waiting);
}
