import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A function that keeps its identity for the component's whole life but always calls the newest
 * `callback`. Handing it to a `memo` child stops that child from re-rendering only because the
 * parent made a new arrow function (Day 31: the canvas toolbars re-rendered on every mouse move).
 * Call it from event handlers only, never while rendering.
 */
export function useStableCallback<A extends unknown[], R>(
  callback: (...args: A) => R,
): (...args: A) => R {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}
