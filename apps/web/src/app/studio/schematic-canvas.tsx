"use client";

/**
 * Schematic canvas (ADR 008): our own SVG editor surface.
 *
 * One <svg> with one viewport transform: panning and zooming change a single matrix, the parts
 * layer is memoised. Controls follow EDA conventions — wheel zooms about the cursor, middle-drag or
 * Space + drag pans, F fits; a place tool drops parts on the grid (R / X / Y turn the ghost, Esc or
 * right-click ends it); the select tool clicks, Shift/Ctrl-clicks and box-selects (left → right:
 * inside, right → left: touching), drags, nudges with the arrows, rotates (R), mirrors (X / Y) and
 * deletes. Every change is one undoable edit.
 */
import {
  ProjectEditError,
  currentsOn,
  pinCurrentMap,
  wireGraph,
  SCHEMATIC_GRID,
  applyEdit,
  boxModeOf,
  emptyHistory,
  LABEL_GAP,
  LABEL_TEXT_SIZE,
  copyItems,
  hitTestLabel,
  hitTestWire,
  labelBounds,
  labelsInRect,
  parseClipboard,
  preparePaste,
  serializeClipboard,
  wiresInRect,
  connectivityOf,
  createPart,
  SyncFixError,
  pinInfoText,
  pinNameOf,
  pinNets,
  probeNet,
  viewSync,
  wireForLine,
  type RatsnestLine,
  fitBounds,
  gridLevel,
  hitTest,
  newId,
  partFor,
  panBy,
  partBounds,
  partsInRect,
  perceivedResult,
  placedPinsOf,
  projectEdits,
  rectFromPoints,
  routeL,
  scaleOf,
  segmentAt,
  simplifyWire,
  snapToGrid,
  stepZoom,
  symbolFor,
  toWorld,
  unionRects,
  wheelZoom,
  zoomPreviewTransform,
  zoomTo,
  type CircuitIssue,
  type DcResult,
  type NetLabel,
  type Part,
  type Point,
  type Posture,
  type Project,
  type ProjectEdit,
  type ProjectStore,
  type Size,
  type SymbolStyle,
  type Viewport,
  type Wire,
  type WirePoint,
  isPureMove,
} from "@robosim/core";
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
  ToolbarToggleGroup,
  ToolbarToggleItem,
} from "@robosim/ui/components/toolbar";
import { Input } from "@robosim/ui/components/input";
import { cn } from "@robosim/ui/lib/utils";
import {
  FlipHorizontal2,
  FlipVertical2,
  Maximize,
  MousePointer2,
  PackagePlus,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useSyncExternalStore,
} from "react";
import { DESIGNATOR_SIZE, PlacedSymbol } from "../../components/schematic/schematic-symbol";
import { useStableCallback } from "../../lib/use-stable-callback";
import { useStableMap } from "../../lib/use-stable-map";
import { SymbolIcon } from "../../components/schematic/symbol-icon";
import {
  RatsnestLayer,
  RatsnestTip,
  hitRatsnest,
  type DrawnRatsnestLine,
} from "../../components/ratsnest";
import { PinTip } from "../../components/pin-tip";
import { ZOOM_RANGE, ZoomField } from "../../components/zoom-field";
import { useSchematicPrefs } from "../../lib/schematic-prefs";
import {
  dragCarriesPart,
  droppedPart,
  focusPartSearch,
  getActiveDrag,
  setActiveView,
  setPlaceHandler,
} from "./part-placement";
import { rememberPart } from "./recent-parts";
import {
  DcStatus,
  LedGlowDefs,
  LedLight,
  NetVoltages,
  ledGlows,
  type LedGlow,
  ProblemFocus,
  ProblemPins,
  problemParts,
  problemPins,
  voltageTags,
} from "./dc-overlay";
import { useLiveResults } from "./live-results";
import { MeterPanel, meterReadings, type MeterShown } from "./meter-display";
import {
  BuzzerIndicator,
  LcdDisplay,
  MotorIndicator,
  RgbLight,
  OledDisplay,
  SevenSegmentLights,
  BoardLed,
  ServoIndicator,
  outputStates,
  useBuzzerSound,
  type OutputShown,
} from "./output-devices";
import { CurrentDots } from "./current-dots";
import { useHeld } from "./held-controls";
import { PartControls } from "./part-controls";
import { useReducedMotion } from "../../lib/use-reduced-motion";
import { CIRCUIT_MODEL } from "../../sim/sim-host";
import { useSimGesture, useSimSelect } from "./studio-simulation";
import { setSelection, useSelection } from "./schematic-selection";
import { SimReadout } from "./sim-controls";
import { useActiveProject } from "./studio-project";
import { useSetCanvasCursor, useStudioStatus } from "./studio-status";

/** Pointer travel (px) before a press becomes a drag. */
const DRAG_THRESHOLD = 3;

type Tool =
  | { kind: "select" }
  | {
      kind: "place";
      type: string;
      rotation: number;
      flip: boolean;
      /** Starting values chosen in the parts drawer ("10k"). */
      props?: Part["props"];
    }
  /** Wire tool (ADR 009): `points` are the fixed points of the wire being drawn (empty: not started). */
  | {
      kind: "wire";
      posture: Posture;
      points: readonly WirePoint[];
      /** `points` before each click, so Backspace undoes exactly the last click. */
      before: readonly (readonly WirePoint[])[];
    }
  /** Net label tool (ADR 009): asks for the name first (`naming`), then each click places one. */
  | { kind: "label"; name: string; rotation: NetLabel["rotation"]; naming: boolean };
const SELECT_TOOL: Tool = { kind: "select" };

/** Net names as in the project format: 1–32 letters, digits or _ + . - */
const NET_NAME = /^[A-Za-z0-9_+.-]{1,32}$/;
/** Offset of a duplicate (Ctrl+D) or of a paste without the pointer over the canvas (mils). */
const PASTE_OFFSET = { x: 200, y: 200 };

/** Next name after placing a label, like EDA tools: D0 → D1, BIT7 → BIT8; others stay. */
function nextLabelName(name: string): string {
  const match = /^(.*?)(\d+)$/.exec(name);
  if (!match) return name;
  const next = `${match[1]}${Number(match[2]) + 1}`;
  return NET_NAME.test(next) ? next : name;
}

type Drag =
  | { kind: "pan"; last: Point }
  | {
      kind: "move";
      ids: readonly string[];
      startScreen: Point;
      startWorld: Point;
      active: boolean;
      delta: Point;
      /** Part to select alone if the press ends without dragging (click inside a group). */
      narrowTo: string | null;
      /**
       * Everything the move changes is selected and only shifts (Day 31): the selection moves by
       * transform alone, with no rubber-banding to redraw per grid step.
       */
      pure: boolean;
    }
  | { kind: "box"; startScreen: Point; startWorld: Point; additive: boolean; active: boolean };

/** The tool palette covers this much of the canvas on its left (px), with room for a part's slider. */
const PALETTE_WIDTH = 64;
const fitDrawing = (bounds: Parameters<typeof fitBounds>[0], size: Size) =>
  fitBounds(bounds, size, undefined, undefined, PALETTE_WIDTH);

