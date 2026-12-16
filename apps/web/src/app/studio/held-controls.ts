/**
 * Buttons held down right now (ADR 017): run-time only, never saved and never in the undo history.
 * The canvas presses and releases; the live results and Run read the drawing with them applied.
 */
import { useSyncExternalStore } from "react";

type Held = ReadonlyMap<string, ReadonlySet<string>>;

let held: Held = new Map();
const listeners = new Set<() => void>();

function publish(next: Held) {
  held = next;
  for (const listener of listeners) listener();
}

/** Holds (`down`) or releases a momentary property of a part. */
export function setHeld(part: string, key: string, down: boolean): void {
  const keys = new Set(held.get(part) ?? []);
  if (keys.has(key) === down) return;
  if (down) keys.add(key);
  else keys.delete(key);
  const next = new Map(held);
  if (keys.size) next.set(part, keys);
  else next.delete(part);
  publish(next);
}

/** Lets go of everything (the window lost focus, the project changed). */
export function releaseAll(): void {
  if (held.size) publish(new Map());
}

export function getHeld(): Held {
  return held;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const EMPTY: Held = new Map();

export function useHeld(): Held {
  return useSyncExternalStore(subscribe, getHeld, () => EMPTY);
}
