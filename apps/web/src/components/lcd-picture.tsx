import type { DeviceScreen, LcdColor } from "@robosim/core";
import { memo, useMemo } from "react";
import { pixelPath } from "./oled-picture";

/** Glass, character cells and dots, with the backlight on and off. */
const LOOK = {
  blue: {
    on: { glass: "#2148e6", cell: "#1b3dcc", dots: "#f3f7ff" },
    off: { glass: "#101c4d", cell: "#0e1944", dots: "#4c609f" },
  },
  green: {
    on: { glass: "#a7cf31", cell: "#9cc329", dots: "#1a2710" },
    off: { glass: "#5f6d2c", cell: "#596629", dots: "#2c3617" },
  },
} as const;
const COLUMNS = 16;
const ROWS = 2;
/** The dots with the gaps between characters: 16 × 6 − 1 by 2 × 9 − 1. */
const DOTS_WIDE = COLUMNS * 6 - 1;
const DOTS_HIGH = ROWS * 9 - 1;

/**
 * A 16 × 2 text display (ADR 038 §3) in the box `x`, `y`, `width` × `height`: glass, cells and the
 * characters' dots. Without `screen` (not running) the glass is dark and empty.
 */
export const LcdPicture = memo(function LcdPicture({
  screen,
  color,
  x,
  y,
  width,
  height,
}: {
  screen: DeviceScreen | undefined;
  color: LcdColor;
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const path = useMemo(() => (screen?.bits ? pixelPath(screen) : ""), [screen]);
  const lit = screen !== undefined && screen.level > 0;
  const look = LOOK[color][lit ? "on" : "off"];
  const dot = Math.min((width - 60) / DOTS_WIDE, (height - 40) / DOTS_HIGH);
  const left = x + (width - dot * DOTS_WIDE) / 2;
  const top = y + (height - dot * DOTS_HIGH) / 2;
  return (
    <g
      data-lcd={screen ? (lit ? "on" : "off") : undefined}
      data-lcd-text={screen?.text?.map((line) => line.trimEnd()).join("\n")}
      style={{ pointerEvents: "none" }}
    >
      <rect x={x} y={y} width={width} height={height} rx={10} fill={look.glass} />
      <g transform={`translate(${left} ${top}) scale(${dot})`}>
        {Array.from({ length: COLUMNS * ROWS }, (_, i) => (
          <rect
            key={i}
            x={(i % COLUMNS) * 6}
            y={Math.floor(i / COLUMNS) * 9}
            width={5}
            height={8}
            fill={look.cell}
          />
        ))}
        <path d={path} fill={look.dots} />
      </g>
    </g>
  );
});
