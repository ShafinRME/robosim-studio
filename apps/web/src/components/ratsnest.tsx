/**
 * Ratsnest lines (ADR 022): thin dashed straight lines between pins that one view connects and the
 * other does not yet. Amber: still to build / draw; red: a conflict. Drawn in world units.
 */
export interface DrawnRatsnestLine {
  readonly key: string;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly conflict: boolean;
}

/** Distance from p to the segment a–b. */
export function distanceToLine(
  p: { readonly x: number; readonly y: number },
  a: readonly [number, number],
  b: readonly [number, number],
) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a[0] + t * dx), p.y - (a[1] + t * dy));
}

/** The line under p (within `tolerance`), the closest one. */
export function hitRatsnest<T extends Pick<DrawnRatsnestLine, "from" | "to">>(
  lines: readonly T[],
  p: { readonly x: number; readonly y: number },
  tolerance: number,
): T | null {
  let best: { d: number; line: T } | null = null;
  for (const line of lines) {
    const d = distanceToLine(p, line.from, line.to);
    if (d <= tolerance && (!best || d < best.d)) best = { d, line };
  }
  return best?.line ?? null;
}

export function RatsnestLayer({
  lines,
  width,
  hovered,
  testId,
}: {
  readonly lines: readonly DrawnRatsnestLine[];
  /** Stroke width in world units (thin at every zoom). */
  readonly width: number;
  readonly hovered?: string | null;
  readonly testId: string;
}) {
  if (!lines.length) return null;
  return (
    <g data-testid={testId} data-count={lines.length} style={{ pointerEvents: "none" }}>
      {lines.map((line) => {
        const color = line.conflict ? "var(--danger)" : "var(--warning)";
        const w = hovered === line.key ? width * 2.2 : width;
        return (
          <g key={line.key} data-conflict={line.conflict || undefined}>
            <line
              x1={line.from[0]}
              y1={line.from[1]}
              x2={line.to[0]}
              y2={line.to[1]}
              stroke={color}
              strokeWidth={w}
              strokeDasharray={`${width * 4} ${width * 3}`}
              strokeLinecap="round"
            />
            <circle cx={line.from[0]} cy={line.from[1]} r={width * 2.2} fill={color} />
            <circle cx={line.to[0]} cy={line.to[1]} r={width * 2.2} fill={color} />
          </g>
        );
      })}
    </g>
  );
}
