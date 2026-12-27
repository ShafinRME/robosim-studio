"use client";

/**
 * The breadboard view (ADR 021): the same project's parts on a breadboard. Parts snap to holes
 * (100-mil pitch); hovering a hole lights up the strip it belongs to; pins in a hole are ringed
 * green, pins in no hole orange, two leads in one hole red. The strips feed the netlist, so a
 * circuit built here simulates (ADR 021 §1).
 *
 * Pointer: click selects, drag moves (snapped), drag on the board or the background pans, wheel
 * zooms. Keys: R rotate, Delete delete (from the whole project), Shift+Delete take off the
 * breadboard (the part stays in the schematic), Esc cancel. Placing: a part from the Parts panel (click or
 * drag), or one of the schematic's parts from the "Not on the breadboard" tray.
 *
 * View sync (ADR 022): dashed amber lines join pins the schematic connects but the board does not
 * yet; a click adds the jumper. Red lines: the board joins two nets the schematic keeps apart.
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
  formatQuantity,
  jumperForLine,
  JUMPER_COLORS,
  SyncFixError,
  perceivedResult,
  pinInfoText,
  pinNameOf,
  pinNets,
  probeNet,
  viewSync,
  type RatsnestLine,
  type BoardPlacement,
  type Jumper,
  type JumperColor,
  type Hole,
  type Part,
  type Point,
  type ProjectEdit,
  type Rect,
  type Size,
  type Viewport,
} from "@robosim/core";
import { cn } from "@robosim/ui/lib/utils";
import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { Toolbar, ToolbarButton } from "@robosim/ui/components/toolbar";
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
import { BoardArt, GlowDefs, JumperArt, PartArt } from "../../components/breadboard/breadboard-art";
import {
  RatsnestLayer,
  RatsnestTip,
  hitRatsnest,
  type DrawnRatsnestLine,
} from "../../components/ratsnest";
import { ZOOM_RANGE, ZoomField } from "../../components/zoom-field";
import {
  dragCarriesPart,
  droppedPart,
  getActiveDrag,
  setActiveView,
  setPlaceHandler,
} from "./part-placement";
import { rememberPart } from "./recent-parts";
import { useLiveResults } from "./live-results";
import { setSelection, useSelection } from "./schematic-selection";
import { useActiveProject } from "./studio-project";
import { useStableMap } from "../../lib/use-stable-map";
import { useStudioStatus } from "./studio-status";

type Placing =
  | { readonly kind: "new"; readonly type: string; readonly props?: Part["props"] }
  | { readonly kind: "existing"; readonly id: string };

type Drag =
  | { readonly kind: "pan"; readonly last: Point; readonly pointer: number }
  | { readonly kind: "jumper"; readonly from: Point; readonly pointer: number }
  | {
      readonly kind: "move";
      readonly ids: readonly string[];
      readonly start: Point;
      /** Screen point of the press: the part moves only once the pointer has really moved. */
      readonly startScreen: Point;
      readonly active: boolean;
      readonly pointer: number;
    };

const snap = (v: number) => Math.round(v / P) * P;
/** Pixels the pointer must travel before a press on a part becomes a drag (as in the schematic). */
const DRAG_THRESHOLD = 4;
const inside = (r: Rect, p: Point) =>
  p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;
const holeKey = (x: number, y: number) => `${x},${y}`;

/** Distance from p to the segment a–b (mils). */
function segmentDistance(p: Point, a: readonly [number, number], b: readonly [number, number]) {
  const [ax, ay] = a;
  const dx = b[0] - ax;
  const dy = b[1] - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / len2)) : 0;
  return Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy));
}

