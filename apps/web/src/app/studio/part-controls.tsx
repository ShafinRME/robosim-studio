"use client";

/**
 * On-canvas controls of interactive parts (ADR 017): a toggle for a switch, a press pad for a push
 * button, a slider for a pot's wiper, an LDR's light or a thermistor's temperature. They sit under
 * their part, follow it and the view, and never select or move the part. The grip at the chip's left
 * end drags the chip somewhere else (saved with the part, one undo step); double-click puts it back.
 *
 * Changes are project edits (saved, undoable); a whole drag, a burst of wheel turns or of arrow
 * keys is one undo step. A push button is held only while the mouse or key is down (never saved).
 */
import {
  MAX_CONTROL_OFFSET,
  componentFor,
  partBounds,
  scaleOf,
  projectEdits,
  toScreen,
  type Part,
  type ProjectStore,
  type PropertyDefinition,
  type Size,
  type Viewport,
} from "@robosim/core";
import { cn } from "@robosim/ui/lib/utils";
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { releaseAll, setHeld, useHeld } from "./held-controls";
import {
  SLIDER_FINE_STEP,
  SLIDER_PAGE,
  SLIDER_STEP,
  controlsOf,
  formatControlValue,
  sliderPosition,
  sliderValue,
  type PartControl,
} from "./part-control-values";

/** Mils below the symbol's box where the chip starts (clear of the value label). */
const CHIP_GAP_MILS = 110;
/** A press this close to the knob's centre grabs the knob instead of jumping (px). */
const KNOB_GRAB_PX = 8;
/** Wheel notches or key presses closer together than this are one undo step (ms). */
const BURST_MS = 600;

/** Keeps the pointer while it is held down, even off the control (ignored if the browser refuses). */
function capture(element: Element, pointerId: number) {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Not an active pointer (e.g. a synthetic event): the control still works without capture.
  }
}

/** A dragged chip snaps to this grid (mils). */
const CONTROL_SNAP_MILS = 10;
const clampOffset = (v: number) =>
  Math.max(
    -MAX_CONTROL_OFFSET,
    Math.min(MAX_CONTROL_OFFSET, Math.round(v / CONTROL_SNAP_MILS) * CONTROL_SNAP_MILS),
  );

/** The handle that moves a part's control chip; the chip follows the pointer, the edit lands on release. */
function Grip({
  part,
  scale,
  store,
  onDrag,
}: {
  part: Part;
  /** Screen pixels per mil. */
  scale: number;
  store: ProjectStore;
  /** The offset to show while dragging, or null when the drag ends. */
  onDrag: (offset: { x: number; y: number } | null) => void;
}) {
  const drag = useRef<{
    id: number;
    sx: number;
    sy: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const offsetOf = (event: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return null;
    return {
      x: clampOffset(d.x + (event.clientX - d.sx) / scale),
      y: clampOffset(d.y + (event.clientY - d.sy) / scale),
    };
  };
  const commit = (offset: { x: number; y: number } | null) => {
    try {
      store.getState().apply(projectEdits.setControlOffset(part.id, offset));
    } catch {
      // Refused (too far): the chip stays where the project has it.
    }
  };
  const name = part.name || part.type;
  return (
    <span
      role="button"
      tabIndex={-1}
      aria-label={`Move the control of ${name} (double-click: put it back)`}
      title="Drag to move · double-click to put back"
      data-control-grip={part.id}
      className="flex h-6 w-3 cursor-grab touch-none items-center justify-center rounded-l-full text-muted-foreground hover:text-foreground active:cursor-grabbing"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        capture(event.currentTarget, event.pointerId);
        const at = part.controlOffset ?? { x: 0, y: 0 };
        drag.current = {
          id: event.pointerId,
          sx: event.clientX,
          sy: event.clientY,
          x: at.x,
          y: at.y,
          moved: false,
        };
      }}
      onPointerMove={(event) => {
        const d = drag.current;
        if (!d || d.id !== event.pointerId) return;
        if (!d.moved && Math.hypot(event.clientX - d.sx, event.clientY - d.sy) < 3) return;
        d.moved = true;
        onDrag(offsetOf(event));
      }}
      onPointerUp={(event) => {
        const d = drag.current;
        if (!d || d.id !== event.pointerId) return;
        const offset = d.moved ? offsetOf(event) : null;
        drag.current = null;
        onDrag(null);
        if (offset) commit(offset);
      }}
      onPointerCancel={() => {
        drag.current = null;
        onDrag(null);
      }}
      onDoubleClick={() => {
        if (part.controlOffset) commit(null);
      }}
    >
      <svg width="6" height="12" viewBox="0 0 6 12" aria-hidden="true" fill="currentColor">
        <circle cx="1.5" cy="2" r="1" />
        <circle cx="4.5" cy="2" r="1" />
        <circle cx="1.5" cy="6" r="1" />
        <circle cx="4.5" cy="6" r="1" />
        <circle cx="1.5" cy="10" r="1" />
        <circle cx="4.5" cy="10" r="1" />
      </svg>
    </span>
  );
}

