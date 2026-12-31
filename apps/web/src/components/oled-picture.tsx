import type { DeviceScreen, OledColor } from "@robosim/core";
import { memo, useMemo } from "react";

/** Light of the pixels; a yellow-and-blue panel has its top 16 rows yellow. */
const LIGHT = { white: "#f4f8ff", blue: "#4fb4ff", yellow: "#ffd83d" } as const;
const YELLOW_ROWS = 16;

/** The lit pixels of rows `from` to `to` as one path, a rectangle per run of lit pixels. */
export function pixelPath(screen: DeviceScreen, from = 0, to = screen.height): string {
  const { width, bits } = screen;
  const bytes = width / 8;
  let path = "";
  for (let y = from; y < to; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const lit = x < width && ((bits.charCodeAt(y * bytes + (x >> 3)) >> (7 - (x & 7))) & 1) === 1;
      if (lit && start < 0) start = x;
      if (!lit && start >= 0) {
        path += `M${start} ${y}h${x - start}v1H${start}z`;
        start = -1;
      }
    }
  }
  return path;
}

/** What an OLED shows (ADR 037 §3), as SVG in the box `x`, `y`, `width` × `height`. */
export const OledPicture = memo(function OledPicture({
  screen,
  color,
  x,
  y,
  width,
  height,
}: {
  screen: DeviceScreen;
  color: OledColor;
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const [top, rest] = useMemo(
    () =>
      screen.level > 0
        ? [pixelPath(screen, 0, YELLOW_ROWS), pixelPath(screen, YELLOW_ROWS)]
        : ["", ""],
    [screen],
  );
  const main = color === "white" ? LIGHT.white : LIGHT.blue;
  return (
    <g data-oled={screen.level > 0 ? "on" : "off"} style={{ pointerEvents: "none" }}>
      <rect x={x} y={y} width={width} height={height} rx={8} fill="#07090d" />
      <g
        transform={`translate(${x} ${y}) scale(${width / screen.width} ${height / screen.height})`}
        opacity={screen.level}
      >
        <path d={top} fill={color === "yellow-blue" ? LIGHT.yellow : main} />
        <path d={rest} fill={main} />
      </g>
    </g>
  );
});