const SWATCH: Readonly<Record<JumperColor, string>> = {
  red: "#d9473f",
  black: "#26292e",
  blue: "#3c6fd1",
  green: "#3aa35b",
  yellow: "#e2bd3a",
  orange: "#ee8a1d",
  white: "#e9ebee",
  purple: "#8e5bd0",
};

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
  /** The colour of the next jumper (and of the selected ones when a swatch is clicked). */
  const [jumperColor, setJumperColor] = useState<JumperColor>("red");
  /** The free end of a jumper being drawn (snapped to a hole when over one). */
  const [jumperEnd, setJumperEnd] = useState<Point | null>(null);
  const [jumperFrom, setJumperFrom] = useState<Point | null>(null);
  // While a circuit runs: its values now, as on the schematic.
  const dc = useLiveResults(projectId);
  /** The ratsnest line under the pointer (it thickens; a click builds it). */
  const [hoverLine, setHoverLine] = useState<string | null>(null);
  const [hoverAt, setHoverAt] = useState<Point | null>(null);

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
  // View sync (ADR 022): what the schematic connects that the board does not, and conflicts.
  const sync = useMemo(() => (project ? viewSync(project) : null), [project]);
  // Parts wired in the schematic come first in the tray: they are the next ones to build.
  const offBoard = useMemo(() => {
    const wired = new Set(sync?.wiredOffBoard ?? []);
    const list = (parts ?? []).filter((p) => !p.board && footprintFor(p.type));
    return [...list.filter((p) => wired.has(p.id)), ...list.filter((p) => !wired.has(p.id))];
  }, [parts, sync]);
  const wiredOffBoard = useMemo(() => new Set(sync?.wiredOffBoard ?? []), [sync]);
  const connectivity = useMemo(
    () => (breadboard ? breadboardConnectivity(onBoard, breadboard) : null),
    [onBoard, breadboard],
  );
  const holes = useMemo(() => (breadboard ? holeIndex(breadboard.boards) : null), [breadboard]);
  // Cross-probing (ADR 022 §6): one selected wire, label or jumper lights its net on the board.
  const probed = useMemo(
    () => (project && selected.length === 1 ? probeNet(project, selected[0] as string) : null),
    [project, selected],
  );
  /** Lines in board coordinates: to build (amber), and the schematic's conflicts (red). */
  const ratsnest = useMemo(() => {
    const out: (DrawnRatsnestLine & { line: RatsnestLine })[] = [];
    if (!sync || !connectivity) return out;
    sync.toBuild.forEach((line, i) =>
      out.push({ key: `b${i}`, from: line.from, to: line.to, conflict: false, line }),
    );
    const at = new Map(connectivity.pins.map((pin) => [`${pin.part}\u0000${pin.pin}`, pin]));
    sync.toDraw.forEach((line, i) => {
      const a = at.get(`${line.a.part}\u0000${line.a.pin}`);
      const b = at.get(`${line.b.part}\u0000${line.b.pin}`);
      if (line.conflict && a && b)
        out.push({ key: `c${i}`, from: [a.x, a.y], to: [b.x, b.y], conflict: true, line });
    });
    return out;
  }, [sync, connectivity]);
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

  // Zoom to fit, measuring the panel now (see the schematic canvas): a resize right after re-fits.
  const lastFit = useRef(0);
  const fit = () => {
    const el = ref.current;
    const live =
      el && el.clientWidth > 0 ? { width: el.clientWidth, height: el.clientHeight } : size;
    lastFit.current = performance.now();
    setViewport(fitBounds(bounds, live, 40, 2));
  };
  useEffect(() => {
    if (size.width && performance.now() - lastFit.current < 600)
      setViewport(fitBounds(bounds, size, 40, 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);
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

  const lineName = (line: RatsnestLine) =>
    [line.a, line.b]
      .map((ref) => `${parts?.find((q) => q.id === ref.part)?.name ?? ref.part}.${ref.pin}`)
      .join(" – ");
  /** A click on a ratsnest line: build it with a jumper, or explain a conflict (ADR 022 §4). */
  const fixLine = (drawn: DrawnRatsnestLine & { line: RatsnestLine }) => {
    if (!project) return;
    const { line } = drawn;
    if (drawn.conflict) {
      post(
        "warning",
        `The breadboard joins ${line.nets.join(" and ")} (${lineName(line)}), which the schematic keeps apart: move a lead, or draw the wire in the schematic if the board is right.`,
      );
      return;
    }
    try {
      const jumper = jumperForLine(project, line, newId(), jumperColor);
      if (apply(projectEdits.addJumper(jumper))) {
        setSelection(projectId, [jumper.id]);
        post("success", `Jumper added: ${lineName(line)} (${line.nets[0] ?? "net"}).`);
      }
    } catch (error) {
      if (!(error instanceof SyncFixError)) throw error;
      post("warning", error.message);
    }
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

  const hitJumper = (p: Point): Jumper | null => {
    const list = breadboard?.jumpers ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      const j = list[i] as Jumper;
      if (segmentDistance(p, j.a, j.b) <= 34) return j;
    }
    return null;
  };
  /** The hole under p, if p is inside its cell. */
  const holeUnder = (p: Point) => (holes ? holeAt(holes, snap(p.x), snap(p.y)) : undefined);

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
    const wire = event.button === 0 && !hit ? hitJumper(p) : null;
    const line =
      event.button === 0 && !hit && !wire && viewport
        ? hitRatsnest(ratsnest, p, Math.max(12, 5 / scaleOf(viewport)))
        : null;
    if (line) {
      fixLine(line);
      return;
    }
    const hole = event.button === 0 && !hit && !wire ? holeUnder(p) : undefined;
    if (wire) {
      // Jumpers are selected, recoloured or deleted; to move one, draw it again.
      const ids = event.shiftKey
        ? selected.includes(wire.id)
          ? selected.filter((id) => id !== wire.id)
          : [...selected, wire.id]
        : [wire.id];
      setSelection(projectId, ids);
      return;
    }
    if (hole) {
      // From a free hole: draw a jumper to another hole (a click without moving deselects).
      if (!event.shiftKey) setSelection(projectId, []);
      drag.current = { kind: "jumper", from: { x: hole.x, y: hole.y }, pointer: event.pointerId };
      setDragging({ kind: "jumper", ids: [] });
      setJumperEnd({ x: hole.x, y: hole.y });
      setJumperFrom({ x: hole.x, y: hole.y });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (hit) {
      const ids = event.shiftKey
        ? selected.includes(hit.id)
          ? selected.filter((id) => id !== hit.id)
          : [...selected, hit.id]
        : selected.includes(hit.id)
          ? selected
          : [hit.id];
      setSelection(projectId, ids);
      drag.current = {
        kind: "move",
        ids,
        start: p,
        startScreen: { x: event.clientX, y: event.clientY },
        active: false,
        pointer: event.pointerId,
      };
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
    const overLine =
      p && viewport && !placing && !drag.current
        ? hitRatsnest(ratsnest, p, Math.max(12, 5 / scaleOf(viewport)))
        : null;
    if ((overLine?.key ?? null) !== hoverLine) setHoverLine(overLine?.key ?? null);
    if (overLine) {
      const rect = ref.current?.getBoundingClientRect();
      if (rect) setHoverAt({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    }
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
    } else if (d.kind === "jumper") {
      if (!p) return;
      const over = holeUnder(p);
      const end = over ? { x: over.x, y: over.y } : p;
      setJumperEnd((old) => (old && old.x === end.x && old.y === end.y ? old : end));
    } else if (p) {
      // A click that wobbles a few pixels selects; it does not move the part a hole.
      if (
        !d.active &&
        Math.hypot(event.clientX - d.startScreen.x, event.clientY - d.startScreen.y) <=
          DRAG_THRESHOLD
      )
        return;
      if (!d.active) drag.current = { ...d, active: true };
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
    if (d?.kind === "jumper") {
      const p = world(event);
      const to = p ? holeUnder(p) : undefined;
      if (to && (to.x !== d.from.x || to.y !== d.from.y)) {
        const jumper: Jumper = {
          id: newId(),
          a: [d.from.x, d.from.y],
          b: [to.x, to.y],
          color: jumperColor,
        };
        if (apply(projectEdits.addJumper(jumper))) setSelection(projectId, [jumper.id]);
      }
      setJumperEnd(null);
      setJumperFrom(null);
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
      else {
        const turn = selected.filter((id) => onBoard.some((part) => part.id === id));
        if (turn.length) apply(projectEdits.rotateOnBoard(turn));
      }
    } else if (key === "delete" && event.shiftKey && selected.length && !placing) {
      // Take parts off the breadboard only: they stay in the schematic (ADR 022 §1).
      event.preventDefault();
      const take = selected.filter((id) => onBoard.some((part) => part.id === id));
      if (take.length && apply(projectEdits.takeOffBoard(take)))
        post(
          "info",
          `${take.length === 1 ? "1 part" : `${take.length} parts`} taken off the breadboard; still in the schematic.`,
        );
      setSelection(projectId, []);
    } else if ((key === "delete" || key === "backspace") && selected.length && !placing) {
      event.preventDefault();
      apply(projectEdits.removeBoardItems(selected));
      setSelection(projectId, []);
    } else if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    } else if (key === "f" || key === "home") {
      // The same zoom keys as the Canvas (the zoom bar's tooltips name them).
      event.preventDefault();
      fit();
    } else if (key === "+" || key === "=" || key === "-" || key === "_") {
      event.preventDefault();
      const dir = key === "+" || key === "=" ? 1 : -1;
      setViewport((v) =>
        v ? zoomTo(v, stepZoom(v.zoom, dir), { x: size.width / 2, y: size.height / 2 }) : v,
      );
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
    pointer && holes && (!dragging || dragging.kind === "jumper")
      ? holeAt(holes, snap(pointer.x), snap(pointer.y))
      : undefined;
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

  /** The probed net on the board: its pins and the strips they sit in. */
  const netGlow = useMemo(() => {
    if (!probed || !connectivity) return null;
    const pins = connectivity.pins.filter((p) => probed.pins.has(`${p.part}\u0000${p.pin}`));
    const groups = new Set<string>();
    for (const p of pins) {
      const hole = connectivity.pinHoles.get(`${p.part}\u0000${p.pin}`);
      if (hole) groups.add(connectivity.groupOfStrip(hole.strip));
    }
    const out: string[] = [];
    for (const [strip, list] of stripHoles) {
      if (!groups.has(connectivity.groupOfStrip(strip))) continue;
      for (const h of list) out.push(`M${h.x - 22} ${h.y - 22}h44v44h-44z`);
    }
    return { name: probed.name, pins, path: out.join("") };
  }, [probed, connectivity, stripHoles]);

  // The DC voltage of the hovered hole's strip group (like touching it with a probe).
  const hoverVoltage = useMemo(() => {
    if (!hovered || !connectivity || !dc.result?.ok) return null;
    const group = connectivity.groupOfStrip(hovered.strip);
    for (const pin of connectivity.pins) {
      const hole = connectivity.pinHoles.get(`${pin.part}\u0000${pin.pin}`);
      if (!hole || connectivity.groupOfStrip(hole.strip) !== group) continue;
      const net = dc.result.nets.find((n) =>
        n.pins.some((r) => r.part === pin.part && r.pin === pin.pin),
      );
      if (net) return net.voltage;
    }
    return null;
  }, [hovered, connectivity, dc.result]);

  // Pin-name tooltip (ADR 023 §1): the part pin in the hovered hole, if any.
  const nets = useMemo(() => (project ? pinNets(project) : null), [project]);
  // Cheap (one pass over the placed pins) and only while hovering: no memo needed.
  const hoverPin = (() => {
    if (!hovered || !connectivity || !parts) return null;
    for (const [key, hole] of connectivity.pinHoles) {
      if (hole.x !== hovered.x || hole.y !== hovered.y || hole.board !== hovered.board) continue;
      const [partId = "", pin = ""] = key.split("\u0000");
      const part = parts.find((q) => q.id === partId);
      if (!part) continue;
      const solved = dc.result?.ok
        ? dc.result.nets.find((n) => n.pins.some((q) => q.part === partId && q.pin === pin))
        : undefined;
      return pinInfoText({
        designator: part.name,
        pin,
        name: pinNameOf(part.type, pin),
        net: nets?.get(key) ?? solved?.name,
      });
    }
    return null;
  })();

  // How brightly each LED shines (its "brightness" readout, 0…1).
  const glowOf = useMemo(() => {
    const map = new Map<string, number>();
    if (!dc.result?.ok) return map;
    // As the eye sees it (ADR 034 §4): a PWM-driven LED at its mean brightness.
    const seen = perceivedResult(dc.result);
    if (!seen.ok) return map;
    for (const part of seen.parts) {
      const b = part.readouts.find((r) => r.key === "brightness");
      if (b && b.value > 0.005) map.set(part.id, Math.min(1, b.value));
    }
    return map;
  }, [dc.result]);

  /** The picture of each display while the circuit runs (ADR 037 §3). */
  const screens = useStableMap(
    useMemo(
      () =>
        new Map(
          (dc.result?.ok ? dc.result.parts : []).flatMap((p) =>
            p.screen ? [[p.id, p.screen] as const] : [],
          ),
        ),
      [dc.result],
    ),
  );

  /** Where each servo's horn stands (rad). */
  const angles = useStableMap(
    useMemo(
      () =>
        new Map(
          (dc.result?.ok ? dc.result.parts : []).flatMap((p) => {
            const angle = p.readouts.find((r) => r.key === "angle")?.value;
            return angle !== undefined && Number.isFinite(angle) ? [[p.id, angle] as const] : [];
          }),
        ),
      [dc.result],
    ),
  );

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
              : hoverLine
                ? "cursor-pointer"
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
          if (!dragCarriesPart(event.dataTransfer)) return;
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
          const request = droppedPart(event.dataTransfer);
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
          {lowEnd ? null : <GlowDefs />}
          <g transform={transform}>
            {breadboard.boards.map((b) => (
              <BoardArt key={b.id} board={b} />
            ))}
            {netGlow ? (
              <g
                data-testid="breadboard-net-highlight"
                data-net={netGlow.name}
                data-pins={netGlow.pins.length}
              >
                {netGlow.path ? (
                  <path d={netGlow.path} className="bb-strip" opacity={0.35} />
                ) : null}
                {netGlow.pins.map((p) => (
                  <circle
                    key={`${p.part}:${p.pin}`}
                    cx={p.x}
                    cy={p.y}
                    r={40}
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth={10}
                  />
                ))}
              </g>
            ) : null}
            {litPath ? <path d={litPath} className="bb-strip" /> : null}
            {breadboard.jumpers.map((j) => (
              <JumperArt key={j.id} jumper={j} selected={selected.includes(j.id)} />
            ))}
            {dragging?.kind === "jumper" &&
            jumperFrom &&
            jumperEnd &&
            (jumperEnd.x !== jumperFrom.x || jumperEnd.y !== jumperFrom.y) ? (
              <JumperArt
                jumper={{
                  id: "ghost-jumper",
                  a: [jumperFrom.x, jumperFrom.y],
                  b: [jumperEnd.x, jumperEnd.y],
                  color: jumperColor,
                }}
                ghost
              />
            ) : null}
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
              return (
                <PartArt
                  key={part.id}
                  part={shifted}
                  selected={selected.includes(part.id)}
                  glow={lowEnd ? 0 : (glowOf.get(part.id) ?? 0)}
                  screen={screens.get(part.id)}
                  angle={angles.get(part.id)}
                />
              );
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
            {moveDelta ? null : (
              <RatsnestLayer
                lines={ratsnest}
                width={Math.max(8, 1.6 / scale)}
                hovered={hoverLine}
                testId="breadboard-ratsnest"
              />
            )}
            {ghost ? <PartArt part={ghost} selected={false} ghost /> : null}
          </g>
        </svg>
      </div>

      <div className="pointer-events-none absolute top-2 left-3 font-mono text-2xs tracking-wide text-muted-foreground uppercase">
        Breadboard · {board?.size === "full" ? "full size (830)" : "half size (400)"} ·{" "}
        {placedCount} {placedCount === 1 ? "part" : "parts"} on it
        {netGlow ? ` · net ${netGlow.name}` : ""}
        {placing
          ? " · click a hole to place, R turns, Esc cancels"
          : dragging?.kind === "jumper"
            ? " · release on a hole to place the jumper"
            : ""}
      </div>

      {sync && placedCount ? (
        <div
          className="pointer-events-none absolute top-9 left-2 rounded bg-surface-1/90 px-1 py-0.5 font-mono text-2xs tracking-wide uppercase shadow-panel"
          data-testid="breadboard-sync"
        >
          {(() => {
            // Both directions count: lines to build here, and connections the schematic lacks.
            const missing = sync.toDraw.length - sync.conflicts;
            if (!sync.toBuild.length && !sync.toDraw.length)
              return <span className="text-success">Matches the schematic</span>;
            const parts = [
              sync.toBuild.length ? (
                <span key="b" className="text-warning">
                  {sync.toBuild.length} to build — click a dashed line to add its jumper
                </span>
              ) : null,
              missing > 0 ? (
                <span key="d" className="text-muted-foreground">
                  {missing} not in the schematic yet — draw {missing === 1 ? "it" : "them"} on the
                  Canvas
                </span>
              ) : null,
              sync.conflicts ? (
                <span key="c" className="text-danger">
                  {sync.conflicts} {sync.conflicts === 1 ? "conflict" : "conflicts"} with the
                  schematic
                </span>
              ) : null,
            ].filter(Boolean);
            return parts.flatMap((part, i) => (i ? [" · ", part] : [part]));
          })()}
        </div>
      ) : null}

      {(() => {
        // On a pin, the pin's own tooltip wins over a line that ends there.
        const drawn =
          hoverLine && !hoverPin ? ratsnest.find((l) => l.key === hoverLine) : undefined;
        if (!drawn || !hoverAt) return null;
        return (
          <RatsnestTip
            at={hoverAt}
            conflict={drawn.conflict}
            text={
              drawn.conflict
                ? `Conflict: the board joins ${drawn.line.nets.join(" and ")} (${lineName(drawn.line)}) — click for details`
                : `To build: ${lineName(drawn.line)} — click to add the jumper`
            }
          />
        );
      })()}

      {hovered && hoverNear && pointer && viewport && (!hoverLine || hoverPin) ? (
        <div
          className="pointer-events-none absolute rounded bg-popover px-1.5 py-0.5 font-mono text-2xs text-popover-foreground shadow"
          style={{
            left: (hovered.x - viewport.originX) * scale + 14,
            top: (hovered.y - viewport.originY) * scale - 30,
          }}
          data-testid="breadboard-hole"
          role="tooltip"
        >
          {hovered.name}
          {hoverPin ? ` · ${hoverPin}` : ""}
          {hoverVoltage !== null ? ` · ${formatQuantity(hoverVoltage, "voltage", 4)}` : ""}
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
              title={`Place ${part.name} on the breadboard${wiredOffBoard.has(part.id) ? " (wired in the schematic)" : ""}`}
            >
              {wiredOffBoard.has(part.id) ? (
                <span
                  aria-label="wired in the schematic"
                  className="mr-1 inline-block size-1.5 rounded-full bg-warning align-middle"
                />
              ) : null}
              {part.name}
            </button>
          ))}
        </div>
      ) : null}

      <div
        className="absolute top-2 right-2 flex items-center gap-1 rounded-md border bg-surface-1/90 px-2 py-1 shadow-panel"
        role="radiogroup"
        aria-label="Jumper colour"
      >
        <span className="mr-1 text-2xs text-muted-foreground">Jumper</span>
        {JUMPER_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={jumperColor === c}
            aria-label={`${c} jumper`}
            title={`${c[0]?.toUpperCase()}${c.slice(1)} — drag from a free hole to draw; with jumpers selected, recolours them`}
            className={cn(
              "size-4 rounded-full border border-black/25",
              jumperColor === c && "ring-2 ring-brand ring-offset-1 ring-offset-surface-1",
            )}
            style={{ background: SWATCH[c] }}
            onClick={() => {
              setJumperColor(c);
              const ids = selected.filter((id) => breadboard.jumpers.some((j) => j.id === id));
              if (ids.length) apply(projectEdits.setJumperColor(ids, c));
            }}
          />
        ))}
      </div>

      {viewport ? (
        <Toolbar
          aria-label="Zoom"
          className="absolute right-2 bottom-2 h-auto gap-0.5 rounded-md border bg-surface-1/90 p-0.5 shadow-panel"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <ToolbarButton
            label="Zoom out"
            shortcut="−"
            onClick={() =>
              setViewport((v) =>
                v ? zoomTo(v, stepZoom(v.zoom, -1), { x: size.width / 2, y: size.height / 2 }) : v,
              )
            }
          >
            <ZoomOut />
          </ToolbarButton>
          <ZoomField
            zoom={viewport.zoom}
            testId="breadboard-zoom"
            onZoom={(zoom) =>
              setViewport((v) =>
                v ? zoomTo(v, zoom, { x: size.width / 2, y: size.height / 2 }) : v,
              )
            }
            onRefuse={() => post("warning", `Zoom not changed: type a number from ${ZOOM_RANGE}.`)}
            onDone={() => ref.current?.focus({ preventScroll: true })}
          />
          <ToolbarButton
            label="Zoom in"
            shortcut="+"
            onClick={() =>
              setViewport((v) =>
                v ? zoomTo(v, stepZoom(v.zoom, 1), { x: size.width / 2, y: size.height / 2 }) : v,
              )
            }
          >
            <ZoomIn />
          </ToolbarButton>
          <ToolbarButton label="Zoom to fit" shortcut="F" onClick={fit}>
            <Maximize />
          </ToolbarButton>
        </Toolbar>
      ) : null}
    </div>
  );
}

function defaultsOf(type: string): Part["props"] {
  const props: Part["props"] = {};
  for (const property of partFor(type)?.component?.properties ?? [])
    props[property.key] = property.default;
  return props;
}