/** One part's chip, at its usual place under the symbol plus the saved (or dragged) offset. */
function PlacedChip({
  part,
  controls,
  viewport,
  size,
  store,
}: {
  part: Part;
  controls: PartControl[];
  viewport: Viewport;
  size: Size;
  store: ProjectStore;
}) {
  const [dragged, setDragged] = useState<{ x: number; y: number } | null>(null);
  const offset = dragged ?? part.controlOffset ?? { x: 0, y: 0 };
  const bounds = partBounds(part);
  const at = toScreen(viewport, {
    x: (bounds.minX + bounds.maxX) / 2 + offset.x,
    y: bounds.maxY + CHIP_GAP_MILS + offset.y,
  });
  if (
    !dragged &&
    (at.x < -150 || at.y < -40 || at.x > size.width + 150 || at.y > size.height + 10)
  ) {
    return null;
  }
  return (
    <div
      data-part-control={part.id}
      className="pointer-events-auto absolute flex -translate-x-1/2 items-center rounded-full bg-card shadow-panel"
      style={{ left: Math.round(at.x), top: Math.round(at.y) }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <Grip part={part} scale={scaleOf(viewport)} store={store} onDrag={setDragged} />
      <PartChip part={part} controls={controls} store={store} />
    </div>
  );
}

let gestureCounter = 0;
const newGesture = () => `control-${++gestureCounter}`;

/** Keys a control handles itself; others (Ctrl+Z, Tab) go on to the canvas and the studio. */
const stopKeys = (event: KeyboardEvent) => {
  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key !== "Tab") {
    event.stopPropagation();
  }
};

/** A stable function giving the gesture id of the current burst of wheel notches or key presses. */
function useBurst() {
  const last = useRef<{ at: number; id: string }>({ at: -Infinity, id: "" });
  return useCallback(() => {
    const now = performance.now();
    if (now - last.current.at > BURST_MS) last.current.id = newGesture();
    last.current.at = now;
    return last.current.id;
  }, []);
}

type SetValue = (value: boolean | number, merge?: string) => void;

