"use client";

/**
 * Animated current-flow dots on the wires (ADR 015 §3). Dots move along each piece of wire in the
 * direction of conventional current (+ to −); their speed grows with the logarithm of the current,
 * so 1 µA and 1 A both move and still look different.
 *
 * Cheap to draw: one line per piece of wire whose dash pattern is a row of round dots, moved by a
 * CSS animation (Day 31) — React only re-renders the pieces whose current changed.
 */
import { CURRENT_DOTS_MIN, type WireCurrent } from "@robosim/core";
import { memo, useMemo } from "react";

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

/**
 * Pieces that carry enough current to show, each drawn from its smaller end (stable keys). Two wires
 * drawn over the same stretch are one piece on screen: the larger current is shown (Day 31; two
 * lines with one key made React warn on every update).
 */
export function dotPieces(currents: readonly WireCurrent[]): Piece[] {
  const byKey = new Map<string, { piece: Piece; current: number }>();
  for (const w of currents) {
    if (!(Math.abs(w.current) >= CURRENT_DOTS_MIN)) continue;
    const forward = w.x1 < w.x2 || (w.x1 === w.x2 && w.y1 < w.y2);
    const [x1, y1, x2, y2] = forward ? [w.x1, w.y1, w.x2, w.y2] : [w.x2, w.y2, w.x1, w.y1];
    const sign = (forward ? 1 : -1) * Math.sign(w.current);
    const key = `${x1},${y1},${x2},${y2}`;
    const current = Math.abs(w.current);
    if ((byKey.get(key)?.current ?? -1) >= current) continue;
    byKey.set(key, {
      piece: { key, x1, y1, x2, y2, velocity: sign * dotSpeed(w.current) },
      current,
    });
  }
  const pieces = [...byKey.values()].map((entry) => entry.piece);
  return pieces.length > MAX_DOT_PIECES ? [] : pieces;
}

/**
 * One piece's dots (memoized, Day 31). They move by a CSS animation of the dash offset: its
 * duration gives the speed and its direction the way the current flows, so nothing runs per frame
 * (a script setting 100 offsets every frame cost a slow laptop half its frames).
 */
const DotLine = memo(function DotLine({
  x1,
  y1,
  x2,
  y2,
  velocity,
  moving,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Mils per second along (x1, y1) → (x2, y2); negative runs backwards. */
  velocity: number;
  moving: boolean;
}) {
  return (
    <line
      data-velocity={velocity.toFixed(0)}
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      strokeLinecap="round"
      strokeDasharray={`0 ${SPACING}`}
      style={{
        stroke: "var(--highlight)",
        strokeWidth: DOT,
        animationName: "current-dots",
        animationDuration: `${(SPACING / Math.max(1, Math.abs(velocity))).toFixed(3)}s`,
        animationTimingFunction: "linear",
        animationIterationCount: "infinite",
        animationDirection: velocity < 0 ? "reverse" : "normal",
        animationPlayState: moving ? "running" : "paused",
      }}
    />
  );
});

export const CurrentDots = memo(function CurrentDots({
  currents,
  moving,
}: {
  currents: readonly WireCurrent[];
  /** False while the simulation is paused: the dots stay where they are. */
  moving: boolean;
}) {
  const pieces = useMemo(() => dotPieces(currents), [currents]);
  return (
    <g data-testid="current-dots" data-pieces={pieces.length} style={{ pointerEvents: "none" }}>
      {pieces.map((p) => (
        <DotLine
          key={p.key}
          x1={p.x1}
          y1={p.y1}
          x2={p.x2}
          y2={p.y2}
          velocity={Math.round(p.velocity)}
          moving={moving}
        />
      ))}
    </g>
  );
});
