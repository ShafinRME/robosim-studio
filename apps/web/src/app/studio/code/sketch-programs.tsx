"use client";

/**
 * Publishes the programs uploaded from the active project's sketches to the simulation (ADR 032
 * §3): the simulation reads them when it loads the circuit. Renders nothing.
 */
import { useEffect } from "react";
import { setSketchPrograms } from "../board-programs";
import { useActiveProject } from "../studio-project";

export function SketchPrograms() {
  const { state } = useActiveProject();
  const projectId = state?.project.id ?? null;
  const sketches = state?.project.sketches;
  useEffect(() => {
    if (!projectId) return;
    const byPart: Record<string, string> = {};
    for (const sketch of sketches ?? []) if (sketch.build) byPart[sketch.part] = sketch.build.hex;
    setSketchPrograms(projectId, byPart);
  }, [projectId, sketches]);
  return null;
}