function Toggle({ name, on, set }: { name: string; on: boolean; set: SetValue }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name} ${on ? "closed" : "open"}`}
      data-testid="control-toggle"
      className={cn(
        "flex h-5 items-center gap-1.5 rounded-full border px-1.5 font-mono text-2xs tracking-wide",
        "transition-colors focus-visible:ring-1 focus-visible:ring-brand focus-visible:outline-none",
        on
          ? "border-brand/60 bg-brand-soft text-foreground"
          : "border-border bg-surface-1 text-muted-foreground hover:text-foreground",
      )}
      onClick={() => set(!on)}
      onKeyDown={stopKeys}
    >
      <span
        aria-hidden
        className={cn(
          "relative h-2.5 w-4.5 rounded-full transition-colors",
          on ? "bg-brand" : "bg-muted-foreground/40",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-1.5 rounded-full bg-surface-1 transition-[left]",
            on ? "left-2.5" : "left-0.5",
          )}
        />
      </span>
      {on ? "ON" : "OFF"}
    </button>
  );
}

function Press({ part, keyName, name }: { part: string; keyName: string; name: string }) {
  const held = useHeld().get(part)?.has(keyName) ?? false;
  const hold = (down: boolean) => setHeld(part, keyName, down);
  return (
    <button
      type="button"
      aria-pressed={held}
      aria-label={`${name} — hold to press`}
      data-testid="control-press"
      className={cn(
        "flex h-5 items-center gap-1.5 rounded-full border px-2 font-mono text-2xs tracking-wide",
        "transition-colors focus-visible:ring-1 focus-visible:ring-brand focus-visible:outline-none",
        held
          ? "border-brand bg-brand text-brand-foreground"
          : "border-border bg-surface-1 text-muted-foreground hover:text-foreground",
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        hold(true);
        capture(event.currentTarget, event.pointerId);
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onLostPointerCapture={() => hold(false)}
      onBlur={() => hold(false)}
      onKeyDown={(event) => {
        stopKeys(event);
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault();
          hold(true);
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.stopPropagation();
          hold(false);
        }
      }}
    >
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full border",
          held ? "border-brand-foreground bg-brand-foreground" : "border-current",
        )}
      />
      {held ? "PRESSED" : "PRESS"}
    </button>
  );
}

function Slider({
  name,
  property,
  value,
  set,
}: {
  name: string;
  property: PropertyDefinition;
  value: number;
  set: SetValue;
}) {
  const track = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<string | null>(null);
  const burst = useBurst();
  const position = sliderPosition(property, value);
  const shown = formatControlValue(property, value);
  const latest = useRef({ position, set, property });
  useEffect(() => {
    latest.current = { position, set, property };
  });

  // A mouse can report 120+ moves a second: at most one edit per frame, with the newest position.
  const pending = useRef<{ x: number; frame: number } | null>(null);
  /**
   * Where on the track the pointer grabbed, relative to the knob: grabbing the knob itself never
   * moves it (the drag follows from there); a press elsewhere on the track jumps there.
   */
  const grab = useRef(0);
  const trackPosition = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    return { u: (clientX - rect.left) / rect.width, width: rect.width };
  };
  const applyMove = (clientX: number) => {
    const at = trackPosition(clientX);
    if (!at || !drag.current) return;
    latest.current.set(sliderValue(latest.current.property, at.u + grab.current), drag.current);
  };
  const startDrag = (clientX: number) => {
    const at = trackPosition(clientX);
    if (!at) return;
    const knob = latest.current.position;
    if (Math.abs(at.u - knob) * at.width <= KNOB_GRAB_PX) {
      grab.current = knob - at.u; // on the knob: keep its value until the pointer moves
      return;
    }
    grab.current = 0;
    applyMove(clientX);
  };
  const moveTo = (clientX: number) => {
    if (pending.current) {
      pending.current.x = clientX;
      return;
    }
    pending.current = {
      x: clientX,
      frame: requestAnimationFrame(() => {
        const x = pending.current?.x ?? clientX;
        pending.current = null;
        applyMove(x);
      }),
    };
  };
  const endDrag = () => {
    // The last position counts even if its frame has not come yet.
    if (pending.current) {
      cancelAnimationFrame(pending.current.frame);
      const { x } = pending.current;
      pending.current = null;
      applyMove(x);
    }
    drag.current = null;
  };
  useEffect(
    () => () => {
      if (pending.current) cancelAnimationFrame(pending.current.frame);
    },
    [],
  );

  // Wheel over the slider turns it (not the canvas zoom): a native, non-passive listener.
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.deltaY === 0) return;
      const { position: u, set: apply, property: p } = latest.current;
      const step = event.shiftKey ? SLIDER_FINE_STEP : SLIDER_STEP;
      const next = Math.min(1, Math.max(0, u + (event.deltaY < 0 ? step : -step)));
      // Notches can come faster than renders: the next one starts from here, not the last render.
      latest.current = { ...latest.current, position: next };
      apply(sliderValue(p, next), burst());
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [burst]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    stopKeys(event);
    const step = event.shiftKey ? SLIDER_FINE_STEP : SLIDER_STEP;
    const target: Record<string, number> = {
      ArrowRight: position + step,
      ArrowUp: position + step,
      ArrowLeft: position - step,
      ArrowDown: position - step,
      PageUp: position + SLIDER_PAGE,
      PageDown: position - SLIDER_PAGE,
      Home: 0,
      End: 1,
    };
    const next = target[event.key];
    if (next === undefined) return;
    event.preventDefault();
    set(sliderValue(property, next), burst());
  };

  return (
    <div
      ref={root}
      role="slider"
      tabIndex={0}
      aria-label={`${name} ${property.label.toLowerCase()}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(position * 100)}
      aria-valuetext={shown}
      data-testid="control-slider"
      className={cn(
        "flex h-5 items-center gap-1.5 rounded-full border border-border bg-surface-1 pr-1.5 pl-2",
        "focus-visible:ring-1 focus-visible:ring-brand focus-visible:outline-none",
      )}
      onKeyDown={onKeyDown}
    >
      <div
        ref={track}
        className="relative h-3 w-14 cursor-ew-resize touch-none"
        onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
          if (event.button !== 0) return;
          capture(event.currentTarget, event.pointerId);
          event.currentTarget.parentElement?.focus({ preventScroll: true });
          drag.current = newGesture();
          startDrag(event.clientX);
        }}
        onPointerMove={(event) => {
          if (drag.current) moveTo(event.clientX);
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted-foreground/25" />
        <div
          className="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-brand"
          style={{ width: `${position * 100}%` }}
        />
        <div
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand bg-surface-1 shadow-sm"
          style={{ left: `${position * 100}%` }}
        />
      </div>
      <span className="min-w-10 text-right font-mono text-2xs text-foreground tabular-nums">
        {shown}
      </span>
    </div>
  );
}

