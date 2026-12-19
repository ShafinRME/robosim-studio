"use client";

/**
 * Publishes the programs uploaded from the active project's sketches to the simulation (ADR 032
 * §3): the simulation reads them when it loads the circuit. When the uploaded program of a board
 * that stays on its sketch changes another way than Upload (Undo, Redo), a running circuit
 * restarts with it, so the board always runs what the project says. (A board whose Program
 * setting changed restarts by itself: its settings are part of the circuit. Upload publishes its
 * program before this sees it.) Renders nothing.
 */
import { useEffect } from "react";
import { setSketchPrograms, sketchProgramsOf } from "../board-programs";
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
    for (const sketch of sketches ?? []) if (sketch.build) byPart[sketch.part] = sketch.build.hex;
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
  return null;
}
