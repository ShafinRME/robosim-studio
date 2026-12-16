"use client";

/**
 * What the schematic and the Inspector show (ADR 014): the circuit at time t while Run plays it
 * (running or paused), otherwise the live DC results (where the circuit settles). Stop returns to
 * the DC results.
 *
 * Only the circuit being played is read from the simulation, so the canvas does not re-render for
 * other simulation updates (the demo model, the time in the status bar).
 */
import type { DcResult } from "@robosim/core";
import { useCallback, useMemo } from "react";
import { CIRCUIT_MODEL, type CircuitSnapshot } from "../../sim/sim-host";
import { useDcResults, type DcState } from "./dc-results";
import { useSimTransition, type SimView } from "./studio-simulation";

export type LiveState = DcState & {
  /** Circuit time (s) of the values shown, or null for the DC results. */
  readonly time: number | null;
};

/** The circuit being played for `projectId` (running or paused), else null. Stable when idle. */
function useCircuitPlaying(projectId: string | null): CircuitSnapshot | null {
  const select = useCallback(
    ({ snapshot, circuitProject }: SimView) =>
      projectId !== null &&
      snapshot?.model === CIRCUIT_MODEL &&
      snapshot.state !== "stopped" &&
      circuitProject === projectId
        ? snapshot.circuit
        : null,
    [projectId],
  );
  // While Run plays, new values arrive ~10 times a second. They are drawn as a transition: one
  // render each, at low priority, so a drag, a pan or a key press goes first and editing keeps
  // 60 fps on a slow laptop (Day 31, ADR 027 §3).
  return useSimTransition(select);
}

export function useLiveResults(projectId: string | null): LiveState {
  const dc = useDcResults(projectId);
  const circuit = useCircuitPlaying(projectId);
  const result = useMemo<DcResult | null>(() => {
    if (!circuit) return dc.result;
    // The problems of the drawing still apply (warnings stay listed); the values are at time t.
    return { ok: true, nets: circuit.nets, parts: circuit.parts, issues: dc.result?.issues ?? [] };
  }, [circuit, dc.result]);
  return { ...dc, result, time: circuit ? circuit.time : null };
}