function PartChip({
  part,
  controls,
  store,
}: {
  part: Part;
  controls: PartControl[];
  store: ProjectStore;
}) {
  const name = part.name || part.type;
  const setter =
    (control: PartControl): SetValue =>
    (value, merge) => {
      const current = part.props[control.key] ?? control.property.default;
      if (current === value) return;
      try {
        const edit = projectEdits.setPartProp(part.id, control.key, value);
        store.getState().apply({
          ...edit,
          label:
            control.kind === "toggle" ? "Toggle" : `Set ${control.property.label.toLowerCase()} of`,
          ...(merge ? { merge: `${part.id}:${control.key}:${merge}` } : {}),
        });
      } catch {
        // A refused value changes nothing; the control shows the value the project has.
      }
    };
  return (
    <div className="flex items-center gap-1">
      {controls.map((control) => {
        const value = part.props[control.key] ?? control.property.default;
        if (control.kind === "press") {
          return <Press key={control.key} part={part.id} keyName={control.key} name={name} />;
        }
        if (control.kind === "toggle") {
          return <Toggle key={control.key} name={name} on={value === true} set={setter(control)} />;
        }
        return (
          <Slider
            key={control.key}
            name={name}
            property={control.property}
            value={typeof value === "number" ? value : 0}
            set={setter(control)}
          />
        );
      })}
    </div>
  );
}

/** The controls of every interactive part in view. */
export const PartControls = memo(function PartControls({
  parts,
  viewport,
  size,
  store,
  hidden,
}: {
  parts: readonly Part[];
  viewport: Viewport;
  size: Size;
  store: ProjectStore;
  /** While panning, dragging parts or zoomed out too far to use them. */
  hidden: boolean;
}) {
  // A held button lets go when the window loses focus or the canvas goes away.
  useEffect(() => {
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("blur", releaseAll);
      releaseAll();
    };
  }, []);
  if (hidden) return null;
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="part-controls">
      {parts.map((part) => {
        const controls = controlsOf(componentFor(part.type));
        if (controls.length === 0) return null;
        return (
          <PlacedChip
            key={part.id}
            part={part}
            controls={controls}
            viewport={viewport}
            size={size}
            store={store}
          />
        );
      })}
    </div>
  );
});
