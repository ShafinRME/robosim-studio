"use client";

/**
 * Pin recordings of the boards (ADR 040 §2), outside React: with each snapshot the simulation worker
 * sends what every pin did since the previous one; this store appends it to one recording per
 * board. A recording stays after Stop, to look at in peace, and starts anew with the next Run.
 */
import { BOARD_PARTS, LogicRecording, boardById, ioPinsOf } from "@robosim/core";
import { useSyncExternalStore } from "react";
import { CIRCUIT_MODEL, type HostSnapshot } from "../../../sim/sim-host";

/** Recordings kept at most (projects × boards); the oldest goes first. */
const MAX_RECORDINGS = 8;

const key = (project: string, part: string) => `${project}\u0000${part}`;

let recordings = new Map<string, LogicRecording>();
/** The project being played, and whether its next chunk begins a new run. */
let playing: string | null = null;
let paused = false;
let fresh = true;
let lastTime = 0;
let version = 0;
const listeners = new Set<() => void>();

function changed() {
  version++;
  for (const listener of listeners) listener();
}

/** Called with every snapshot from the worker (and the project being played). */
export function receivePins(snapshot: HostSnapshot, project: string | null): void {
  const circuit = snapshot.circuit;
  if (snapshot.model !== CIRCUIT_MODEL || !circuit || !project || snapshot.state === "stopped") {
    fresh = true;
    if (playing !== null) {
      playing = null;
      changed();
    }
    return;
  }
  const again = fresh || project !== playing || circuit.time < lastTime;
  playing = project;
  paused = snapshot.state === "paused";
  fresh = false;
  lastTime = circuit.time;
  for (const chunk of circuit.pins) {
    const k = key(project, chunk.part);
    let recording = recordings.get(k);
    if (!recording || again) {
      const type = circuit.parts.find((p) => p.id === chunk.part)?.type ?? "";
      const board = boardById(BOARD_PARTS[type] ?? "");
      if (!board) continue;
      recording = new LogicRecording(ioPinsOf(board));
      recordings.delete(k);
      recordings.set(k, recording);
      const oldest = recordings.keys().next().value;
      if (recordings.size > MAX_RECORDINGS && oldest !== undefined) recordings.delete(oldest);
    }
    recording.append(chunk);
  }
  changed();
}

/** The present or last recording of a board, or null before its first Run. */
export const logicRecording = (project: string, part: string): LogicRecording | null =>
  recordings.get(key(project, part)) ?? null;

/** What the project's circuit does now. */
export const recordingState = (project: string): "running" | "paused" | "stopped" =>
  playing !== project ? "stopped" : paused ? "paused" : "running";

/** Calls `listener` after every change; returns the unsubscribe. */
export function subscribeLogic(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Re-renders only when `select()` gives another value (compared with Object.is). */
export function useLogicSelect<T>(select: () => T): T {
  return useSyncExternalStore(subscribeLogic, select, select);
}

/** For tests. */
export function resetLogicStore(): void {
  recordings = new Map();
  playing = null;
  fresh = true;
  lastTime = 0;
  changed();
}

/** For tests: changes with every chunk. */
export const logicVersion = (): number => version;
