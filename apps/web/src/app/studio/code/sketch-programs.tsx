"use client";

/**
 * Publishes the programs uploaded from the active project's sketches to the simulation (ADR 032
 * §3): the simulation reads them when it loads the circuit. When the uploaded program of a board
 * that stays on its sketch changes another way than Upload (Undo, Redo), a running circuit
 * restarts with it, so the board always runs what the project says. (A board whose Program
 * setting changed restarts by itself: its settings are part of the circuit. Upload publishes its
 * program before this sees it.) Renders nothing.
 *
 * A Pico's Python files go the same way, without a compiler; a run takes them as they are when it
 * starts. When the program ends with an error, its line is marked and linked in the Console (ADR 041 §7).
 */
import { isPythonSketch, sketchSourceKey, type SketchFile } from "@robosim/core";
import { useEffect, useRef } from "react";
import {
  setPythonFiles,
  setSketchPrograms,
  sketchProgramsOf,
  startedPython,
} from "../board-programs";
import { onPythonError, setUsualBaud } from "../serial/serial-store";
import { placeOf } from "../serial/traceback";
import { useStudioStatus } from "../studio-status";
import { setCheck } from "./code-state";
import { useSimController } from "../studio-simulation";
import { useActiveProject } from "../studio-project";

/** Per project, which boards ran their sketch when last seen (part id → true). */
const onSketch = new Map<string, ReadonlySet<string>>();

export function SketchPrograms() {
  const { state } = useActiveProject();
  const controller = useSimController();
  const projectId = state?.project.id ?? null;
  const sketches = state?.project.sketches;
  const parts = state?.project.parts;
  useEffect(() => {
    if (!projectId) return;
    const before = sketchProgramsOf(projectId);
    const byPart: Record<string, string> = {};
    const python: Record<string, readonly SketchFile[]> = {};
    for (const part of parts ?? []) {
      if (part.type !== "board.esp32-devkit") continue;
      // The blocks write Serial.begin(9600) on every board.
      const blocks = sketches?.some((sketch) => sketch.part === part.id && sketch.blocks);
      setUsualBaud(projectId, part.id, blocks ? 9_600 : 115_200);
    }
    for (const sketch of sketches ?? []) {
      if (sketch.build) byPart[sketch.part] = sketch.build.hex;
      if (isPythonSketch(sketch)) python[sketch.part] = sketch.files;
    }
    setPythonFiles(projectId, python);
    const running = new Set(
      (parts ?? []).filter((p) => p.props.program === "sketch").map((p) => p.id),
    );
    const was = onSketch.get(projectId);
    const restart =
      was !== undefined &&
      [...running].some((part) => was.has(part) && before[part] !== byPart[part]);
    setSketchPrograms(projectId, byPart);
    onSketch.set(projectId, running);
    if (restart) controller.restart();
  }, [projectId, sketches, parts, controller]);

  const { post } = useStudioStatus();
  const latest = useRef({ post, projectId, parts });
  useEffect(() => {
    latest.current = { post, projectId, parts };
  });
  useEffect(
    () =>
      onPythonError((project, part, error) => {
        const now = latest.current;
        const files = startedPython(project, part);
        const place =
          files &&
          placeOf(
            error,
            files.map((f) => f.name),
          );
        if (!files || !place || project !== now.projectId) return;
        const name = now.parts?.find((p) => p.id === part)?.name || part;
        const text = files.find((f) => f.name === place.file)?.content.split("\n")[place.line - 1];
        const column = 1 + (text?.search(/\S/) ?? 0);
        const at = { file: place.file, line: place.line, column: Math.max(1, column) };
        now.post("error", `${name}: ${place.file}:${place.line}: ${error.message}`, {
          project,
          part,
          ...at,
        });
        const callers = error.frames.slice(0, error.frames.lastIndexOf(place));
        setCheck(project, part, {
          source: sketchSourceKey(files),
          texts: Object.fromEntries(files.map((f) => [f.name, f.content])),
          outcome: "errors",
          diagnostics: [
            { ...at, severity: "error", message: error.message, detail: "" },
            ...callers.map((from) => ({
              file: from.file,
              line: from.line,
              column: null,
              severity: "note" as const,
              detail: "",
              message: `called from ${from.file} line ${from.line}`,
            })),
          ],
        });
      }),
    [],
  );
  return null;
}
