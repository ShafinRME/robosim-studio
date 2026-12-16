"use client";

/**
 * What the oscilloscopes recorded while Run plays (ADR 016). The simulation worker sends, with each
 * snapshot, the readouts of every scope at every accepted solver step since the previous snapshot;
 * this store appends them to one rolling buffer per scope. A run that starts again (time goes back),
 * Stop, or another project clears it. Outside React (it gets every snapshot, ~30 a second);
 * components subscribe and redraw once per animation frame.
 */
import { SCOPE_CHANNELS, type ScopeChannel } from "@robosim/core";
import { CIRCUIT_MODEL, type HostSnapshot } from "../../sim/sim-host";

/** Samples kept per scope (5 arrays × 8 bytes × this ≈ 8 MB at most per scope). */
export const MAX_SCOPE_POINTS = 200_000;

export type ScopeBuffer = {
  readonly times: number[];
  readonly channels: Readonly<Record<ScopeChannel, number[]>>;
};

let project: string | null = null;
let buffers = new Map<string, ScopeBuffer>();
let version = 0;
const listeners = new Set<() => void>();

function changed() {
  version++;
  for (const listener of listeners) listener();
}

function clear() {
  if (buffers.size === 0) return;
  buffers = new Map();
  changed();
}

const emptyBuffer = (): ScopeBuffer => ({
  times: [],
  channels: { a: [], b: [], c: [], d: [] },
});

/** Appends without spreading (a 100 000-item spread can overflow the call stack). */
function append(target: number[], items: readonly number[]) {
  for (let i = 0; i < items.length; i++) target.push(items[i] as number);
}

/** Called with every snapshot from the worker (and the project being played). */
export function receiveScopeTrace(snapshot: HostSnapshot, circuitProject: string | null) {
  const trace = snapshot.circuit?.trace;
  if (snapshot.model !== CIRCUIT_MODEL || snapshot.state === "stopped" || !snapshot.circuit) {
    project = null;
    clear();
    return;
  }
  if (circuitProject !== project) {
    project = circuitProject;
    buffers = new Map();
  }
  if (!trace || trace.times.length === 0) return;
  for (const part of trace.parts) {
    let buffer = buffers.get(part.id) ?? emptyBuffer();
    const last = buffer.times[buffer.times.length - 1];
    // A new run from t = 0 (Reset, or the circuit changed): start a fresh buffer.
    if (last !== undefined && (trace.times[0] as number) < last) buffer = emptyBuffer();
    append(buffer.times, trace.times);
    for (const channel of SCOPE_CHANNELS)
      append(buffer.channels[channel], part.values[channel] ?? []);
    // Drop the oldest samples in big chunks (cheap), keeping at most MAX_SCOPE_POINTS.
    if (buffer.times.length > MAX_SCOPE_POINTS * 1.25) {
      const drop = buffer.times.length - MAX_SCOPE_POINTS;
      buffer.times.splice(0, drop);
      for (const channel of SCOPE_CHANNELS) buffer.channels[channel].splice(0, drop);
    }
    buffers.set(part.id, buffer);
  }
  changed();
}

/** The recording of one scope in the project being played, or null (not running). */
export function scopeBuffer(projectId: string | null, partId: string): ScopeBuffer | null {
  if (projectId === null || projectId !== project) return null;
  return buffers.get(partId) ?? null;
}

export function subscribeScopes(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function scopeVersion() {
  return version;
}