function UnknownPart({ part, showLabels }: { part: Part; showLabels: boolean }) {
  const b = partBounds(part);
  return (
    <>
      <rect
        x={b.minX}
        y={b.minY}
        width={b.maxX - b.minX}
        height={b.maxY - b.minY}
        fill="none"
        strokeDasharray="20 16"
        style={{ stroke: "var(--schematic-ink)", strokeWidth: "var(--schematic-stroke)" }}
      />
      {showLabels ? (
        <text
          x={part.x}
          y={part.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={50}
          className="fill-muted-foreground"
        >
          {part.name || part.type}
        </text>
      ) : null}
    </>
  );
}

const PartView = memo(function PartView({
  part,
  style,
  showLabels,
  selected,
  connectedPins,
  problem,
  glow,
  meter,
  output,
  animate,
}: {
  part: Part;
  style: SymbolStyle;
  showLabels: boolean;
  selected: boolean;
  connectedPins: string;
  /** The DC check names this part in an error (red) or a rating warning (amber). */
  problem?: "error" | "warning" | undefined;
  /** A lit LED: its light, drawn behind the symbol (ADR 013). */
  glow?: LedGlow | undefined;
  /** A multimeter: its LCD with the live reading (ADR 015). */
  meter?: MeterShown | undefined;
  /** An output device's live state: a motor's speed (ADR 019). */
  output?: OutputShown | undefined;
  /** Motion allowed (not Low-end mode, no reduced-motion request). */
  animate: boolean;
}) {
  const symbol = symbolFor(part.type);
  const b = partBounds(part);
  return (
    <g
      data-part={part.id}
      data-selected={selected || undefined}
      data-problem={problem}
      className="schematic-part"
      style={selected ? ({ "--schematic-ink": "var(--brand)" } as CSSProperties) : undefined}
    >
      {/* Invisible hit area: thin symbols are easy to point at. */}
      <rect
        x={b.minX - 20}
        y={b.minY - 20}
        width={b.maxX - b.minX + 40}
        height={b.maxY - b.minY + 40}
        fill="transparent"
      />
      {glow ? <LedLight x={part.x} y={part.y} glow={glow} /> : null}
      {output?.kind === "rgb" ? <RgbLight part={part} levels={output.levels} /> : null}
      {problem ? (
        <rect
          x={b.minX - 40}
          y={b.minY - 40}
          width={b.maxX - b.minX + 80}
          height={b.maxY - b.minY + 80}
          rx={16}
          strokeDasharray="24 14"
          style={{
            fill: "none",
            stroke: problem === "error" ? "var(--danger)" : "var(--warning)",
            strokeWidth: "var(--schematic-pin-stroke)",
          }}
        />
      ) : null}
      {selected ? (
        <rect
          x={b.minX - 30}
          y={b.minY - 30}
          width={b.maxX - b.minX + 60}
          height={b.maxY - b.minY + 60}
          rx={12}
          style={{
            fill: "var(--brand-soft)",
            stroke: "var(--brand)",
            strokeWidth: "var(--schematic-pin-stroke)",
          }}
        />
      ) : null}
      {symbol ? (
        <PlacedSymbol
          symbol={symbol}
          style={style}
          placement={part}
          designator={part.name}
          value={symbol.value ? part.props[symbol.value.key] : undefined}
          showLabels={showLabels}
          connectedPins={connectedPins}
          props={
            output?.kind === "relay" && output.energised
              ? { ...part.props, energised: true }
              : output?.kind === "fuse" && output.blown
                ? { ...part.props, blown: true }
                : part.props
          }
        />
      ) : (
        <UnknownPart part={part} showLabels={showLabels} />
      )}
      {meter ? <MeterPanel part={part} meter={meter} /> : null}
      {output?.kind === "motor" ? (
        <MotorIndicator part={part} speed={output.speed} animate={animate} />
      ) : null}
      {output?.kind === "buzzer" ? (
        <BuzzerIndicator part={part} level={output.level} animate={animate} />
      ) : null}
      {output?.kind === "board-led" ? <BoardLed part={part} level={output.level} /> : null}
      {output?.kind === "servo" ? <ServoIndicator part={part} angle={output.angle} /> : null}
      {output?.kind === "lcd" ? (
        <LcdDisplay part={part} color={output.color} screen={output.screen} />
      ) : null}
      {output?.kind === "oled" ? (
        <OledDisplay part={part} color={output.color} screen={output.screen} />
      ) : null}
      {output?.kind === "segments" ? (
        <SevenSegmentLights part={part} color={output.color} levels={output.levels} />
      ) : null}
    </g>
  );
});

/**
 * All parts in two layers: the selection is drawn last (on top) in its own group, so a drag only
 * changes that group's transform — set directly by the canvas, without re-rendering React — and
 * the project is edited once, on release.
 */
const PartsLayer = memo(function PartsLayer({
  parts,
  style,
  showLabels,
  selected,
  moveLayer,
  connected,
  problems,
  glows,
  meters,
  outputs,
  animate,
}: {
  parts: readonly Part[];
  style: SymbolStyle;
  showLabels: boolean;
  selected: ReadonlySet<string>;
  moveLayer: RefObject<SVGGElement | null>;
  /** Connected pin ids per part id ("1,2"). */
  connected: ReadonlyMap<string, string>;
  problems: ReadonlyMap<string, "error" | "warning">;
  glows: ReadonlyMap<string, LedGlow>;
  meters: ReadonlyMap<string, MeterShown>;
  outputs: ReadonlyMap<string, OutputShown>;
  animate: boolean;
}) {
  const view = (part: Part, isSelected: boolean) => (
    <PartView
      key={part.id}
      part={part}
      style={style}
      showLabels={showLabels}
      selected={isSelected}
      connectedPins={connected.get(part.id) ?? ""}
      problem={problems.get(part.id)}
      glow={glows.get(part.id)}
      meter={meters.get(part.id)}
      output={outputs.get(part.id)}
      animate={animate}
    />
  );
  return (
    <g data-testid="schematic-parts">
      <LedGlowDefs />
      <g>{parts.filter((p) => !selected.has(p.id)).map((p) => view(p, false))}</g>
      <g ref={moveLayer} data-testid="schematic-selection-layer">
        {parts.filter((p) => selected.has(p.id)).map((p) => view(p, true))}
      </g>
    </g>
  );
});

const pointsAttr = (points: readonly WirePoint[]) => points.map(([x, y]) => `${x},${y}`).join(" ");

/** Wires and junction dots (ADR 009). */
/**
 * One wire, memoized (Day 31): while a part is dragged only the wires it stretches re-render (an
 * edit keeps unchanged wires as the same objects).
 */
const WireView = memo(function WireView({ wire, isSelected }: { wire: Wire; isSelected: boolean }) {
  return (
    <g key={wire.id} className="schematic-wire">
      {/* Wide invisible stroke: thin wires are easy to point at (hover highlight). */}
      <polyline
        points={pointsAttr(wire.points)}
        fill="none"
        stroke="transparent"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ strokeWidth: "calc(var(--schematic-stroke) * 4)" }}
      />
      {isSelected ? (
        <polyline
          points={pointsAttr(wire.points)}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            stroke: "var(--brand-soft)",
            strokeWidth: "calc(var(--schematic-stroke) * 4)",
          }}
        />
      ) : null}
      <polyline
        data-wire={wire.id}
        data-color={wire.color}
        data-selected={isSelected || undefined}
        points={pointsAttr(wire.points)}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          // A coloured wire keeps its colour when selected (the halo shows the selection).
          stroke: wire.color
            ? `var(--wire-${wire.color})`
            : isSelected
              ? "var(--brand)"
              : "var(--schematic-wire)",
          strokeWidth: "var(--schematic-stroke)",
        }}
      />
    </g>
  );
});

const WiresLayer = memo(function WiresLayer({
  wires,
  junctions,
  selected,
  moveLayer,
}: {
  wires: readonly Wire[];
  junctions: readonly WirePoint[];
  selected: ReadonlySet<string>;
  /** Selected wires and their junctions, moved by transform while a selection is dragged. */
  moveLayer: RefObject<SVGGElement | null>;
}) {
  const vertices = new Set(
    wires.filter((w) => selected.has(w.id)).flatMap((w) => w.points.map(([x, y]) => `${x},${y}`)),
  );
  const junction = ([x, y]: WirePoint) => (
    <circle
      key={`${x},${y}`}
      data-junction={`${x},${y}`}
      cx={x}
      cy={y}
      r={20}
      style={{ fill: "var(--schematic-wire)" }}
    />
  );

  return (
    <g data-testid="schematic-wires">
      {wires
        .filter((w) => !selected.has(w.id))
        .map((w) => (
          <WireView key={w.id} wire={w} isSelected={false} />
        ))}
      {junctions.filter(([x, y]) => !vertices.has(`${x},${y}`)).map(junction)}
      <g ref={moveLayer}>
        {wires
          .filter((w) => selected.has(w.id))
          .map((w) => (
            <WireView key={w.id} wire={w} isSelected />
          ))}
        {junctions.filter(([x, y]) => vertices.has(`${x},${y}`)).map(junction)}
      </g>
    </g>
  );
});

/** The wire being drawn: fixed part solid, the L-shaped route to the pointer dashed. */
function WirePreview({
  fixed,
  route,
}: {
  fixed: readonly WirePoint[];
  route: readonly WirePoint[];
}) {
  return (
    <g data-testid="wire-preview" style={{ pointerEvents: "none" }}>
      {fixed.length >= 2 ? (
        <polyline
          points={pointsAttr(fixed)}
          fill="none"
          strokeLinejoin="round"
          style={{ stroke: "var(--brand)", strokeWidth: "var(--schematic-stroke)" }}
        />
      ) : null}
      {route.length >= 2 ? (
        <polyline
          points={pointsAttr(route)}
          fill="none"
          strokeDasharray="24 16"
          strokeLinejoin="round"
          style={{ stroke: "var(--brand)", strokeWidth: "var(--schematic-stroke)" }}
        />
      ) : null}
      {fixed[0] ? (
        <circle cx={fixed[0][0]} cy={fixed[0][1]} r={18} style={{ fill: "var(--brand)" }} />
      ) : null}
    </g>
  );
}

/** Icon for the wire tool: an L-shaped wire between two dots (our artwork). */
function WireIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}>
      <polyline points="4,18 4,6 20,6" strokeLinejoin="round" />
      <circle cx="4" cy="18" r="2" fill="currentColor" />
      <circle cx="20" cy="6" r="2" fill="currentColor" />
    </svg>
  );
}

/** Icon for the net label tool: a wire with a name tag on it (our artwork). */
function LabelIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}>
      <path d="M3 19 H21" />
      <path d="M5 15 V7 H14 L18 11 L14 15 Z" strokeLinejoin="round" />
      <rect x="2" y="17.5" width="3" height="3" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * A net label (KiCad-style local label): its name in mono type along the wire, upright for
 * horizontal wires and reading upwards for vertical ones, with a small square at its point.
 */
function NetLabelShape({ label }: { label: Pick<NetLabel, "x" | "y" | "name" | "rotation"> }) {
  const { x, y, rotation } = label;
  const vertical = rotation === 90 || rotation === 270;
  const atEnd = rotation === 180 || rotation === 270;
  return (
    <g transform={vertical ? `rotate(-90 ${x} ${y})` : undefined}>
      <text
        x={atEnd ? x - 10 : x + 10}
        y={y - LABEL_GAP}
        textAnchor={atEnd ? "end" : "start"}
        fontSize={LABEL_TEXT_SIZE}
        style={{ fill: "var(--schematic-label)", fontFamily: "var(--font-mono)", fontWeight: 600 }}
      >
        {label.name}
      </text>
      <rect
        x={x - 10}
        y={y - 10}
        width={20}
        height={20}
        style={{ fill: "var(--schematic-label)" }}
      />
    </g>
  );
}

/** Net labels, with the selection highlighted. */
const LabelsLayer = memo(function LabelsLayer({
  labels,
  selected,
  moveLayer,
}: {
  labels: readonly NetLabel[];
  selected: ReadonlySet<string>;
  /** Selected labels, moved by transform while a selection is dragged. */
  moveLayer: RefObject<SVGGElement | null>;
}) {
  const shape = (label: NetLabel) => {
    const isSelected = selected.has(label.id);
    const b = labelBounds(label);
    return (
      <g
        key={label.id}
        data-label={label.name}
        data-selected={isSelected || undefined}
        className="schematic-net-label"
        style={isSelected ? ({ "--schematic-label": "var(--brand)" } as CSSProperties) : undefined}
      >
        <rect
          x={b.minX - 10}
          y={b.minY - 10}
          width={b.maxX - b.minX + 20}
          height={b.maxY - b.minY + 20}
          rx={8}
          style={
            isSelected
              ? {
                  fill: "var(--brand-soft)",
                  stroke: "var(--brand)",
                  strokeWidth: "var(--schematic-pin-stroke)",
                }
              : { fill: "transparent" }
          }
        />
        <NetLabelShape label={label} />
      </g>
    );
  };
  return (
    <g data-testid="schematic-labels">
      {labels.filter((l) => !selected.has(l.id)).map(shape)}
      <g ref={moveLayer}>{labels.filter((l) => selected.has(l.id)).map(shape)}</g>
    </g>
  );
});

/** Dot grid (minor) and faint lines (major, every 10), drawn in screen space for crisp pixels. */
const Grid = memo(function Grid({
  viewport,
  size,
  lowEnd,
}: {
  viewport: Viewport;
  size: Size;
  lowEnd: boolean;
}) {
  const id = useId();
  const s = scaleOf(viewport);
  const { minor, major } = gridLevel(viewport, SCHEMATIC_GRID, lowEnd ? 16 : 8);
  const minorPx = minor * s;
  const majorPx = major * s;
  const offset = (spacing: number, origin: number) =>
    (((-origin * s) % spacing) + spacing) % spacing;
  return (
    <>
      <defs>
        <pattern
          id={`${id}-minor`}
          width={minorPx}
          height={minorPx}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${offset(minorPx, viewport.originX)} ${offset(minorPx, viewport.originY)})`}
        >
          <rect width={1.25} height={1.25} style={{ fill: "var(--schematic-grid-dot)" }} />
        </pattern>
        <pattern
          id={`${id}-major`}
          width={majorPx}
          height={majorPx}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${offset(majorPx, viewport.originX)} ${offset(majorPx, viewport.originY)})`}
        >
          <path
            d={`M 0.5 0 V ${majorPx} M 0 0.5 H ${majorPx}`}
            fill="none"
            style={{ stroke: "var(--schematic-grid-major)", strokeWidth: 1 }}
          />
        </pattern>
      </defs>
      <rect width={size.width} height={size.height} fill={`url(#${id}-minor)`} />
      {lowEnd ? null : <rect width={size.width} height={size.height} fill={`url(#${id}-major)`} />}
    </>
  );
});

