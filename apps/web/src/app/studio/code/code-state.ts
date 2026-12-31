/**
 * What the Code panel shows (ADR 032), kept outside React so the Inspector, the panel and the
 * commands share it: which board's sketch, which file of it, and what the last Verify / Upload of
 * each sketch said (diagnostics: the error marks and the Problems list), and where to jump to. Browser-session state only: the
 * sketches themselves are in the project.
 */
import {
  isPythonName,
  runsPython,
  sketchOf,
  type CompileDiagnostic,
  type Part,
  type Project,
} from "@robosim/core";
import { useSyncExternalStore } from "react";

/** The two languages of a Pico (ADR 042 §5); every other board has sketches only. */
export type Language = "python" | "sketch";
/** The two sides of a sketch (ADR 043 §5): the blocks it is made of, and its C++. */
export type SketchSide = "blocks" | "code";

export type SketchCheck = {
  /** Source key of the files that were compiled (marks go stale when the files change). */
  readonly source: string;
  readonly diagnostics: readonly CompileDiagnostic[];
  /** "verified" / "uploaded" / "errors": how the last compile of this sketch ended. */
  readonly outcome: "verified" | "uploaded" | "errors";
  /** Bytes of flash the program needs (when it compiled). */
  readonly bytes?: number;
  /**
   * The text of each file as it was compiled: a file whose text is still the same gets the marks
   * at their lines; a changed one keeps the marks the editor moved along with the typing.
   */
  readonly texts: Readonly<Record<string, string>>;
};

/** A request to show a place in a sketch (a click on an error). `n` tells requests apart. */
export type CodeReveal = {
  readonly key: string;
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly n: number;
};

/** A compile on its way. */
export type Compiling = { readonly since: number; readonly upload: boolean };

type CodeState = {
  /** Board part shown, per project. */
  readonly board: ReadonlyMap<string, string>;
  /** File shown, per project + board. */
  readonly file: ReadonlyMap<string, string>;
  /** Language chosen for a board that has two, per project + board. */
  readonly language: ReadonlyMap<string, Language>;
  /** Side of a sketch chosen, per project + board. */
  readonly side: ReadonlyMap<string, SketchSide>;
  /** Last compile of each sketch, per project + board. */
  readonly checks: ReadonlyMap<string, SketchCheck>;
  /** Boards compiling right now, per project + board: since when (`performance.now()`), and what for. */
  readonly busy: ReadonlyMap<string, Compiling>;
  /** Bumped when something asks for the panel to be shown (the workspace opens it). */
  readonly showRequest: number;
  /** The last place asked for (the editor moves its cursor there once). */
  readonly reveal: CodeReveal | null;
  /** The Libraries window (the Code panel's button and a command open it). */
  readonly librariesOpen: boolean;
};

let state: CodeState = {
  board: new Map(),
  file: new Map(),
  language: new Map(),
  side: new Map(),
  checks: new Map(),
  busy: new Map(),
  showRequest: 0,
  reveal: null,
  librariesOpen: false,
};
const listeners = new Set<() => void>();

const set = (next: Partial<CodeState>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const flushers = new Set<() => void>();

/** The editor registers how to commit its waiting typing (it is loaded only with the panel). */
export function onFlushCode(flush: () => void): () => void {
  flushers.add(flush);
  return () => void flushers.delete(flush);
}

/** Writes any typing that is still waiting to the project (before Verify / Upload). */
export function flushCodeEdits(): void {
  for (const flush of flushers) flush();
}

export const sketchKey = (projectId: string, part: string) => `${projectId}\u0000${part}`;

export function useCodeState<T>(select: (s: CodeState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(state),
    () => select(state),
  );
}

export const getCodeState = (): CodeState => state;

/** The language of a board that the Code panel shows: the one chosen, else the one the board runs or has. */
export function shownLanguage(
  project: Pick<Project, "sketches">,
  board: Pick<Part, "id" | "type" | "props">,
  chosen: Language | undefined,
): Language {
  if (!runsPython(board.type)) return "sketch";
  if (chosen) return chosen;
  if (board.props.program === "sketch") return "sketch";
  if (board.props.program === "python") return "python";
  const onlySketch = sketchOf(project, board.id, false) && !sketchOf(project, board.id, true);
  return onlySketch ? "sketch" : "python";
}

export const chosenLanguage = (projectId: string, part: string): Language | undefined =>
  state.language.get(sketchKey(projectId, part));

export function showLanguage(projectId: string, part: string, language: Language): void {
  set({ language: new Map(state.language).set(sketchKey(projectId, part), language) });
}

export function showSide(projectId: string, part: string, side: SketchSide): void {
  set({ side: new Map(state.side).set(sketchKey(projectId, part), side) });
}

/** The language of the shown file is the one shown. */
const languageOf = (key: string, file: string) =>
  new Map(state.language).set(key, isPythonName(file) ? "python" : "sketch");

/** Shows a board's program (and, if given, in one of its languages) in the Code panel, opening it. */
export function openSketch(projectId: string, part: string, language?: Language): void {
  const board = new Map(state.board).set(projectId, part);
  if (language) showLanguage(projectId, part, language);
  set({ board, showRequest: state.showRequest + 1 });
}

/** Opens a board's sketch at a file, line and column (1-based), e.g. where an error is. */
export function revealInCode(
  projectId: string,
  part: string,
  file: string,
  line: number,
  column: number,
): void {
  const key = sketchKey(projectId, part);
  set({
    board: new Map(state.board).set(projectId, part),
    file: new Map(state.file).set(key, file),
    language: languageOf(key, file),
    side: new Map(state.side).set(key, "code"),
    showRequest: state.showRequest + 1,
    reveal: { key, file, line, column, n: (state.reveal?.n ?? 0) + 1 },
  });
}

export function setLibrariesOpen(open: boolean): void {
  set({ librariesOpen: open });
}

export function showBoard(projectId: string, part: string): void {
  set({ board: new Map(state.board).set(projectId, part) });
}

export function showFile(projectId: string, part: string, file: string): void {
  const key = sketchKey(projectId, part);
  set({ file: new Map(state.file).set(key, file), language: languageOf(key, file) });
}

export function setCheck(projectId: string, part: string, check: SketchCheck | null): void {
  const checks = new Map(state.checks);
  if (check) checks.set(sketchKey(projectId, part), check);
  else checks.delete(sketchKey(projectId, part));
  set({ checks });
}

export function setBusy(projectId: string, part: string, busy: Compiling | null): void {
  const next = new Map(state.busy);
  if (busy) next.set(sketchKey(projectId, part), busy);
  else next.delete(sketchKey(projectId, part));
  set({ busy: next });
}
