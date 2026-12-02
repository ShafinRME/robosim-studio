"use client";

/**
 * Animated current-flow dots on the wires (ADR 015 §3). Dots move along each piece of wire in the
 * direction of conventional current (+ to −); their speed grows with the logarithm of the current,
 * so 1 µA and 1 A both move and still look different.
 *
 * Cheap to draw: one line per piece of wire whose dash pattern is a row of round dots. A single
 * requestAnimationFrame loop moves every pattern by setting its dash offset directly — React only
 * re-renders when the currents change (DC results, or ~30 times a second while Run plays).
 */
import { CURRENT_DOTS_MIN, type WireCurrent } from "@robosim/core";
import { memo, useEffect, useMemo, useRef } from "react";

/** Distance between dots and their diameter (mils). */
const SPACING = 100;
const DOT = 22;
/** More moving pieces than this and the dots stay off (a huge drawing, ADR 015). */
export const MAX_DOT_PIECES = 2000;

/** Speed in mils per second: 60 at 1 nA, +50 per decade, at most 600. */
export function dotSpeed(current: number): number {
  const decades = Math.log10(Math.abs(current) / CURRENT_DOTS_MIN);
  return Math.min(600, 60 + 50 * Math.max(0, decades));
}

type Piece = {
  readonly key: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  /** Mils per second along (x1, y1) → (x2, y2); negative runs backwards. */
  readonly velocity: number;
};

/** Pieces that carry enough current to show, each drawn from its smaller end (stable keys). */
export function dotPieces(currents: readonly WireCurrent[]): Piece[] {
  const pieces: Piece[] = [];
  for (const w of currents) {
    if (!(Math.abs(w.current) >= CURRENT_DOTS_MIN)) continue;
    const forward = w.x1 < w.x2 || (w.x1 === w.x2 && w.y1 < w.y2);
    const [x1, y1, x2, y2] = forward ? [w.x1, w.y1, w.x2, w.y2] : [w.x2, w.y2, w.x1, w.y1];
    const sign = (forward ? 1 : -1) * Math.sign(w.current);
    pieces.push({
      key: `${x1},${y1},${x2},${y2}`,
      x1,
      y1,
      x2,
      y2,
      velocity: sign * dotSpeed(w.current),
    });
  }
  return pieces.length > MAX_DOT_PIECES ? [] : pieces;
}

export const CurrentDots = memo(function CurrentDots({
  currents,
  moving,
}: {
  currents: readonly WireCurrent[];
  /** False while the simulation is paused: the dots stay where they are. */
  moving: boolean;
}) {
  const pieces = useMemo(() => dotPieces(currents), [currents]);
  const elements = useRef(new Map<string, SVGLineElement>());
  const phases = useRef(new Map<string, number>());
  const velocities = useRef(new Map<string, number>());

  useEffect(() => {
    const next = new Map(pieces.map((p) => [p.key, p.velocity]));
    velocities.current = next;
    for (const key of phases.current.keys()) if (!next.has(key)) phases.current.delete(key);
  }, [pieces]);

  useEffect(() => {
    if (!moving) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); // a background tab does not jump
      last = now;
      for (const [key, velocity] of velocities.current) {
        const phase =
          ((((phases.current.get(key) ?? 0) + velocity * dt) % SPACING) + SPACING) % SPACING;
        phases.current.set(key, phase);
        elements.current.get(key)?.style.setProperty("stroke-dashoffset", String(-phase));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving]);

  return (
    <g data-testid="current-dots" data-pieces={pieces.length} style={{ pointerEvents: "none" }}>
      {pieces.map((p) => (
        <line
          key={p.key}
          ref={(element) => {
            if (element) elements.current.set(p.key, element);
            else elements.current.delete(p.key);
          }}
          data-velocity={p.velocity.toFixed(0)}
          x1={p.x1}
          y1={p.y1}
          x2={p.x2}
          y2={p.y2}
          strokeLinecap="round"
          strokeDasharray={`0 ${SPACING}`}
          strokeDashoffset={-(phases.current.get(p.key) ?? 0)}
          style={{ stroke: "var(--highlight)", strokeWidth: DOT }}
        />
      ))}
    </g>
  );
});