/** Small cross at the world origin (0, 0), like EDA tools. */
/** Equal values: turning a knob makes the drawing's bounds anew, but they are the same. */
function sameNumbers<T extends object>(a: T | null, b: T | null): boolean {
  if (a === null || b === null) return a === b;
  return (Object.keys(a) as (keyof T)[]).every((key) => a[key] === b[key]);
}

const OriginMark = memo(function OriginMark({ viewport }: { viewport: Viewport }) {
  const s = scaleOf(viewport);
  const x = -viewport.originX * s;
  const y = -viewport.originY * s;
  return (
    <path
      d={`M ${x - 6} ${y} H ${x + 6} M ${x} ${y - 6} V ${y + 6}`}
      fill="none"
      style={{ stroke: "var(--schematic-origin)", strokeWidth: 1 }}
      aria-hidden
    />
  );
});

/** "Resistor" → "resistor", "DC voltage source" stays (acronyms keep their capitals). */
function sentenceCase(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

/** Asks for a net label's name (like KiCad's label dialog, but inline): Enter places, Esc stops. */
function LabelNameBox({
  initial,
  onConfirm,
  onCancel,
}: {
  initial: string;
  onConfirm: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const valid = NET_NAME.test(name);
  const id = useId();
  return (
    <form
      className="absolute bottom-2 left-1/2 z-10 flex w-72 -translate-x-1/2 flex-col gap-1 rounded-md border bg-surface-1 p-2 shadow-panel"
      onPointerDown={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onConfirm(name);
      }}
    >
      <label
        htmlFor={id}
        className="font-mono text-2xs tracking-[0.12em] text-muted-foreground uppercase"
      >
        Net label name
      </label>
      <Input
        id={id}
        autoFocus
        value={name}
        maxLength={32}
        spellCheck={false}
        aria-invalid={!valid}
        aria-describedby={`${id}-hint`}
        onChange={(event) => setName(event.target.value.trim())}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          // Keys typed here are the name, not canvas shortcuts.
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      <p
        id={`${id}-hint`}
        className={cn("text-2xs", valid ? "text-faint-foreground" : "text-destructive")}
      >
        {valid
          ? "Enter, then click on a wire or pin. Same name = same net · GND = ground."
          : "1–32 letters, digits or _ + . -"}
      </p>
    </form>
  );
}

/** A point that changes with every mouse move, read by one small component only (Day 31). */
function createPointStore() {
  let value: Point | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: Point | null) {
      if (next === value || (next && value && next.x === value.x && next.y === value.y)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
type PointStore = ReturnType<typeof createPointStore>;

/** What the active tool would draw at the pointer: a label, a part, or the wire being drawn. */
const ToolGhost = memo(function ToolGhost({
  tool,
  ghosts,
  ghostSymbol,
  symbolStyle,
}: {
  tool: Tool;
  ghosts: PointStore;
  ghostSymbol: ReturnType<typeof symbolFor>;
  symbolStyle: SymbolStyle;
}) {
  const ghost = useSyncExternalStore(ghosts.subscribe, ghosts.get, ghosts.get);
  if (tool.kind === "label") {
    return !tool.naming && ghost ? (
      <g opacity={0.7} data-testid="label-ghost" style={{ pointerEvents: "none" }}>
        <NetLabelShape
          label={{ x: ghost.x, y: ghost.y, name: tool.name, rotation: tool.rotation }}
        />
      </g>
    ) : null;
  }
  if (tool.kind === "place") {
    return ghostSymbol && ghost ? (
      <g
        opacity={0.7}
        data-testid="schematic-ghost"
        style={{ "--schematic-ink": "var(--brand)" } as CSSProperties}
      >
        <PlacedSymbol
          symbol={ghostSymbol}
          style={symbolStyle}
          placement={{ ...ghost, rotation: tool.rotation, flip: tool.flip }}
          showLabels={false}
        />
      </g>
    ) : null;
  }
  if (tool.kind !== "wire") return null;
  const last = tool.points[tool.points.length - 1];
  return (
    <>
      {last ? (
        <WirePreview
          fixed={tool.points}
          route={ghost && last ? routeL(last, [ghost.x, ghost.y], tool.posture) : []}
        />
      ) : null}
      {ghost ? (
        <circle
          cx={ghost.x}
          cy={ghost.y}
          r={14}
          fill="none"
          style={{ stroke: "var(--brand)", strokeWidth: "var(--schematic-pin-stroke)" }}
        />
      ) : null}
    </>
  );
});

/** A wheel zoom is drawn this long after the last wheel turn (Day 31). */
const WHEEL_SETTLE_MS = 150;

/**
 * The tool palette at the canvas's top left. Memoized with stable handlers (Day 31): its buttons and
 * tooltips no longer re-render on every mouse move over the canvas.
 */
const ToolPalette = memo(function ToolPalette({
  value,
  placing,
  symbolStyle,
  canRotate,
  canFlip,
  canDelete,
  onTool,
  onRotate,
  onFlip,
  onDelete,
}: {
  value: string;
  /** The part being placed, if any: the button shows its own symbol. */
  placing: { type: string; label: string } | null;
  symbolStyle: SymbolStyle;
  canRotate: boolean;
  canFlip: boolean;
  canDelete: boolean;
  onTool: (value: string) => void;
  onRotate: () => void;
  onFlip: (axis: "x" | "y") => void;
  onDelete: () => void;
}) {
  return (
    <Toolbar
      aria-label="Schematic tools"
      orientation="vertical"
      className="absolute top-2 left-2 h-auto flex-col gap-0.5 rounded-md border bg-surface-1/90 p-0.5 shadow-panel"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <ToolbarToggleGroup
        type="single"
        orientation="vertical"
        className="flex-col bg-transparent p-0"
        value={value}
        onValueChange={onTool}
      >
        <ToolbarToggleItem value="select" label="Select" shortcut="Esc">
          <MousePointer2 />
        </ToolbarToggleItem>
        <ToolbarToggleItem value="wire" label="Wire" shortcut="W">
          <WireIcon />
        </ToolbarToggleItem>
        <ToolbarToggleItem value="label" label="Net label" shortcut="L">
          <LabelIcon />
        </ToolbarToggleItem>
        <ToolbarToggleItem
          value="part"
          label={placing ? `Placing ${sentenceCase(placing.label)}` : "Add part"}
          shortcut="A"
        >
          {placing ? <SymbolIcon type={placing.type} style={symbolStyle} /> : <PackagePlus />}
        </ToolbarToggleItem>
      </ToolbarToggleGroup>
      <ToolbarSeparator className="mx-0 my-0.5 h-px w-5 self-center" />
      <ToolbarButton label="Rotate 90°" shortcut="R" disabled={!canRotate} onClick={onRotate}>
        <RotateCw />
      </ToolbarButton>
      <ToolbarButton
        label="Mirror left–right"
        shortcut="X"
        disabled={!canFlip}
        onClick={() => onFlip("x")}
      >
        <FlipHorizontal2 />
      </ToolbarButton>
      <ToolbarButton
        label="Mirror top–bottom"
        shortcut="Y"
        disabled={!canFlip}
        onClick={() => onFlip("y")}
      >
        <FlipVertical2 />
      </ToolbarButton>
      <ToolbarButton label="Delete" shortcut="Del" disabled={!canDelete} onClick={onDelete}>
        <Trash2 />
      </ToolbarButton>
    </Toolbar>
  );
});

/** The zoom bar at the canvas's bottom right (memoized like the tool palette). */
const ZoomBar = memo(function ZoomBar({
  zoom,
  onZoomStep,
  onZoomExact,
  onRefuse,
  onDone,
  onFit,
}: {
  zoom: number;
  onZoomStep: (direction: 1 | -1) => void;
  onZoomExact: (zoom: number) => void;
  onRefuse: () => void;
  onDone: () => void;
  onFit: () => void;
}) {
  return (
    <Toolbar
      aria-label="Zoom"
      className="absolute right-2 bottom-2 h-auto gap-0.5 rounded-md border bg-surface-1/90 p-0.5 shadow-panel"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <ToolbarButton label="Zoom out" shortcut="−" onClick={() => onZoomStep(-1)}>
        <ZoomOut />
      </ToolbarButton>
      <ZoomField zoom={zoom} onZoom={onZoomExact} onRefuse={onRefuse} onDone={onDone} />
      <ToolbarButton label="Zoom in" shortcut="+" onClick={() => onZoomStep(1)}>
        <ZoomIn />
      </ToolbarButton>
      <ToolbarButton label="Zoom to fit" shortcut="F" onClick={onFit}>
        <Maximize />
      </ToolbarButton>
    </Toolbar>
  );
});

/**
 * The schematic items copied last on this page. Paste falls back to it when the browser hands the
 * page an empty clipboard (clipboard access blocked, or a WebKit build without one) — Day 31.
 * In memory only, never stored.
 */
let lastCopied: string | null = null;

export function SchematicCanvas() {
  const { store, state } = useActiveProject();
  const parts = state?.project.parts;
  // Buttons held right now are drawn pressed (ADR 017); they are not in the project.
  const held = useHeld();
  const drawnParts = useMemo(
    () =>
      parts && held.size
        ? parts.map((part) => {
            const keys = held.get(part.id);
            if (!keys) return part;
            const props = { ...part.props };
            for (const key of keys) props[key] = true;
            return { ...part, props };
          })
        : parts,
    [parts, held],
  );
  const projectId = state?.project.id ?? null;
  const { symbolStyle, showDcResults, showCurrentFlow, playSound } = useSchematicPrefs();
  const { lowEnd, post } = useStudioStatus();
  const setCursorNow = useSetCanvasCursor();
  // Report the pointer only when its grid position changes (the status bar shows grid steps).
  const lastCursor = useRef<Point | null>(null);
  const setCursor = useCallback(
    (point: Point | null) => {
      const last = lastCursor.current;
      if (point && last && point.x === last.x && point.y === last.y) return;
      if (!point && !last) return;
      lastCursor.current = point;
      setCursorNow(point);
    },
    [setCursorNow],
  );
  const selectedIds = useSelection(projectId);

  const helpId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const viewportState = viewport;
  const [spaceHeld, setSpaceHeld] = useState(false);
  // The tool belongs to the project it was chosen in: another tab starts with the select tool.
  const [toolState, setToolState] = useState<{ projectId: string | null; tool: Tool }>({
    projectId: null,
    tool: SELECT_TOOL,
  });
  const tool = toolState.projectId === projectId ? toolState.tool : SELECT_TOOL;
  const setTool = (next: Tool) => setToolState({ projectId, tool: next });
  // Where a placed part, label or wire end would go. Kept out of this component's state (Day 31):
  // only the small ToolGhost layer re-renders when the mouse moves.
  const [ghostStore] = useState(createPointStore);
  const setGhost = ghostStore.set;
  /** A part dragged from the parts drawer over the canvas: what and where (snapped). */
  const [dropGhost, setDropGhost] = useState<{ type: string; at: Point } | null>(null);
  /** Name offered when the label tool starts again. */
  const lastLabelName = useRef("NET1");
  const moveLayer = useRef<SVGGElement>(null);
  const wireMoveLayer = useRef<SVGGElement>(null);
  const labelMoveLayer = useRef<SVGGElement>(null);
  /** Moves the dragged selection (parts, and wires and labels on a pure move) by transform. */
  const moveSelectionBy = useCallback((dx: number, dy: number, all: boolean) => {
    const transform = `translate(${dx} ${dy})`;
    moveLayer.current?.setAttribute("transform", transform);
    wireMoveLayer.current?.setAttribute("transform", all ? transform : "translate(0 0)");
    labelMoveLayer.current?.setAttribute("transform", all ? transform : "translate(0 0)");
  }, []);
  const [box, setBox] = useState<{ start: Point; end: Point } | null>(null);
  const [panning, setPanning] = useState(false);
  const drag = useRef<Drag | null>(null);
  // A press is in progress on the canvas (pointerdown → pointerup), for the Safari focus fix below.
  const pressed = useRef(false);
  /** Which clipboard event (copy, cut, paste) the browser sent after the last Ctrl/⌘ key. */
  const clipboardEvent = useRef<"c" | "x" | "v" | null>(null);
  const fittedFor = useRef<string | null | undefined>(undefined);
  /** The drawing and its overlay, moved together on the compositor while panning or wheel-zooming. */
  const svgRef = useRef<HTMLDivElement>(null);
  /** Pan distance (px) shown by moving the drawn picture, not yet in `viewport`. */
  const panOffset = useRef<Point>({ x: 0, y: 0 });
  /** Extra picture drawn around the visible area so a pan never shows an empty edge. */
  const margin = Math.round(Math.max(size.width, size.height) / 2);

  /** True between a pan commit and the redraw: the picture offset must not move meanwhile. */
  const redrawPending = useRef(false);

  const commitPan = useCallback(() => {
    const { x, y } = panOffset.current;
    panOffset.current = { x: 0, y: 0 };
    if (x === 0 && y === 0) return;
    redrawPending.current = true;
    setViewport((v) => (v ? panBy(v, x, y) : v));
  }, []);
  /**
   * A wheel zoom in progress (Day 31): the picture already drawn is scaled on the compositor and the
   * new zoom is drawn once the wheel rests (WHEEL_SETTLE_MS) or the mouse is pressed, so a wheel
   * turn never waits for a full redraw of the drawing.
   */
  const wheelPreview = useRef<{ target: Viewport; timer: ReturnType<typeof setTimeout> } | null>(
    null,
  );
  /** The viewport the SVG is drawn with (set after each draw). */
  const drawnViewport = useRef<Viewport | null>(null);
  const showWheelPreview = useCallback(() => {
    const svg = svgRef.current;
    const drawn = drawnViewport.current;
    const preview = wheelPreview.current;
    if (!svg || !drawn || !preview) return;
    const { transform, origin } = zoomPreviewTransform(drawn, preview.target, margin);
    svg.style.transformOrigin = origin;
    svg.style.transform = transform;
  }, [margin]);
  const flushWheelZoom = useCallback(() => {
    const preview = wheelPreview.current;
    if (!preview) return;
    clearTimeout(preview.timer);
    wheelPreview.current = null;
    redrawPending.current = true;
    setViewport(preview.target);
  }, []);
  useEffect(() => () => clearTimeout(wheelPreview.current?.timer), []);
  // The new viewport is drawn: show the offset collected since the commit (usually none), or the
  // wheel zoom still in progress.
  useLayoutEffect(() => {
    redrawPending.current = false;
    drawnViewport.current = viewport;
    const svg = svgRef.current;
    if (!svg) return;
    if (wheelPreview.current) return showWheelPreview();
    const { x, y } = panOffset.current;
    svg.style.transformOrigin = "";
    svg.style.transform = x || y ? `translate(${x}px, ${y}px)` : "";
  }, [viewport, showWheelPreview]);

  const wires = state?.project.wires;
  const labels = state?.project.labels;
  const bounds = useMemo(
    () =>
      unionRects([
        ...(parts ?? []).map(partBounds),
        ...(wires ?? []).map((w) => {
          const xs = w.points.map((p) => p[0]);
          const ys = w.points.map((p) => p[1]);
          return {
            minX: Math.min(...xs),
            minY: Math.min(...ys),
            maxX: Math.max(...xs),
            maxY: Math.max(...ys),
          };
        }),
        ...(labels ?? []).map(labelBounds),
      ]),
    [parts, wires, labels],
  );
  /** Pointer position in the world (grid-snapped), for paste at the pointer; null when outside. */
  const pointerWorld = useRef<Point | null>(null);
  /**
   * While a selection is dragged: the project as it will be after the move (wires rubber-banded,
   * ADR 009), recomputed only when the grid-snapped offset changes. Parts still move by transform.
   */
  const [dragOffset, setDragOffset] = useState<{ ids: readonly string[]; delta: Point } | null>(
    null,
  );
  const project = state?.project;
  const preview = useMemo((): Pick<Project, "parts" | "wires" | "labels"> | null => {
    if (!project || !dragOffset || (dragOffset.delta.x === 0 && dragOffset.delta.y === 0)) {
      return null;
    }
    try {
      const edit = projectEdits.moveItems(dragOffset.ids, dragOffset.delta.x, dragOffset.delta.y);
      return applyEdit(project, emptyHistory(), edit).state;
    } catch (error) {
      if (error instanceof ProjectEditError) return null;
      throw error;
    }
  }, [project, dragOffset]);
  const shownWires = preview?.wires ?? wires;
  const shownLabels = preview?.labels ?? labels;
  // What is connected to what (ADR 009): junction dots, connected pins, the netlist input.
  const connectivity = useMemo(
    () =>
      connectivityOf({
        parts: preview?.parts ?? parts ?? [],
        wires: shownWires ?? [],
        labels: shownLabels ?? [],
      }),
    [preview, parts, shownWires, shownLabels],
  );
  // View sync (ADR 022): pins the breadboard joins that the schematic does not (yet).
  const sync = useMemo(() => (project ? viewSync(project) : null), [project]);
  const ratsnest = useMemo(
    (): (DrawnRatsnestLine & { line: RatsnestLine })[] =>
      (sync?.toDraw ?? []).map((line, i) => ({
        key: `d${i}`,
        from: line.from,
        to: line.to,
        conflict: line.conflict,
        line,
      })),
    [sync],
  );
  const [hoverLine, setHoverLine] = useState<string | null>(null);
  // Pin-name tooltip (ADR 023 §1): the pin under the pointer and every pin's net name.
  const [hoverPin, setHoverPin] = useState<{ part: string; pin: string; at: Point } | null>(null);
  const nets = useMemo(() => (project ? pinNets(project) : null), [project]);
  const placedPins = useMemo(() => placedPinsOf(parts ?? []), [parts]);
  const [hoverAt, setHoverAt] = useState<Point | null>(null);
  // Cross-probing (ADR 022 §6): one selected wire, label or breadboard jumper lights its whole net.
  const probed = useMemo(
    () =>
      project && selectedIds.length === 1 ? probeNet(project, selectedIds[0] as string) : null,
    [project, selectedIds],
  );
  const netGlow = useMemo(() => {
    if (!probed) return null;
    const inNet = (ref: { part: string; pin: string } | undefined) =>
      Boolean(ref && probed.pins.has(`${ref.part}\u0000${ref.pin}`));
    const netWires = (shownWires ?? []).filter((w) => {
      const group = connectivity.groupOf.get(w.id);
      return group !== undefined && inNet(connectivity.groupPin.get(group));
    });
    const pins = placedPinsOf(parts ?? []).filter((p) => inNet(p));
    return { name: probed.name, wires: netWires, pins };
  }, [probed, shownWires, connectivity, parts]);
  const connectedByPart = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const k of connectivity.connectedPins) {
      const [part = "", pin = ""] = k.split("\u0000");
      map.set(part, [...(map.get(part) ?? []), pin]);
    }
    return new Map([...map].map(([part, pins]) => [part, pins.join(",")]));
  }, [connectivity]);
  /** Points a wire can end on: pin ends and any point on an existing wire. */
  const pinPoints = useMemo(
    () => new Set(placedPinsOf(parts ?? []).map((p) => `${p.x},${p.y}`)),
    [parts],
  );
  const isConnectable = useCallback(
    (p: WirePoint) =>
      pinPoints.has(`${p[0]},${p[1]}`) || (wires ?? []).some((w) => segmentAt(w.points, p) >= 0),
    [pinPoints, wires],
  );
  // After a move is committed the parts render at their new place: drop the drag offset in the
  // same frame (before paint), so they never jump.
  useLayoutEffect(() => {
    moveSelectionBy(0, 0, true);
  }, [parts, wires, labels, moveSelectionBy]);
  // Only ids of parts, wires and labels that still exist (after Undo, delete elsewhere…).
  const selection = useMemo(() => {
    const existing = new Set([
      ...(parts ?? []).map((p) => p.id),
      ...(wires ?? []).map((w) => w.id),
      ...(labels ?? []).map((l) => l.id),
    ]);
    return new Set(selectedIds.filter((id) => existing.has(id)));
  }, [parts, wires, labels, selectedIds]);
  /** Selected parts only (rotate and mirror act on parts). */
  const partIds = useMemo(
    () => (parts ?? []).filter((p) => selection.has(p.id)).map((p) => p.id),
    [parts, selection],
  );
  const select = useCallback((ids: readonly string[]) => setSelection(projectId, ids), [projectId]);
  // Live DC results (ADR 011): tags on nets, halos on parts with problems.
  const dc = useLiveResults(projectId);
  // Each map keeps unchanged entries as the same objects (Day 31): a new value ~10 times a second
  // while Run plays re-renders only the parts whose light, reading or state really changed.
  const problems = useStableMap(
    useMemo(
      () => (showDcResults ? problemParts(dc.result) : new Map<string, "error" | "warning">()),
      [dc.result, showDcResults],
    ),
  );
  // What the eye and instruments show (ADR 034 §4): a PWM-driven LED glows at its mean, a meter
  // reads the mean; the Inspector keeps the instantaneous values.
  const perceived = useMemo(() => (dc.result ? perceivedResult(dc.result) : null), [dc.result]);
  const glows = useStableMap(
    useMemo(
      () => (showDcResults && parts ? ledGlows(perceived, parts) : new Map<string, LedGlow>()),
      [showDcResults, perceived, parts],
    ),
  );
  // Meters always show their reading: an instrument the learner placed on purpose.
  const meters = useStableMap(
    useMemo(
      () => (parts ? meterReadings(perceived, parts) : new Map<string, MeterShown>()),
      [perceived, parts],
    ),
  );
  // Output devices (ADR 019): a motor's speed, shown with the other live results.
  const outputs = useStableMap(
    useMemo(
      () =>
        showDcResults && parts ? outputStates(perceived, parts) : new Map<string, OutputShown>(),
      [showDcResults, perceived, parts],
    ),
  );
  // Current-flow dots (ADR 015): off in Low-end mode and when the system asks for less motion.
  const reducedMotion = useReducedMotion();
  const dotsOn = showDcResults && showCurrentFlow && !lowEnd && !reducedMotion;
  // The wire graph changes only with the drawing; the currents with every result (Run: ~30/s).
  const graph = useMemo(
    () => (dotsOn && parts && wires ? wireGraph({ parts, wires, labels: labels ?? [] }) : null),
    [dotsOn, parts, wires, labels],
  );
  const flow = useMemo(
    () => (graph && dc.result?.ok ? currentsOn(graph, pinCurrentMap(dc.result.parts)) : []),
    [graph, dc.result],
  );
  const simGesture = useSimGesture();
  const simPaused = useSimSelect(
    ({ snapshot }) => snapshot?.model === CIRCUIT_MODEL && snapshot.state === "paused",
  );
  const simRunning = useSimSelect(
    ({ snapshot }) => snapshot?.model === CIRCUIT_MODEL && snapshot.state === "running",
  );
  // A buzzer's tone while this project's circuit plays in Run (ADR 019 §3; View ▸ Play buzzer sound).
  const tones = useMemo(
    () =>
      [...outputs].flatMap(([id, shown]) =>
        shown.kind === "buzzer" ? [{ id, frequency: shown.frequency, level: shown.level }] : [],
      ),
    [outputs],
  );
  useBuzzerSound(tones, playSound && simRunning && dc.time !== null);
  const pinMarks = useMemo(
    () => (showDcResults && parts ? problemPins(dc.result, parts) : []),
    [showDcResults, dc.result, parts],
  );
  // The problem the pointer is on in the DC list (cleared when the results change).
  const [focusIssue, setFocusIssue] = useState<{ issue: CircuitIssue; result: DcResult } | null>(
    null,
  );
  const focused = focusIssue && focusIssue.result === dc.result ? focusIssue.issue : null;
  const tags = useMemo(
    () =>
      showDcResults && dc.result && parts && wires
        ? voltageTags(dc.result, connectivity, wires, parts)
        : [],
    [showDcResults, dc.result, connectivity, wires, parts],
  );

  // Track the panel size.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /** The view as the last fit left it, and the drawing it was for. */
  const fitted = useRef<{ view: Viewport; bounds: typeof bounds } | null>(null);
  const showFitted = useCallback((drawing: typeof bounds, room: typeof size) => {
    const view = fitDrawing(drawing, room);
    fitted.current = { view, bounds: drawing };
    setViewport(view);
  }, []);

  // Fit the drawing when the canvas first has a size and whenever another project is shown.
  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    if (fittedFor.current === projectId && viewport) return;
    fittedFor.current = projectId;
    showFitted(bounds, size);
  }, [bounds, projectId, size, viewport, showFitted]);

  /**
   * Zoom to fit. The panel is measured now, not taken from the last ResizeObserver report: right
   * after maximizing a panel (or a window resize) that report can still be the old size. As long as
   * nobody moves the view or changes the drawing, a new panel size fits again: opening a panel
   * below must not cut the drawing off.
   */
  const fit = useCallback(() => {
    const el = ref.current;
    const live =
      el && el.clientWidth > 0 ? { width: el.clientWidth, height: el.clientHeight } : size;
    showFitted(bounds, live);
  }, [bounds, size, showFitted]);
  useEffect(() => {
    const last = fitted.current;
    if (
      size.width &&
      size.height &&
      last &&
      viewport &&
      sameNumbers(last.view, viewport) &&
      sameNumbers(last.bounds, bounds)
    )
      showFitted(bounds, size);
    // Only a size change re-fits; bounds changes keep the user's view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);
  const zoomStep = useCallback(
    (direction: 1 | -1) =>
      setViewport((v) =>
        v ? zoomTo(v, stepZoom(v.zoom, direction), { x: size.width / 2, y: size.height / 2 }) : v,
      ),
    [size],
  );
  /** Zoom typed in the zoom bar, about the middle of the canvas. */
  const zoomExact = useCallback(
    (zoom: number) =>
      setViewport((v) => (v ? zoomTo(v, zoom, { x: size.width / 2, y: size.height / 2 }) : v)),
    [size],
  );

  // Wheel needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      simGesture();
      const rect = element.getBoundingClientRect();
      const at = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      const drawn = drawnViewport.current;
      if (event.shiftKey || !drawn || drag.current?.kind === "pan") {
        flushWheelZoom();
        setViewport((v) => {
          if (!v) return v;
          if (event.shiftKey) return panBy(v, -event.deltaY * unit, 0);
          return wheelZoom(v, event.deltaY * unit, at);
        });
        return;
      }
      const preview = wheelPreview.current;
      if (preview) clearTimeout(preview.timer);
      const target = wheelZoom(preview?.target ?? drawn, event.deltaY * unit, at);
      wheelPreview.current = { target, timer: setTimeout(flushWheelZoom, WHEEL_SETTLE_MS) };
      showWheelPreview();
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [flushWheelZoom, showWheelPreview, simGesture]);

  /** Runs an edit; a refused edit (e.g. off the canvas) becomes a status message, not a crash. */
  const apply = useCallback(
    (target: ProjectStore | null, edit: () => ProjectEdit) => {
      if (!target) return false;
      try {
        return target.getState().apply(edit());
      } catch (error) {
        if (!(error instanceof ProjectEditError)) throw error;
        post("warning", "That change is not possible here (off the drawing area or bad wiring).");
        return false;
      }
    },
    [post],
  );

  const ids = useMemo(() => [...selection], [selection]);
  /** What a group of ids is, for undo labels: "part", "wire", "label" or (mixed) "item". */
  const nounOf = (list: readonly string[]) => {
    const kinds = new Set(
      list.map((id) =>
        parts?.some((p) => p.id === id)
          ? "part"
          : wires?.some((w) => w.id === id)
            ? "wire"
            : "label",
      ),
    );
    return kinds.size === 1 ? ([...kinds][0] as string) : "item";
  };
  const labelIds = useMemo(
    () => (labels ?? []).filter((l) => selection.has(l.id)).map((l) => l.id),
    [labels, selection],
  );
  /** Rotates the selected parts (as a group) and labels (each about its point): one undo step. */
  const rotate = (turns: number) =>
    apply(store, () => {
      if (!labelIds.length) return projectEdits.rotateParts(partIds, turns);
      if (!partIds.length) return projectEdits.rotateLabels(labelIds, turns);
      const a = projectEdits.rotateParts(partIds, turns);
      const b = projectEdits.rotateLabels(labelIds, turns);
      return {
        label: `Rotate ${partIds.length + labelIds.length} items`,
        recipe: (draft) => {
          a.recipe(draft);
          b.recipe(draft);
        },
      };
    });
  const flip = (axis: "x" | "y") => apply(store, () => projectEdits.flipParts(partIds, axis));
  const remove = () => {
    if (apply(store, () => projectEdits.removeItems(ids, nounOf(ids)))) select([]);
  };

  const startPlacing = (type: string, props?: Part["props"]) => {
    setTool({ kind: "place", type, rotation: 0, flip: false, ...(props ? { props } : {}) });
    select([]);
    ref.current?.focus({ preventScroll: true });
  };
  /** The parts drawer starts the place tool through this (latest closure, registered once). */
  const startPlacingRef = useRef<(type: string, props?: Part["props"]) => void>(() => undefined);
  useEffect(() => {
    startPlacingRef.current = startPlacing;
  });
  useEffect(
    () =>
      setPlaceHandler(({ type, props }) => {
        if (!partFor(type)) return false;
        startPlacingRef.current(type, props);
        return true;
      }),
    [],
  );
  /** "Add part" (A): go to the parts drawer's search, where Enter or a click starts placing. */
  const addPart = () => {
    if (!focusPartSearch())
      post("info", "Open the Parts panel (View → Parts, Alt+5) to add parts.");
  };
  const stopPlacing = () => {
    setTool({ kind: "select" });
    setGhost(null);
  };
  const startWiring = () => {
    setTool({ kind: "wire", posture: "horizontal-first", points: [], before: [] });
    select([]);
    ref.current?.focus({ preventScroll: true });
  };
  /** Saves the wire being drawn (if it has a length) and stays in the wire tool. */
  const finishWire = (points: readonly WirePoint[]) => {
    const clean = simplifyWire(points);
    if (clean.length >= 2) apply(store, () => projectEdits.addWire({ id: newId(), points: clean }));
    if (tool.kind === "wire") setTool({ ...tool, points: [], before: [] });
  };
  /** Net label tool: asks for the name first (the last name is offered again). */
  const startLabeling = () => {
    setTool({ kind: "label", name: lastLabelName.current, rotation: 0, naming: true });
    select([]);
  };
  /** Name confirmed: back to the canvas, each click now places a label. */
  const confirmLabelName = (name: string) => {
    if (tool.kind !== "label") return;
    lastLabelName.current = name;
    setTool({ ...tool, name, naming: false });
    ref.current?.focus({ preventScroll: true });
  };

  // ─── Clipboard (ADR 009): validated `robosim-clipboard` JSON as plain text ───────────────────
  const clipboardText = () => {
    const clip = project ? copyItems(project, ids) : null;
    return clip ? serializeClipboard(clip) : null;
  };
  /** Adds clipboard items at the pointer (or offset) and selects them; one undo step. */
  const pasteText = (text: string, verb: "Paste" | "Duplicate") => {
    const clip = parseClipboard(text);
    if (!clip) {
      post("info", "Nothing to paste: the clipboard has no RoboSim schematic items.");
      return;
    }
    if (!project) return;
    const at = verb === "Paste" ? pointerWorld.current : null;
    const items = preparePaste(clip, project, at ? { at } : { offset: PASTE_OFFSET });
    if (apply(store, () => projectEdits.addItems(items, verb))) {
      select([...items.parts, ...items.wires, ...items.labels].map((x) => x.id));
    }
  };

  /** The wire tool's route from its last fixed point to `to`. */
  const wireRoute = (to: WirePoint): WirePoint[] => {
    if (tool.kind !== "wire") return [];
    const last = tool.points[tool.points.length - 1];
    return last ? routeL(last, to, tool.posture) : [];
  };

  const localPoint = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  /** A click on a ratsnest line: draw its wire, or explain a conflict (ADR 022 §4). */
  const fixLine = ({ line }: { line: RatsnestLine }) => {
    if (!project || !store) return;
    const pinName = (ref: RatsnestLine["a"]) =>
      `${parts?.find((q) => q.id === ref.part)?.name ?? ref.part}.${ref.pin}`;
    const names = `${pinName(line.a)} – ${pinName(line.b)}`;
    if (line.conflict) {
      post(
        "warning",
        `The breadboard joins ${line.nets.join(" and ")} (${names}), which the schematic keeps apart: move a lead on the breadboard, or draw the wire here if the board is right.`,
      );
      return;
    }
    try {
      const wire = wireForLine(project, line, newId());
      if (apply(store, () => projectEdits.addWire(wire))) {
        select([wire.id]);
        post("success", `Wire drawn: ${names}, as on the breadboard.`);
      }
    } catch (error) {
      if (!(error instanceof SyncFixError)) throw error;
      post("warning", error.message);
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    setActiveView("schematic");
    pressed.current = true;
    event.currentTarget.focus({ preventScroll: true });
    // A press ends a wheel zoom: it is drawn now, and this press already uses it.
    const viewport = wheelPreview.current?.target ?? viewportState;
    flushWheelZoom();
    if (!viewport) return;
    const screen = localPoint(event);
    const world = toWorld(viewport, screen);

    if (event.button === 1 || (event.button === 0 && spaceHeld)) {
      event.preventDefault(); // no middle-click autoscroll
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { kind: "pan", last: screen };
      setPanning(true);
      return;
    }
    if (event.button === 2) {
      if (tool.kind === "wire" && tool.points.length > 0)
        setTool({ ...tool, points: [], before: [] });
      else if (tool.kind !== "select") stopPlacing();
      return;
    }
    if (event.button !== 0 || !parts || !store) return;

    if (tool.kind === "wire") {
      const snapped = snapToGrid(world, SCHEMATIC_GRID);
      const p: WirePoint = [snapped.x, snapped.y];
      const start = tool.points[0];
      if (!start) {
        setTool({ ...tool, points: [p], before: [] });
        return;
      }
      const last = tool.points[tool.points.length - 1] as WirePoint;
      if (last[0] === p[0] && last[1] === p[1]) return; // second click of a double-click
      const points = simplifyWire([...tool.points, ...wireRoute(p).slice(1)]);
      // Reaching a pin or another wire ends the wire by itself (ADR 009).
      if (isConnectable(p) && !(p[0] === start[0] && p[1] === start[1])) finishWire(points);
      else setTool({ ...tool, points, before: [...tool.before, tool.points] });
      return;
    }

    if (tool.kind === "place") {
      const at = snapToGrid(world, SCHEMATIC_GRID);
      const part = createPart(tool.type, at, parts, {
        id: newId(),
        rotation: tool.rotation,
        flip: tool.flip,
      });
      const placed = apply(store, () =>
        projectEdits.addPart(
          tool.props ? { ...part, props: { ...part.props, ...tool.props } } : part,
        ),
      );
      if (placed) rememberPart(tool.type);
      return;
    }

    if (tool.kind === "label") {
      if (tool.naming) return;
      const at = snapToGrid(world, SCHEMATIC_GRID);
      const placed = apply(store, () =>
        projectEdits.addLabel({
          id: newId(),
          x: at.x,
          y: at.y,
          name: tool.name,
          rotation: tool.rotation,
        }),
      );
      if (placed) {
        const next = nextLabelName(tool.name);
        lastLabelName.current = next;
        setTool({ ...tool, name: next });
      }
      return;
    }

    // Labels and wires first (small and thin, under the parts' padded hit boxes), then parts.
    const tolerance = 5 / scaleOf(viewport);
    const hit =
      hitTestLabel(labels ?? [], world, tolerance) ??
      hitTestWire(wires ?? [], world, tolerance) ??
      hitTest(parts, world, 6 / scaleOf(viewport));
    const line = hit ? null : hitRatsnest(ratsnest, world, tolerance);
    if (line) {
      fixLine(line);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    if (hit) {
      const toggle = event.ctrlKey || event.metaKey;
      let next: string[];
      if (toggle) {
        next = selection.has(hit.id) ? ids.filter((id) => id !== hit.id) : [...ids, hit.id];
      } else if (event.shiftKey) {
        next = selection.has(hit.id) ? ids : [...ids, hit.id];
      } else {
        next = selection.has(hit.id) ? ids : [hit.id];
      }
      select(next);
      drag.current = toggle
        ? null
        : {
            kind: "move",
            ids: next,
            startScreen: screen,
            startWorld: world,
            active: false,
            delta: { x: 0, y: 0 },
            narrowTo:
              !event.shiftKey && selection.has(hit.id) && selection.size > 1 ? hit.id : null,
            pure: project ? isPureMove(project, next) : false,
          };
      return;
    }
    drag.current = {
      kind: "box",
      startScreen: screen,
      startWorld: world,
      additive: event.shiftKey || event.ctrlKey || event.metaKey,
      active: false,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    // During a wheel zoom the pointer is read in the zoom being shown.
    const viewport = wheelPreview.current?.target ?? viewportState;
    if (!viewport) return;
    if (drag.current || tool.kind !== "select") simGesture();
    const screen = localPoint(event);
    const d = drag.current;
    if (d?.kind === "pan") {
      const off = panOffset.current;
      off.x += screen.x - d.last.x;
      off.y += screen.y - d.last.y;
      d.last = screen;
      // Move the already-drawn picture on the compositor; redraw only when the margin runs out.
      if (Math.abs(off.x) > margin * 0.75 || Math.abs(off.y) > margin * 0.75) commitPan();
      else if (svgRef.current && !redrawPending.current) {
        svgRef.current.style.transform = `translate(${off.x}px, ${off.y}px)`;
      }
    }
    const world = toWorld(panBy(viewport, panOffset.current.x, panOffset.current.y), screen);
    if (d && (d.kind === "move" || d.kind === "box")) {
      if (
        !d.active &&
        Math.hypot(screen.x - d.startScreen.x, screen.y - d.startScreen.y) > DRAG_THRESHOLD
      ) {
        d.active = true;
      }
      if (d.active && d.kind === "move") {
        const delta = snapToGrid(
          { x: world.x - d.startWorld.x, y: world.y - d.startWorld.y },
          SCHEMATIC_GRID,
        );
        if (delta.x !== d.delta.x || delta.y !== d.delta.y) {
          d.delta = delta;
          moveSelectionBy(delta.x, delta.y, d.pure);
          // A pure move needs no redraw per step: one render hides the overlays when it starts.
          // Otherwise wires and labels follow through the preview (rubber-banding), re-rendered
          // per grid step.
          if (d.pure) {
            if (!dragOffset) setDragOffset({ ids: d.ids, delta: { x: 0, y: 0 } });
          } else if (wires?.length || labels?.length) setDragOffset({ ids: d.ids, delta });
        }
      }
      if (d.active && d.kind === "box") setBox({ start: d.startWorld, end: world });
    }
    if (tool.kind !== "select") setGhost(snapToGrid(world, SCHEMATIC_GRID));
    const overLine =
      tool.kind === "select" && !d ? hitRatsnest(ratsnest, world, 5 / scaleOf(viewport)) : null;
    if ((overLine?.key ?? null) !== hoverLine) setHoverLine(overLine?.key ?? null);
    if (overLine) setHoverAt(screen);
    // A pin within a few pixels (and no drag): its tooltip.
    const near = 6 / scaleOf(viewport);
    const pin =
      !d && (tool.kind === "select" || tool.kind === "wire")
        ? placedPins.find((q) => Math.abs(q.x - world.x) <= near && Math.abs(q.y - world.y) <= near)
        : undefined;
    if (pin) setHoverPin({ part: pin.part, pin: pin.pin, at: screen });
    else if (hoverPin) setHoverPin(null);
    pointerWorld.current = snapToGrid(world, SCHEMATIC_GRID);
    setCursor(pointerWorld.current);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!d) return;
    if (d.kind === "pan") {
      commitPan();
      setPanning(false);
      return;
    }
    if (d.kind === "move") {
      const delta = d.delta;
      if (!d.active && d.narrowTo) select([d.narrowTo]);
      setDragOffset(null);
      const moved =
        d.active &&
        (delta.x !== 0 || delta.y !== 0) &&
        apply(store, () => projectEdits.moveItems(d.ids, delta.x, delta.y, nounOf(d.ids)));
      // A committed move resets the layer when the new positions render (layout effect below);
      // a refused or empty move resets it now.
      if (!moved) moveSelectionBy(0, 0, true);
      return;
    }
    setBox(null);
    if (!d.active || !viewport || !parts) {
      if (!d.additive) select([]);
      return;
    }
    const end = toWorld(viewport, localPoint(event));
    const rect = rectFromPoints(d.startWorld, end);
    const mode = boxModeOf(d.startWorld, end);
    const found = [
      ...partsInRect(parts, rect, mode),
      ...wiresInRect(wires ?? [], rect, mode),
      ...labelsInRect(labels ?? [], rect, mode),
    ];
    select(d.additive ? [...ids, ...found] : found);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.altKey && event.key.toLowerCase() === "a") {
      event.preventDefault();
      select([
        ...(parts ?? []).map((p) => p.id),
        ...(wires ?? []).map((w) => w.id),
        ...(labels ?? []).map((l) => l.id),
      ]);
      return;
    }
    // Copy, cut and paste (Day 31): the browser's copy / cut / paste events do the work and reach
    // the system clipboard, but Firefox does not send them to a canvas that is not a text field.
    // So the key itself is the trigger, and the event, when it comes in the same moment, wins.
    if (
      mod &&
      !event.altKey &&
      event.target === event.currentTarget &&
      ["c", "x", "v"].includes(event.key.toLowerCase())
    ) {
      const key = event.key.toLowerCase() as "c" | "x" | "v";
      clipboardEvent.current = null;
      if (key !== "v") {
        const text = clipboardText();
        if (!text) return;
        setTimeout(() => {
          if (clipboardEvent.current === key) return;
          lastCopied = text;
          void navigator.clipboard?.writeText(text).catch(() => undefined);
          if (key === "x") remove();
          else post("info", `Copied ${ids.length} ${nounOf(ids)}${ids.length === 1 ? "" : "s"}.`);
        }, 0);
      } else {
        setTimeout(() => {
          if (clipboardEvent.current !== "v" && lastCopied) pasteText(lastCopied, "Paste");
        }, 0);
      }
      return;
    }
    // Ctrl+D duplicates the selection next to itself.
    if (mod && !event.altKey && event.key.toLowerCase() === "d") {
      event.preventDefault();
      const text = clipboardText();
      if (text) pasteText(text, "Duplicate");
      return;
    }
    if (mod || event.altKey) return;
    const placing = tool.kind === "place" ? tool : null;
    const hasSelection = ids.length > 0;
    const step = event.shiftKey ? SCHEMATIC_GRID * 10 : SCHEMATIC_GRID;
    const handled = () => event.preventDefault();
    // Wire tool keys (ADR 009): Enter finishes, Backspace removes the last corner, / switches the
    // corner direction, Esc cancels the wire (a second Esc leaves the tool).
    if (tool.kind === "wire") {
      const drawing = tool.points.length > 0;
      if (event.key === "Enter" && drawing) {
        handled();
        finishWire(tool.points);
        return;
      }
      if (event.key === "Backspace" && drawing) {
        handled();
        setTool({ ...tool, points: tool.before.at(-1) ?? [], before: tool.before.slice(0, -1) });
        return;
      }
      if (event.key === "/") {
        handled();
        setTool({
          ...tool,
          posture: tool.posture === "horizontal-first" ? "vertical-first" : "horizontal-first",
        });
        return;
      }
      if (event.key === "Escape") {
        handled();
        if (drawing) setTool({ ...tool, points: [], before: [] });
        else stopPlacing();
        return;
      }
    }
    // Label tool keys: R turns the next label, Enter / N asks for another name, Esc leaves.
    if (tool.kind === "label" && !tool.naming) {
      if (event.key === "r" || event.key === "R") {
        handled();
        const turns = event.shiftKey ? 3 : 1;
        setTool({
          ...tool,
          rotation: ((tool.rotation + turns * 90) % 360) as NetLabel["rotation"],
        });
        return;
      }
      if (event.key === "Enter" || event.key === "n" || event.key === "N") {
        handled();
        setTool({ ...tool, naming: true });
        return;
      }
    }
    switch (event.key) {
      case " ":
        handled();
        setSpaceHeld(true);
        return;
      case "w":
      case "W":
        handled();
        if (tool.kind !== "wire") startWiring();
        return;
      case "l":
      case "L":
        handled();
        startLabeling();
        return;
      case "a":
      case "A":
        handled();
        addPart();
        return;
      case "Escape":
        if (placing || tool.kind === "label") {
          handled();
          stopPlacing();
        } else if (hasSelection) {
          handled();
          select([]);
        }
        return;
      case "r":
      case "R":
        handled();
        if (placing)
          setTool({ ...placing, rotation: (placing.rotation + (event.shiftKey ? 270 : 90)) % 360 });
        else if (partIds.length || labelIds.length) rotate(event.shiftKey ? -1 : 1);
        return;
      case "x":
      case "X":
      case "y":
      case "Y": {
        handled();
        const axis = event.key.toLowerCase() as "x" | "y";
        if (placing) {
          // Same composition rule as flipParts: mirror-X → rotate(−r); mirror-Y → rotate(180 − r).
          const rotation =
            ((axis === "x" ? -placing.rotation : 180 - placing.rotation) + 360) % 360;
          setTool({ ...placing, flip: !placing.flip, rotation });
        } else if (partIds.length) flip(axis);
        return;
      }
      case "Delete":
      case "Backspace":
        if (hasSelection) {
          handled();
          remove();
        }
        return;
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown":
        if (!hasSelection) return;
        handled();
        apply(store, () =>
          projectEdits.moveItems(
            ids,
            event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0,
            event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0,
            nounOf(ids),
          ),
        );
        return;
      case "f":
      case "F":
      case "Home":
        handled();
        fit();
        return;
      case "+":
      case "=":
        handled();
        zoomStep(1);
        return;
      case "-":
      case "_":
        handled();
        zoomStep(-1);
        return;
    }
  };

  const scale = viewport ? scaleOf(viewport) : 1;
  // The picture is drawn `margin` px bigger on every side: its top-left is at (−margin, −margin).
  const drawViewport = useMemo(
    () => (viewport ? panBy(viewport, margin, margin) : null),
    [viewport, margin],
  );
  const drawSize = useMemo(
    () => ({ width: size.width + 2 * margin, height: size.height + 2 * margin }),
    [size, margin],
  );
  // Stable handlers for the memoized toolbars (Day 31): they keep their identity across renders.
  const onToolChange = useStableCallback((value: string) => {
    if (!value || value === "select") stopPlacing();
    else if (value === "wire") startWiring();
    else if (value === "label") startLabeling();
    else if (value === "part") addPart();
  });
  const onRotate = useStableCallback(() => rotate(1));
  const onFlip = useStableCallback((axis: "x" | "y") => flip(axis));
  const onDelete = useStableCallback(() => remove());
  const onZoomStep = useStableCallback((direction: 1 | -1) => zoomStep(direction));
  const onZoomExact = useStableCallback((zoom: number) => zoomExact(zoom));
  const onZoomRefused = useStableCallback(() =>
    post("warning", `Zoom not changed: type a number from ${ZOOM_RANGE}.`),
  );
  const onZoomDone = useStableCallback(() => ref.current?.focus({ preventScroll: true }));
  const onFit = useStableCallback(() => fit());
  const showLabels = DESIGNATOR_SIZE * scale >= 6;
  /** Sliders and buttons on the parts stay a little longer: at 90 % they are still apart. */
  const showControls = DESIGNATOR_SIZE * scale >= 5.4;
  // Voltage tags hide while dragging (they would show the old values) and when too small to read.
  const showVoltages = showDcResults && !dragOffset && showLabels && !!dc.result?.ok;
  const count = parts?.length ?? 0;
  const ghostSymbol = tool.kind === "place" ? symbolFor(tool.type) : undefined;
  const placingLabel = tool.kind === "place" ? (partFor(tool.type)?.name ?? tool.type) : null;

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="application"
      aria-roledescription="schematic canvas"
      aria-label="Schematic"
      aria-describedby={helpId}
      data-testid="studio-canvas"
      data-tool={tool.kind === "place" ? `place:${tool.type}` : tool.kind}
      onCopy={(event) => {
        if (event.target !== event.currentTarget) return;
        const text = clipboardText();
        if (!text) return;
        clipboardEvent.current = "c";
        event.preventDefault();
        event.clipboardData.setData("text/plain", text);
        lastCopied = text;
        post("info", `Copied ${ids.length} ${nounOf(ids)}${ids.length === 1 ? "" : "s"}.`);
      }}
      onCut={(event) => {
        if (event.target !== event.currentTarget) return;
        const text = clipboardText();
        if (!text) return;
        clipboardEvent.current = "x";
        event.preventDefault();
        event.clipboardData.setData("text/plain", text);
        lastCopied = text;
        remove();
      }}
      onPaste={(event) => {
        if (event.target !== event.currentTarget) return;
        clipboardEvent.current = "v";
        event.preventDefault();
        pasteText(event.clipboardData.getData("text/plain") || (lastCopied ?? ""), "Paste");
      }}
      className={cn(
        "relative h-full overflow-hidden bg-canvas outline-none select-none",
        "focus-visible:ring-1 focus-visible:ring-brand/60 focus-visible:ring-inset",
        panning
          ? "cursor-grabbing"
          : spaceHeld
            ? "cursor-grab"
            : tool.kind !== "select"
              ? "cursor-crosshair"
              : hoverLine
                ? "cursor-pointer"
                : "cursor-default",
        tool.kind === "select" && !lowEnd && "schematic-hover",
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => {
        pressed.current = false;
        endDrag(event);
      }}
      onPointerCancel={(event) => {
        pressed.current = false;
        endDrag(event);
      }}
      onPointerLeave={() => {
        pointerWorld.current = null;
        setCursor(null);
        setGhost(null);
      }}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => {
        if (event.key === " ") setSpaceHeld(false);
      }}
      onBlur={(event) => {
        setSpaceHeld(false);
        // Safari (WebKit): a click on a part re-draws it in the selection layer, so the node under
        // the pointer leaves the page and WebKit moves the focus to <body>. The canvas keeps the
        // keyboard (Delete, R, W…) while it is being pressed (Day 31).
        if (pressed.current && event.relatedTarget === null) {
          // Taken back at once (WebKit keeps a focus change made in the blur handler), and once more
          // after the frame in case the browser finishes its own focus change later.
          const canvasEl = event.currentTarget;
          canvasEl.focus({ preventScroll: true });
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) canvasEl.focus({ preventScroll: true });
          });
        }
      }}
      onDoubleClick={() => {
        if (tool.kind === "wire" && tool.points.length > 0) finishWire(tool.points);
      }}
      onDragOver={(event) => {
        if (!viewport || !store || !dragCarriesPart(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        const rect = event.currentTarget.getBoundingClientRect();
        const at = snapToGrid(
          toWorld(viewport, { x: event.clientX - rect.left, y: event.clientY - rect.top }),
          SCHEMATIC_GRID,
        );
        const type = getActiveDrag()?.type;
        if (
          type &&
          (dropGhost?.type !== type || dropGhost.at.x !== at.x || dropGhost.at.y !== at.y)
        ) {
          setDropGhost({ type, at });
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropGhost(null);
      }}
      onDrop={(event) => {
        setDropGhost(null);
        if (!viewport || !store || !parts) return;
        const request = droppedPart(event.dataTransfer);
        if (!request) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const at = snapToGrid(
          toWorld(viewport, { x: event.clientX - rect.left, y: event.clientY - rect.top }),
          SCHEMATIC_GRID,
        );
        const part = createPart(request.type, at, parts, { id: newId() });
        const placed = apply(store, () =>
          projectEdits.addPart(
            request.props ? { ...part, props: { ...part.props, ...request.props } } : part,
          ),
        );
        if (placed) {
          rememberPart(request.type);
          stopPlacing();
          select([part.id]);
          ref.current?.focus({ preventScroll: true });
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
      onAuxClick={(event) => event.preventDefault()}
    >
      <p id={helpId} className="sr-only">
        A or the Add part button goes to the parts search; choose a part, then click to place it, or
        drag a part from the Parts panel onto the canvas. R rotates, X and Y mirror, Escape stops. W
        starts the wire tool: click to start and to add corners, the wire ends on a pin or another
        wire, Enter or a double click ends it, Backspace removes the last corner, slash switches the
        corner direction. Click to select, Shift or Control click to add, drag on empty space to
        box-select. Arrow keys move the selection, Delete removes it. Mouse wheel zooms, middle
        button or Space and drag pans, F fits the drawing. L places net labels: type the name, press
        Enter, then click on a wire or pin; labels with the same name are one net. Control C, X and
        V copy, cut and paste, Control D duplicates.
      </p>
      {viewport && drawViewport && size.width > 0 ? (
        <div
          ref={svgRef}
          className={cn("absolute", panning && "will-change-transform")}
          style={{
            left: -margin,
            top: -margin,
            width: size.width + 2 * margin,
            height: size.height + 2 * margin,
          }}
        >
          <svg
            width={size.width + 2 * margin}
            height={size.height + 2 * margin}
            className="absolute inset-0"
            aria-hidden
            data-zoom={viewport.zoom}
          >
            <Grid viewport={drawViewport} size={drawSize} lowEnd={lowEnd} />
            <OriginMark viewport={drawViewport} />
            <g
              transform={`matrix(${scale} 0 0 ${scale} ${-drawViewport.originX * scale} ${-drawViewport.originY * scale})`}
              style={
                {
                  "--schematic-stroke": Math.max(6, 1.4 / scale),
                  "--schematic-pin-stroke": Math.max(4, 1.1 / scale),
                } as CSSProperties
              }
            >
              {shownWires ? (
                <WiresLayer
                  wires={shownWires}
                  junctions={connectivity.junctions}
                  selected={selection}
                  moveLayer={wireMoveLayer}
                />
              ) : null}
              {netGlow && !dragOffset ? (
                <g
                  data-testid="schematic-net-highlight"
                  data-net={netGlow.name}
                  data-pins={netGlow.pins.length}
                  style={{ pointerEvents: "none" }}
                >
                  {netGlow.wires.map((w) => (
                    <polyline
                      key={w.id}
                      points={w.points.map((p) => p.join(",")).join(" ")}
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{
                        stroke: "var(--brand)",
                        opacity: 0.3,
                        strokeWidth: "calc(var(--schematic-stroke) * 5)",
                      }}
                    />
                  ))}
                  {netGlow.pins.map((p) => (
                    <circle
                      key={`${p.part}:${p.pin}`}
                      cx={p.x}
                      cy={p.y}
                      r={26}
                      fill="none"
                      style={{ stroke: "var(--brand)", strokeWidth: "var(--schematic-pin-stroke)" }}
                    />
                  ))}
                </g>
              ) : null}
              {drawnParts ? (
                <PartsLayer
                  parts={drawnParts}
                  style={symbolStyle}
                  showLabels={showLabels}
                  selected={selection}
                  moveLayer={moveLayer}
                  connected={connectedByPart}
                  problems={problems}
                  glows={glows}
                  meters={meters}
                  outputs={outputs}
                  animate={!lowEnd && !reducedMotion}
                />
              ) : null}
              {shownLabels ? (
                <LabelsLayer labels={shownLabels} selected={selection} moveLayer={labelMoveLayer} />
              ) : null}
              {dragOffset ? null : (
                <RatsnestLayer
                  lines={ratsnest}
                  width={Math.max(5, 1.6 / scale)}
                  hovered={hoverLine}
                  testId="schematic-ratsnest"
                />
              )}
              {showVoltages ? <NetVoltages tags={tags} /> : null}
              {showDcResults && !dragOffset ? <ProblemPins pins={pinMarks} /> : null}
              {showDcResults && !dragOffset && focused && parts ? (
                <ProblemFocus issue={focused} parts={parts} />
              ) : null}
            </g>
          </svg>
          {/*
          What changes every frame lives in its own SVG on top (Day 31): Chrome re-records the paint
          of a whole <svg> when anything in it changes, so a moving wire preview or the current-flow
          dots no longer repaint the 60-part drawing underneath.
        */}
          <svg
            width={size.width + 2 * margin}
            height={size.height + 2 * margin}
            className="pointer-events-none absolute inset-0"
            aria-hidden
            data-testid="schematic-overlay"
          >
            <g
              transform={`matrix(${scale} 0 0 ${scale} ${-drawViewport.originX * scale} ${-drawViewport.originY * scale})`}
              style={
                {
                  "--schematic-stroke": Math.max(6, 1.4 / scale),
                  "--schematic-pin-stroke": Math.max(4, 1.1 / scale),
                } as CSSProperties
              }
            >
              {dotsOn && !dragOffset && flow.length > 0 ? (
                <CurrentDots currents={flow} moving={!simPaused} />
              ) : null}
              {dropGhost && symbolFor(dropGhost.type) ? (
                <g
                  opacity={0.7}
                  data-testid="drop-ghost"
                  style={
                    { "--schematic-ink": "var(--brand)", pointerEvents: "none" } as CSSProperties
                  }
                >
                  <PlacedSymbol
                    symbol={symbolFor(dropGhost.type) as NonNullable<ReturnType<typeof symbolFor>>}
                    style={symbolStyle}
                    placement={{ ...dropGhost.at, rotation: 0, flip: false }}
                    showLabels={false}
                  />
                </g>
              ) : null}
              <ToolGhost
                tool={tool}
                ghosts={ghostStore}
                ghostSymbol={ghostSymbol}
                symbolStyle={symbolStyle}
              />
              {box ? (
                <rect
                  data-testid="selection-box"
                  {...(() => {
                    const r = rectFromPoints(box.start, box.end);
                    return {
                      x: r.minX,
                      y: r.minY,
                      width: r.maxX - r.minX,
                      height: r.maxY - r.minY,
                    };
                  })()}
                  strokeDasharray={
                    boxModeOf(box.start, box.end) === "touch"
                      ? `${6 / scale} ${4 / scale}`
                      : undefined
                  }
                  style={{
                    fill: "var(--brand-soft)",
                    stroke: "var(--brand)",
                    strokeWidth: 1 / scale,
                  }}
                />
              ) : null}
            </g>
          </svg>
        </div>
      ) : null}

      {viewport && parts && store && size.width > 0 ? (
        <PartControls
          parts={parts}
          viewport={viewport}
          size={size}
          store={store}
          hidden={panning || !!dragOffset || !showControls || tool.kind !== "select"}
        />
      ) : null}

      <span className="pointer-events-none absolute top-2 left-12 font-mono text-2xs text-faint-foreground">
        {store
          ? `SCHEMATIC · ${symbolStyle.toUpperCase()} · ${count} ${count === 1 ? "part" : "parts"}${
              selection.size ? ` · ${selection.size} selected` : ""
            }${placingLabel ? ` · placing ${sentenceCase(placingLabel)}` : ""}${
              tool.kind === "wire" ? " · drawing wires" : ""
            }${tool.kind === "label" ? ` · net label ${tool.name}` : ""}${
              ratsnest.length
                ? ` · ${ratsnest.length} only on the breadboard${sync?.conflicts ? ` (${sync.conflicts} ${sync.conflicts === 1 ? "conflict" : "conflicts"})` : ""}`
                : ""
            }${
              sync?.toBuild.length
                ? ` · ${sync.toBuild.length} still to build on the breadboard`
                : ""
            }${netGlow ? ` · net ${netGlow.name}` : ""}`
          : "SCHEMATIC"}
      </span>
      {(() => {
        // On a pin, the pin's own tooltip wins over a line that ends there.
        const drawn =
          hoverLine && !hoverPin ? ratsnest.find((l) => l.key === hoverLine) : undefined;
        if (!drawn || !hoverAt) return null;
        const pinName = (ref: RatsnestLine["a"]) =>
          `${parts?.find((q) => q.id === ref.part)?.name ?? ref.part}.${ref.pin}`;
        const names = `${pinName(drawn.line.a)} – ${pinName(drawn.line.b)}`;
        return (
          <RatsnestTip
            at={hoverAt}
            conflict={drawn.conflict}
            text={
              drawn.conflict
                ? `Conflict: the breadboard joins ${drawn.line.nets.join(" and ")} (${names}) — click for details`
                : `Only on the breadboard: ${names} — click to draw the wire`
            }
          />
        );
      })()}
      {(() => {
        if (!hoverPin) return null;
        const part = parts?.find((q) => q.id === hoverPin.part);
        if (!part) return null;
        const net = nets?.get(`${hoverPin.part}\u0000${hoverPin.pin}`);
        const solved = dc.result?.ok
          ? dc.result.nets.find((n) =>
              n.pins.some((q) => q.part === hoverPin.part && q.pin === hoverPin.pin),
            )
          : undefined;
        return (
          <PinTip
            at={hoverPin.at}
            testId="schematic-pin-tip"
            text={pinInfoText({
              designator: part.name,
              pin: hoverPin.pin,
              name: pinNameOf(part.type, hoverPin.pin),
              net: net ?? solved?.name,
              voltage: showDcResults ? solved?.voltage : undefined,
            })}
          />
        );
      })()}
      {tool.kind === "label" && tool.naming ? (
        <LabelNameBox
          key={tool.name}
          initial={tool.name}
          onConfirm={confirmLabelName}
          onCancel={() => {
            stopPlacing();
            ref.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
      {!store ? (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-faint-foreground">
          Create or open a project to start drawing.
        </p>
      ) : null}

      {store ? (
        <ToolPalette
          value={tool.kind === "place" ? "part" : tool.kind}
          placing={tool.kind === "place" ? { type: tool.type, label: placingLabel ?? "" } : null}
          symbolStyle={symbolStyle}
          canRotate={partIds.length + labelIds.length > 0}
          canFlip={partIds.length > 0}
          canDelete={selection.size > 0}
          onTool={onToolChange}
          onRotate={onRotate}
          onFlip={onFlip}
          onDelete={onDelete}
        />
      ) : null}

      {viewport ? (
        <ZoomBar
          zoom={viewport.zoom}
          onZoomStep={onZoomStep}
          onZoomExact={onZoomExact}
          onRefuse={onZoomRefused}
          onDone={onZoomDone}
          onFit={onFit}
        />
      ) : null}
      {store && showDcResults ? (
        <DcStatus
          result={dc.result}
          solving={dc.solving}
          onFocusIssue={(issue) =>
            setFocusIssue(issue && dc.result ? { issue, result: dc.result } : null)
          }
          onSelectParts={(ids) => {
            setTool({ kind: "select" });
            select(ids);
            ref.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
      <SimReadout />
    </div>
  );
}
