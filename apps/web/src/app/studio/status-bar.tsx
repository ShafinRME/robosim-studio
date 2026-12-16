"use client";

import { APP_VERSION, formatLength, type MessageLevel } from "@robosim/core";
import { cn } from "@robosim/ui/lib/utils";
import {
  CircleAlert,
  CircleCheck,
  CircleX,
  Gauge,
  Info,
  MousePointer2,
  type LucideIcon,
} from "lucide-react";
import { memo, useEffect, useState } from "react";
import { frameRate, type FrameRate } from "../../lib/frame-rate";
import { useSchematicPrefs } from "../../lib/schematic-prefs";
import { SimStatus } from "./sim-controls";
import { useCanvasCursor, useStudioMessages, useStudioStatus } from "./studio-status";

const LEVEL: Record<MessageLevel, { icon: LucideIcon; className: string }> = {
  info: { icon: Info, className: "text-info" },
  success: { icon: CircleCheck, className: "text-success" },
  warning: { icon: CircleAlert, className: "text-warning" },
  error: { icon: CircleX, className: "text-danger" },
};

function CursorReadout() {
  const { cursor } = useCanvasCursor();
  const { lengthUnit } = useSchematicPrefs();
  return (
    <span
      className="tabular flex w-48 items-center gap-1.5"
      title="Pointer position on the schematic grid (View → Units: mm or inch)"
      data-testid="status-cursor"
    >
      <MousePointer2 className="size-3" aria-hidden />
      {cursor
        ? `X ${formatLength(cursor.x, lengthUnit)}  Y ${formatLength(cursor.y, lengthUnit)}`
        : "—"}
    </span>
  );
}

/**
 * Frames per second and the slowest frame of the last second (View ▸ Show frame rate, Day 31).
 * The text changes twice a second; the frame loop runs only while it is shown.
 */
function FrameRateReadout() {
  const [rate, setRate] = useState<FrameRate | null>(null);
  useEffect(() => {
    const times: number[] = [];
    let frame = requestAnimationFrame(function tick(now) {
      times.push(now);
      while (times.length > 2 && now - (times[0] as number) > 1000) times.shift();
      frame = requestAnimationFrame(tick);
    });
    const timer = setInterval(() => setRate(frameRate(times)), 500);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  }, []);
  return (
    <span
      className={cn(
        "tabular w-44 shrink-0 whitespace-nowrap",
        rate && (rate.fps < 30 ? "text-danger" : rate.fps < 55 ? "text-warning" : "text-success"),
      )}
      title="Frames per second and the slowest frame of the last second (View → Show frame rate)"
      data-testid="status-frame-rate"
    >
      {rate ? `${rate.fps} fps · slowest ${rate.slowestMs} ms` : "— fps"}
    </span>
  );
}

/** Bottom status bar: simulation state, latest message, canvas cursor, Low-end mode, version. */
export const StatusBar = memo(function StatusBar() {
  const { lowEnd, setLowEnd, lowEndAuto, lowEndReasons } = useStudioStatus();
  const { showFrameRate } = useSchematicPrefs();
  const messages = useStudioMessages();
  const autoWhy = lowEndAuto && lowEndReasons.length ? ` (${lowEndReasons.join(", ")})` : "";
  const latest = messages.at(-1);
  const level = latest ? LEVEL[latest.level] : null;

  return (
    <footer
      aria-label="Status bar"
      // Containment: the readouts here change many times a second; this keeps each change from
      // making the browser lay out and repaint the rest of the page.
      className="flex h-6 shrink-0 items-center gap-4 border-t bg-surface-1 px-3 font-mono text-2xs text-muted-foreground [contain:strict]"
    >
      <SimStatus />

      <span role="status" className="flex min-w-0 flex-1 items-center gap-1.5">
        {latest && level && (
          <>
            <level.icon className={cn("size-3 shrink-0", level.className)} aria-hidden />
            <span className="truncate" title={latest.text}>
              {latest.text}
            </span>
          </>
        )}
      </span>

      {showFrameRate ? <FrameRateReadout /> : null}
      <CursorReadout />

      <button
        type="button"
        aria-pressed={lowEnd}
        title={
          lowEnd
            ? `Low-end mode is on${autoWhy}: animations off, lighter updates. Click to turn it off.`
            : "Turn on Low-end mode for slower computers (animations off, lighter updates)."
        }
        onClick={() => setLowEnd(!lowEnd)}
        className={cn(
          "flex h-5 items-center gap-1 rounded-sm px-1.5 outline-none hover:bg-surface-3 hover:text-foreground focus-visible:outline-2",
          lowEnd && "text-highlight",
        )}
      >
        <Gauge className="size-3" aria-hidden />
        Low-end {lowEnd ? "on" : "off"}
        {lowEnd && lowEndAuto && <span className="text-faint-foreground">· auto</span>}
      </button>

      <span className="text-faint-foreground">v{APP_VERSION}</span>
    </footer>
  );
});
