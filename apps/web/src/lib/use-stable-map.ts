import { useState } from "react";

/** Equal plain data: primitives, arrays and plain objects compared by content. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      sameData((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

/**
 * Returns `next` with unchanged entries replaced by the objects seen last time, or the last map
 * itself when nothing changed. The result always has the content of `next`; only identities are
 * reused, so a render React throws away cannot make it wrong.
 */
export function createMapStabilizer<T>() {
  let last: ReadonlyMap<string, T> | null = null;
  return (next: ReadonlyMap<string, T>): ReadonlyMap<string, T> => {
    const old = last;
    if (!old || old === next) return (last = next);
    let changed = old.size !== next.size;
    const merged = new Map<string, T>();
    for (const [key, value] of next) {
      const before = old.get(key);
      if (before !== undefined && sameData(before, value)) merged.set(key, before);
      else {
        merged.set(key, value);
        changed = true;
      }
    }
    return (last = changed ? merged : old);
  };
}

/**
 * Keeps unchanged entries as the same objects, and the whole map when nothing changed (Day 31).
 * The live values are rebuilt ~10 times a second while Run plays; with stable entries a memoized
 * part re-renders only when what it shows has really changed.
 */
export function useStableMap<T>(next: ReadonlyMap<string, T>): ReadonlyMap<string, T> {
  const [stabilize] = useState(createMapStabilizer<T>);
  return stabilize(next);
}
