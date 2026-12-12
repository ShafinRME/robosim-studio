"use client";

/**
 * The breadboard view (ADR 021): the same project's parts on a breadboard. Parts snap to holes
 * (100-mil pitch); hovering a hole lights up the strip it belongs to; pins in a hole are ringed
 * green, pins in no hole orange, two leads in one hole red. The strips feed the netlist, so a
 * circuit built here simulates (ADR 021 §1).
 *
 * Pointer: click selects, drag moves (snapped), drag on the board or the background pans, wheel
 * zooms. Keys: R rotate, Delete delete, Esc cancel. Placing: a part from the Parts panel (click or
 * drag), or one of the schematic's parts from the "Not on the breadboard" tray.
 */
import {
  BREADBOARD_PITCH as P,
  boardBoundsOf,
  boardRect,
  breadboardConnectivity,
  breadboardOf,
  createPart,
  fitBounds,
  footprintFor,
  holeAt,
  holeIndex,
  holesOf,
  newId,
  partBounds,
  partFor,
  projectEdits,
  ProjectEditError,
  scaleOf,
  stepZoom,
  toWorld,
  unionRects,
  wheelZoom,
  zoomTo,
  type BoardPlacement,
  type Hole,
  type Part,
  type Point,
  type ProjectEdit,
  type Rect,
  type Size,
  type Viewport,
} from "@robosim/core";
import { cn } from "@robosim/ui/lib/utils";
import { Maximize, Minus, Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { BoardArt, JumperArt, PartArt } from "../../components/breadboard/breadboard-art";
import {
  PART_DRAG_TYPE,
  decodePartDrag,
  getActiveDrag,
  setActiveView,
  setPlaceHandler,
} from "./part-placement";
import { rememberPart } from "./recent-parts";
import { setSelection, useSelection } from "./schematic-selection";
import { useActiveProject } from "./studio-project";
import { useStudioStatus } from "./studio-status";

type Placing =
  | { readonly kind: "new"; readonly type: string; readonly props?: Part["props"] }
  | { readonly kind: "existing"; readonly id: string };

type Drag =
  | { readonly kind: "pan"; readonly last: Point; readonly pointer: number }
  | {
      readonly kind: "move";
      readonly ids: readonly string[];
      readonly start: Point;
      readonly pointer: number;
    };

const snap = (v: number) => Math.round(v / P) * P;
const inside = (r: Rect, p: Point) =>
  p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;
const holeKey = (x: number, y: number) => `${x},${y}`;

/** Where the footprint's origin goes so its body sits around the pointer. */
function originFor(type: string, at: Point, rotation: BoardPlacement["rotation"]): Point {
  const fp = footprintFor(type);
  if (!fp) return { x: snap(at.x), y: snap(at.y) };
  const pins = Object.values(fp.pins);
  const cx = (Math.min(...pins.map((p) => p[0])) + Math.max(...pins.map((p) => p[0]))) / 2;
  const cy = (Math.min(...pins.map((p) => p[1])) + Math.max(...pins.map((p) => p[1]))) / 2;
  const [rx, ry] =
    rotation === 90
      ? [-cy, cx]
      : rotation === 180
        ? [-cx, -cy]
        : rotation === 270
          ? [cy, -cx]
          : [cx, cy];
  return { x: snap(at.x - rx * P), y: snap(at.y - ry * P) };
}

export function BreadboardCanvas() {
  const { store, state } = useActiveProject();
  const project = state?.project;
  const projectId = project?.id ?? null;
  const parts = project?.parts;
  const breadboard = useMemo(() => (project ? breadboardOf(project) : null), [project]);
  const selected = useSelection(projectId);
  const { post, lowEnd } = useStudioStatus();

  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [ghostRotation, setGhostRotation] = useState<BoardPlacement["rotation"]>(0);
  const [moveDelta, setMoveDelta] = useState<Point | null>(null);
  const drag = useRef<Drag | null>(null);
  /** What is being dragged, for drawing (the ref holds the live pointer data). */
  const [dragging, setDragging] = useState<{ kind: Drag["kind"]; ids: readonly string[] } | null>(
    null,
  );
  const fittedFor = useRef<string | null>(null);

  // The surface appears only once there is a project: observe it when it mounts.
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const attach = useCallback((el: HTMLDivElement | null) => {
    ref.current = el;
    setSurface(el);
  }, []);
  useLayoutEffect(() => {
    const el = surface;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [surface]);

  const onBoard = useMemo(() => (parts ?? []).filter((p) => p.board), [parts]);
  const offBoard = useMemo(
    () => (parts ?? []).filter((p) => !p.board && footprintFor(p.type)),
    [parts],
  );
  const connectivity = useMemo(
    () => (breadboard ? breadboardConnectivity(onBoard, breadboard) : null),
    [onBoard, breadboard],
  );
  const holes = useMemo(() => (breadboard ? holeIndex(breadboard.boards) : null), [breadboard]);
  const stripHoles = useMemo(() => {
    const map = new Map<string, Hole[]>();
    for (const board of breadboard?.boards ?? []) {
      for (const hole of holesOf(board))
        map.set(hole.strip, [...(map.get(hole.strip) ?? []), hole]);
    }
    return map;
  }, [breadboard]);

  const bounds = useMemo(
    () =>
      unionRects([
        ...(breadboard?.boards ?? []).map(boardRect),
        ...onBoard.map((p) => boardBoundsOf(p)).filter((r): r is Rect => r !== null),
      ]),
    [breadboard, onBoard],
  );
  // Fit the board once per project, when the panel has a size.
  useEffect(() => {
    if (!size.width || !size.height || fittedFor.current === projectId) return;
    fittedFor.current = projectId;
    setViewport(fitBounds(bounds, size, 40, 2));
  }, [size, bounds, projectId]);

  const fit = () => setViewport(fitBounds(bounds, size, 40, 2));
  const world = useCallback(
    (event: { clientX: number; clientY: number }): Point | null => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect || !viewport) return null;
      return toWorld(viewport, { x: event.clientX - rect.left, y: event.clientY - rect.top });
    },
    [viewport],
  );

  const apply = useCallback(
    (edit: ProjectEdit) => {
      if (!store) return false;
      try {
        return store.getState().apply(edit);
      } catch (error) {
        if (error instanceof ProjectEditError) {
          post("warning", error.message);
          return false;
        }
        throw error;
      }
    },
    [store, post],
  );

  // Parts from the Parts panel come here when the breadboard is the active view.
  const startPlacing = useCallback((next: Placing) => {
    setPlacing(next);
    setGhostRotation(0);
    ref.current?.focus();
  }, []);
  useEffect(
    () =>
      setPlaceHandler(({ type, props }) => {
        if (!partFor(type) || !footprintFor(type)) return false;
        startPlacing({ kind: "new", type, ...(props ? { props } : {}) });
        return true;
      }, "breadboard"),
    [startPlacing],
  );

  /** A free place in the schematic for a part added on the breadboard: right of the drawing. */
  const schematicSpot = (): Point => {
    const r = unionRects((parts ?? []).map(partBounds));
    return r ? { x: snap(r.maxX + 600), y: snap(r.minY + 200) } : { x: 0, y: 0 };
  };

  const place = (at: Point, what: Placing = placing as Placing) => {
    if (!what || !store || !parts) return;
    if (what.kind === "existing") {
      const part = parts.find((p) => p.id === what.id);
      if (!part) return;
      const origin = originFor(part.type, at, ghostRotation);
      if (apply(projectEdits.placeOnBoard(part.id, { ...origin, rotation: ghostRotation })))
        setSelection(projectId, [part.id]);
    } else {
      const origin = originFor(what.type, at, ghostRotation);
      const part = createPart(what.type, schematicSpot(), parts, { id: newId() });
      const placed: Part = {
        ...part,
        props: { ...part.props, ...what.props },
        board: { ...origin, rotation: ghostRotation },
      };
      if (apply(projectEdits.addPart(placed))) {
        rememberPart(what.type);
        setSelection(projectId, [placed.id]);
      }
    }
    setPlacing(null);
  };

  const hitPart = (p: Point): Part | null => {
    for (let i = onBoard.length - 1; i >= 0; i--) {
      const part = onBoard[i] as Part;
      const r = boardBoundsOf(part);
      if (
        r &&
        inside({ minX: r.minX - 30, minY: r.minY - 30, maxX: r.maxX + 30, maxY: r.maxY + 30 }, p)
      )
        return part;
    }
    return null;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    setActiveView("breadboard");
    ref.current?.focus();
    const p = world(event);
    if (!p) return;
    if (placing && event.button === 0) {
      place(p);
      return;
    }
    const hit = event.button === 0 ? hitPart(p) : null;
    if (hit) {
      const ids = event.shiftKey
        ? selected.includes(hit.id)
          ? selected.filter((id) => id !== hit.id)
          : [...selected, hit.id]
        : selected.includes(hit.id)
          ? selected
          : [hit.id];
      setSelection(projectId, ids);
      drag.current = { kind: "move", ids, start: p, pointer: event.pointerId };
      setDragging({ kind: "move", ids });
    } else {
      if (event.button === 0 && !event.shiftKey) setSelection(projectId, []);
      drag.current = {
        kind: "pan",
        last: { x: event.clientX, y: event.clientY },
        pointer: event.pointerId,
      };
      setDragging({ kind: "pan", ids: [] });
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const p = world(event);
    setPointer(p);
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    if (d.kind === "pan") {
      const dx = event.clientX - d.last.x;
      const dy = event.clientY - d.last.y;
      drag.current = { ...d, last: { x: event.clientX, y: event.clientY } };
      setViewport((v) =>
        v
          ? { ...v, originX: v.originX - dx / scaleOf(v), originY: v.originY - dy / scaleOf(v) }
          : v,
      );
    } else if (p) {
      const delta = { x: snap(p.x - d.start.x), y: snap(p.y - d.start.y) };
      setMoveDelta((old) => (old && old.x === delta.x && old.y === delta.y ? old : delta));
    }
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (d?.kind === "move" && moveDelta && (moveDelta.x || moveDelta.y)) {
      apply(projectEdits.moveOnBoard(d.ids, moveDelta.x, moveDelta.y));
    }
    setMoveDelta(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const key = event.key.toLowerCase();
    if (key === "escape") {
      setPlacing(null);
      setSelection(projectId, []);
    } else if (key === "r" && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (placing) setGhostRotation((r) => ((r + 90) % 360) as BoardPlacement["rotation"]);
      else if (selected.length) apply(projectEdits.rotateOnBoard(selected));
    } else if ((key === "delete" || key === "backspace") && selected.length && !placing) {
      event.preventDefault();
      apply(projectEdits.removeParts(selected));
      setSelection(projectId, []);
    }
  };

  // Wheel zoom about the pointer (a native listener: React's is passive).
  useEffect(() => {
    const el = surface;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setViewport((v) => (v ? wheelZoom(v, event.deltaY, screen) : v));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [surface]);

  // Hover: the hole under the pointer and its strip (strips joined by jumpers light up together).
  const hovered =
    pointer && holes && !dragging ? holeAt(holes, snap(pointer.x), snap(pointer.y)) : undefined;
  // The nearest grid point (every point of a hole’s cell counts).
  const hoverNear = Boolean(hovered);
  const litPath = useMemo(() => {
    if (!hovered || !hoverNear || !connectivity) return "";
    const group = connectivity.groupOfStrip(hovered.strip);
    const out: string[] = [];
    for (const [strip, list] of stripHoles) {
      if (connectivity.groupOfStrip(strip) !== group) continue;
      for (const h of list) out.push(`M${h.x - 22} ${h.y - 22}h44v44h-44z`);
    }
    return out.join("");
  }, [hovered, hoverNear, connectivity, stripHoles]);

  const ghost: Pick<Part, "id" | "type" | "name" | "props" | "board"> | null = useMemo(() => {
    if (!placing || !pointer) return null;
    const existing =
      placing.kind === "existing" ? parts?.find((p) => p.id === placing.id) : undefined;
    const type = existing?.type ?? (placing.kind === "new" ? placing.type : "");
    if (!type) return null;
    const origin = originFor(type, pointer, ghostRotation);
    const props =
      existing?.props ?? (placing.kind === "new" ? { ...defaultsOf(type), ...placing.props } : {});
    return {
      id: "ghost",
      type,
      name: existing?.name ?? "",
      props,
      board: { ...origin, rotation: ghostRotation },
    };
  }, [placing, pointer, ghostRotation, parts]);

  // Pin markers: green in a hole, orange in none, red when two leads share a hole.
  const pinMarks = useMemo(() => {
    if (!connectivity) return null;
    return connectivity.pins.map((pin) => {
      const share = connectivity.occupied.get(holeKey(pin.x, pin.y))?.length ?? 0;
      const inHole = connectivity.pinHoles.has(`${pin.part}\u0000${pin.pin}`);
      const cls = share > 1 ? "#d23a2f" : inHole ? undefined : "#ee8a1d";
      return { key: `${pin.part}:${pin.pin}`, ...pin, cls };
    });
  }, [connectivity]);

  const scale = viewport ? scaleOf(viewport) : 1;
  const transform = viewport
    ? `scale(${scale}) translate(${-viewport.originX} ${-viewport.originY})`
    : undefined;
  const moving = new Set(dragging?.kind === "move" ? dragging.ids : []);
  const placedCount = onBoard.length;
  const board = breadboard?.boards[0];

  if (!project || !breadboard) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        No project
      </div>
    );
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-canvas"
      data-testid="breadboard-canvas"
    >
      <div
        ref={attach}
        role="application"
        aria-label="Breadboard"
        tabIndex={0}
        className={cn(
          "absolute inset-0 outline-none",
          placing
            ? "cursor-crosshair"
            : dragging?.kind === "pan"
              ? "cursor-grabbing"
              : "cursor-default",
          !lowEnd && !placing && "bb-hover",
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => setPointer(null)}
        onKeyDown={onKeyDown}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(PART_DRAG_TYPE)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          const request = getActiveDrag();
          if (request && (!placing || placing.kind !== "new" || placing.type !== request.type))
            setPlacing({
              kind: "new",
              type: request.type,
              ...(request.props ? { props: request.props } : {}),
            });
          setPointer(world(event));
        }}
        onDragLeave={() => setPlacing(null)}
        onDrop={(event) => {
          event.preventDefault();
          setActiveView("breadboard");
          const request = decodePartDrag(event.dataTransfer.getData(PART_DRAG_TYPE));
          const at = world(event);
          if (!request || !at || !footprintFor(request.type)) return setPlacing(null);
          place(at, {
            kind: "new",
            type: request.type,
            ...(request.props ? { props: request.props } : {}),
          });
        }}
      >
        <svg className="absolute inset-0 h-full w-full" aria-hidden>
          <g transform={transform}>
            {breadboard.boards.map((b) => (
              <BoardArt key={b.id} board={b} />
            ))}
            {litPath ? <path d={litPath} className="bb-strip" /> : null}
            {breadboard.jumpers.map((j) => (
              <JumperArt key={j.id} jumper={j} />
            ))}
            {onBoard.map((part) => {
              const shifted =
                moving.has(part.id) && moveDelta && part.board
                  ? {
                      ...part,
                      board: {
                        ...part.board,
                        x: part.board.x + moveDelta.x,
                        y: part.board.y + moveDelta.y,
                      },
                    }
                  : part;
              return <PartArt key={part.id} part={shifted} selected={selected.includes(part.id)} />;
            })}
            {moveDelta
              ? null
              : pinMarks?.map((m) =>
                  m.cls ? (
                    <circle
                      key={m.key}
                      cx={m.x}
                      cy={m.y}
                      r={34}
                      fill="none"
                      stroke={m.cls}
                      strokeWidth={12}
                    />
                  ) : (
                    <circle key={m.key} cx={m.x} cy={m.y} r={30} className="bb-pin-in" />
                  ),
                )}
            {ghost ? <PartArt part={ghost} selected={false} ghost /> : null}
          </g>
        </svg>
      </div>

      <div className="pointer-events-none absolute top-2 left-3 font-mono text-2xs tracking-wide text-muted-foreground uppercase">
        Breadboard · {board?.size === "full" ? "full size (830)" : "half size (400)"} ·{" "}
        {placedCount} {placedCount === 1 ? "part" : "parts"} on it
        {placing ? " · click a hole to place, R turns, Esc cancels" : ""}
      </div>

      {hovered && hoverNear && pointer && viewport ? (
        <div
          className="pointer-events-none absolute rounded bg-popover px-1.5 py-0.5 font-mono text-2xs text-popover-foreground shadow"
          style={{
            left: (hovered.x - viewport.originX) * scale + 14,
            top: (hovered.y - viewport.originY) * scale - 30,
          }}
          data-testid="breadboard-hole"
        >
          {hovered.name}
        </div>
      ) : null}

      {offBoard.length ? (
        <div className="absolute bottom-2 left-2 flex max-w-[70%] flex-wrap items-center gap-1 rounded-md border bg-surface-1/90 px-2 py-1 text-2xs shadow-panel">
          <span className="text-muted-foreground">Not on the breadboard:</span>
          {offBoard.slice(0, 24).map((part) => (
            <button
              key={part.id}
              type="button"
              className={cn(
                "rounded border px-1.5 py-0.5 font-mono hover:border-brand hover:text-brand",
                placing?.kind === "existing" && placing.id === part.id && "border-brand text-brand",
              )}
              onClick={() => startPlacing({ kind: "existing", id: part.id })}
              title={`Place ${part.name} on the breadboard`}
            >
              {part.name}
            </button>
          ))}
        </div>
      ) : null}

      <div className="absolute right-2 bottom-2 flex items-center gap-0.5 rounded-md border bg-surface-1/90 p-0.5 shadow-panel">
        <button
          type="button"
          aria-label="Zoom out"
          className="rounded p-1 hover:bg-muted"
          onClick={() =>
            setViewport((v) =>
              v ? zoomTo(v, stepZoom(v.zoom, -1), { x: size.width / 2, y: size.height / 2 }) : v,
            )
          }
        >
          <Minus className="size-3.5" />
        </button>
        <span
          className="w-12 text-center font-mono text-2xs tabular-nums"
          data-testid="breadboard-zoom"
        >
          {viewport ? `${Math.round(viewport.zoom * 100)} %` : ""}
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          className="rounded p-1 hover:bg-muted"
          onClick={() =>
            setViewport((v) =>
              v ? zoomTo(v, stepZoom(v.zoom, 1), { x: size.width / 2, y: size.height / 2 }) : v,
            )
          }
        >
          <Plus className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Zoom to fit"
          className="rounded p-1 hover:bg-muted"
          onClick={fit}
        >
          <Maximize className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

function defaultsOf(type: string): Part["props"] {
  const props: Part["props"] = {};
  for (const property of partFor(type)?.component?.properties ?? [])
    props[property.key] = property.default;
  return props;
}
