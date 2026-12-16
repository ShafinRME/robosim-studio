"use client";

/**
 * The zoom level in a view's zoom bar (Canvas and Breadboard), also a field: type a percentage and
 * press Enter.
 */
import { MAX_ZOOM, MIN_ZOOM, parseZoomPercent } from "@robosim/core";
import { useState } from "react";

function percent(zoom: number): string {
  return `${Math.round(zoom * 100)} %`;
}

/** The zoom range as people read it: "10 % to 3 200 %". */
export const ZOOM_RANGE = `${Math.round(MIN_ZOOM * 100)} % to ${(MAX_ZOOM * 100).toLocaleString("en-US").replace(",", " ")} %`;

/**
 * The zoom level in the zoom bar, also a field: type a percentage and press Enter. A value outside
 * the zoom range (or not a number) is not applied; the field shows the current zoom again.
 */
export function ZoomField({
  zoom,
  onZoom,
  onRefuse,
  onDone,
  testId = "zoom-level",
}: {
  zoom: number;
  /** Test id (each view has its own field). */
  testId?: string;
  onZoom: (zoom: number) => void;
  onRefuse: () => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = percent(zoom);
  const apply = () => {
    if (draft === null) return;
    const next = parseZoomPercent(draft);
    setDraft(null);
    if (next === null) onRefuse();
    else onZoom(next);
  };
  return (
    <input
      name="zoom"
      type="text"
      inputMode="decimal"
      spellCheck={false}
      autoComplete="off"
      maxLength={10}
      aria-label={`Zoom level in percent (${ZOOM_RANGE})`}
      title={`Type a zoom from ${ZOOM_RANGE} and press Enter`}
      data-testid={testId}
      value={draft ?? shown}
      onFocus={(event) => {
        setDraft(String(Math.round(zoom * 100)));
        const field = event.currentTarget;
        // Only while still focused: select() focuses an input, which would pull focus back after
        // a fast Enter (seen on slow CI machines).
        requestAnimationFrame(() => {
          if (document.activeElement === field) field.select();
        });
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        // Typing here is not a canvas shortcut (+, −, digits, arrows).
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          apply();
          onDone();
        } else if (event.key === "Escape") {
          event.preventDefault();
          setDraft(null);
          onDone();
        }
      }}
      className="h-(--control-h) w-16 rounded-md bg-transparent px-1 text-center font-mono text-2xs text-foreground tabular-nums outline-none hover:bg-surface-3 focus-visible:bg-canvas focus-visible:ring-2 focus-visible:ring-brand"
    />
  );
}
