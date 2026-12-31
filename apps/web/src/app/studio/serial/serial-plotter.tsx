"use client";

/**
 * The Serial Plotter (ADR 033 §5): the numbers a board's sketch prints, drawn as live curves, as in
 * the Arduino IDE 2. `Serial.println(a)` or `Serial.print(a); Serial.print(" "); Serial.println(b)`
 * gives unnamed curves; `temp:21.5,hum:40` gives named ones. The x axis is the sketch's time.
 * Drawn with uPlot (canvas) like the Oscilloscope, at most once per frame (Low-end: ~8 per second).
 */
import { BOARD_PARTS, formatSI, type Part } from "@robosim/core";
import { Button, IconButton } from "@robosim/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@robosim/ui/components/select";
import { cn } from "@robosim/ui/lib/utils";
import { Eraser, Pause, Play, Unplug } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { useActiveProject } from "../studio-project";
import { useStudioStatus } from "../studio-status";
import { baudMatches, wireBaud } from "./serial-log";
import { chosenBoard, nominalBaud } from "./serial-monitor";
import { MAX_SERIES } from "./serial-plot";
import {
  clearPlot,
  monitorSettings,
  serialPlot,
  serialPort,
  setMonitorSettings,
  subscribeSerial,
  useSerialSelect,
  useSerialVersion,
} from "./serial-store";
import type { PlotBuffer } from "./serial-plot";
import type { SerialPort } from "@robosim/core";

/** Points shown at once (the Arduino IDE shows 50; more fits a wide screen). */
export const WINDOW_SIZES = [50, 100, 200, 500, 1000, 2000] as const;
const DEFAULT_WINDOW = 200;
const LOW_END_REDRAW_MS = 120;
const CURVE_COLORS = ["--ch1", "--ch2", "--ch3", "--ch4", "--ch5", "--ch6", "--ch7", "--ch8"];

const isBoard = (part: Part) => Object.hasOwn(BOARD_PARTS, part.type);
const cssColor = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";

/** "21.5", "0.00123", "1.2e+6": a value as the legend shows it (up to 6 significant digits). */
export function plotValue(value: number): string {
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e6 || abs < 1e-4) return value.toExponential(3);
  return String(Number(value.toPrecision(6)));
}

export function SerialPlotterPanel() {
  const { state } = useActiveProject();
  const project = state?.project;
  const boards = useMemo(() => project?.parts.filter(isBoard) ?? [], [project?.parts]);
  const [, setPick] = useState(0);
  const board = boards.find((b) => b.id === chosenBoard.get(project?.id ?? "")) ?? boards[0];

  if (!project) return <Note text="Open or create a project to use the Serial Plotter." />;
  if (!board) {
    return (
      <Note text="No board in this circuit. Add an Arduino: the numbers its sketch prints with Serial.println are drawn here." />
    );
  }
  return (
    <Plotter
      key={`${project.id}:${board.id}`}
      projectId={project.id}
      boards={boards}
      board={board}
      onBoard={(id) => {
        chosenBoard.set(project.id, id);
        setPick((n) => n + 1);
      }}
    />
  );
}

function Note({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-center">
      <p className="max-w-80 text-2xs leading-relaxed text-faint-foreground">{text}</p>
    </div>
  );
}

function Plotter({
  projectId,
  boards,
  board,
  onBoard,
}: {
  projectId: string;
  boards: readonly Part[];
  board: Part;
  onBoard: (id: string) => void;
}) {
  // What changes rarely; the numbers themselves are drawn without re-rendering this panel.
  const { lowEnd } = useStudioStatus();
  const plot = serialPlot(projectId, board.id);
  const port = useSerialSelect(() => serialPort(projectId, board.id));
  const settings = useSerialSelect(() => monitorSettings(projectId, board.id));
  const seriesKey = useSerialSelect(() => serialPlot(projectId, board.id).series.join("\u0000"));
  const empty = useSerialSelect(() => serialPlot(projectId, board.id).length === 0);
  const ignored = useSerialSelect(() => serialPlot(projectId, board.id).ignored);
  const name = board.name || board.id;
  const [windowSize, setWindowSize] = useState<number>(DEFAULT_WINDOW);
  /** Paused: `plot.total` when the view was frozen (new values are still kept). */
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [theme, setTheme] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<uPlot | null>(null);
  const names = seriesKey ? seriesKey.split("\u0000") : [];

  // Canvas colours are read once: recreate the chart when the theme changes.
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme((t) => t + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const grid = cssColor("--border");
    const text = cssColor("--muted-foreground");
    const axis = {
      stroke: text,
      font: "10px var(--font-mono), monospace",
      grid: { stroke: grid, width: 1 },
      ticks: { show: false },
    };
    const curves = seriesKey ? seriesKey.split("\u0000") : [];
    const options: uPlot.Options = {
      width: Math.max(100, element.clientWidth),
      height: Math.max(80, element.clientHeight),
      legend: { show: false },
      cursor: { show: false },
      select: { show: false, left: 0, top: 0, width: 0, height: 0 },
      scales: { x: { time: false } },
      axes: [
        { ...axis, size: 22, values: (_u, splits) => splits.map((s) => formatSI(s, "s", 4)) },
        {
          ...axis,
          size: 48,
          values: (_u, splits) => splits.map((s) => plotValue(s)),
        },
      ],
      series: [
        {},
        ...curves.map((label, i) => ({
          label,
          stroke: cssColor(CURVE_COLORS[i % CURVE_COLORS.length]!),
          width: 1.5,
          points: { show: false },
          spanGaps: true,
          show: !hidden.has(label),
        })),
      ],
    };
    const made = new uPlot(options, [[], ...curves.map(() => [])], element);
    chart.current = made;
    const resize = new ResizeObserver(() =>
      made.setSize({
        width: Math.max(100, element.clientWidth),
        height: Math.max(80, element.clientHeight),
      }),
    );
    resize.observe(element);
    return () => {
      resize.disconnect();
      made.destroy();
      chart.current = null;
    };
    // `hidden` is applied by setSeries below; a new chart only for new curves or another theme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesKey, theme]);

  useEffect(() => {
    const made = chart.current;
    if (!made) return;
    plot.series.forEach((label, i) => {
      const show = !hidden.has(label);
      if (made.series[i + 1]?.show !== show) made.setSeries(i + 1, { show });
    });
  }, [hidden, plot, seriesKey]);

  // Draw the newest window (or the frozen one) once per frame; Low-end: about 8 times a second.
  const lastDraw = useRef(0);
  useEffect(() => {
    let frame = 0;
    let wait: ReturnType<typeof setTimeout> | null = null;
    let drawn = -1;
    const draw = () => {
      frame = 0;
      const made = chart.current;
      const element = box.current;
      if (!made || !element || element.clientWidth === 0) return;
      lastDraw.current = performance.now();
      drawn = plot.version;
      const behind = pausedAt === null ? 0 : plot.total - pausedAt;
      const { x, ys } = plot.window(windowSize, behind);
      made.setData([x, ...ys], true);
    };
    const go = () => {
      wait = null;
      frame = requestAnimationFrame(draw);
    };
    const schedule = (force: boolean) => {
      if (frame || wait) return;
      if (!force && plot.version === drawn) return; // another board's bytes
      if (!force && pausedAt !== null) return; // frozen: nothing new to show
      const due = lowEnd ? lastDraw.current + LOW_END_REDRAW_MS - performance.now() : 0;
      if (due > 0) wait = setTimeout(go, due);
      else go();
    };
    schedule(true);
    const unsubscribe = subscribeSerial(() => schedule(false));
    // A hidden panel skips drawing: draw when it is shown (its size changes from 0) or resized.
    const shown = new ResizeObserver(() => schedule(true));
    if (box.current) shown.observe(box.current);
    return () => {
      unsubscribe();
      shown.disconnect();
      if (frame) cancelAnimationFrame(frame);
      if (wait) clearTimeout(wait);
    };
  }, [plot, windowSize, pausedAt, seriesKey, theme, lowEnd]);

  const baud = wireBaud(port);
  const mismatch = baud !== null && !baudMatches(settings.baud, baud);

  const toggle = (label: string) =>
    setHidden((was) => {
      const next = new Set(was);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-1" data-testid="serial-plotter">
      <h2 className="sr-only">Serial Plotter</h2>
      <div className="flex h-(--panel-header-h) shrink-0 items-center gap-1.5 border-b border-border px-1.5">
        {boards.length > 1 ? (
          <Select value={board.id} onValueChange={onBoard}>
            <SelectTrigger size="sm" aria-label="Board" className="w-auto max-w-40 border-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {boards.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name || b.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="px-1 text-xs text-muted-foreground">{name}</span>
        )}
        <PlotStatus plot={plot} port={port} pausedAt={pausedAt} />
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <IconButton
            label={pausedAt === null ? "Pause the plot (new values are kept)" : "Resume: show live"}
            size="icon-sm"
            aria-pressed={pausedAt !== null}
            className={cn(pausedAt !== null && "bg-brand-soft text-brand")}
            onClick={() => setPausedAt(pausedAt === null ? plot.total : null)}
            data-testid="plotter-pause"
          >
            {pausedAt === null ? <Pause aria-hidden /> : <Play aria-hidden />}
          </IconButton>
          <IconButton
            label="Clear the plot"
            size="icon-sm"
            onClick={() => {
              setPausedAt(null);
              setHidden(new Set());
              clearPlot(projectId, board.id);
            }}
            data-testid="plotter-clear"
          >
            <Eraser aria-hidden />
          </IconButton>
          <Select value={String(windowSize)} onValueChange={(v) => setWindowSize(Number(v))}>
            <SelectTrigger
              size="sm"
              aria-label="Points shown"
              className="w-28"
              data-testid="plotter-window"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WINDOW_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size} points
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {mismatch && port?.baud ? (
        <p
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-border bg-surface-2 px-2.5 py-1 text-2xs text-warning"
          data-testid="plotter-mismatch"
        >
          The sketch sends at {nominalBaud(port.baud)} baud and the monitor listens at{" "}
          {settings.baud}: the numbers cannot be read.
          <Button
            size="sm"
            variant="outline"
            className="ml-auto h-5 px-1.5 text-2xs"
            onClick={() =>
              setMonitorSettings(projectId, board.id, {
                baud: nominalBaud(port.baud ?? settings.baud),
              })
            }
          >
            Use {nominalBaud(port.baud)}
          </Button>
        </p>
      ) : null}
      {names.length > 0 ? (
        <ul
          className="flex shrink-0 flex-wrap gap-x-1 gap-y-0.5 border-b border-border px-1.5 py-1"
          aria-label="Curves"
          data-testid="plotter-legend"
        >
          {names.map((label, i) => {
            const shown = !hidden.has(label);
            return (
              <li key={label}>
                <button
                  type="button"
                  aria-pressed={shown}
                  title={shown ? `Hide ${label}` : `Show ${label}`}
                  onClick={() => toggle(label)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 font-mono text-2xs hover:bg-surface-2",
                    !shown && "opacity-45",
                  )}
                >
                  <span
                    aria-hidden
                    className="h-0.5 w-3 rounded-full"
                    style={{ background: `var(${CURVE_COLORS[i % CURVE_COLORS.length]})` }}
                  />
                  <span className="text-foreground">{label}</span>
                  <LegendValue plot={plot} index={i} windowSize={windowSize} pausedAt={pausedAt} />
                </button>
              </li>
            );
          })}
          {ignored > 0 ? (
            <li className="px-1.5 py-0.5 text-2xs text-warning">
              +{ignored} more not plotted (at most {MAX_SERIES} curves)
            </li>
          ) : null}
        </ul>
      ) : null}
      <div className="relative min-h-0 flex-1">
        <div
          ref={box}
          data-testid="plotter-screen"
          className="absolute inset-0 overflow-hidden bg-canvas"
        />
        {empty ? (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-2xs leading-relaxed text-faint-foreground">
            Print numbers to plot them, one line per point: Serial.println(value), or several
            separated by spaces or commas, or named as temp:21.5,hum:40.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The status line: follows every new point (a small component, so nothing else re-renders). */
function PlotStatus({
  plot,
  port,
  pausedAt,
}: {
  plot: PlotBuffer;
  port: SerialPort | null;
  pausedAt: number | null;
}) {
  useSerialVersion();
  const status = !port
    ? "Not running: press Run to start the program."
    : port.baud === null
      ? port.usb
        ? "USB: the board is starting…"
        : "Serial is off: the sketch has not called Serial.begin()."
      : plot.length === 0
        ? "Waiting for numbers…"
        : pausedAt !== null
          ? `Paused · ${plot.total - pausedAt} new points kept`
          : `Plotting · ${plot.length} points`;
  return (
    <span
      className={cn(
        "min-w-0 truncate text-2xs",
        port && port.baud === null ? "text-warning" : "text-faint-foreground",
      )}
      data-testid="plotter-status"
      title={status}
    >
      {!port || port.baud === null ? <Unplug aria-hidden className="mr-1 inline size-3" /> : null}
      {status}
    </span>
  );
}

/** A curve's last value in view: live, or that of the frozen picture while paused. */
function LegendValue({
  plot,
  index,
  windowSize,
  pausedAt,
}: {
  plot: PlotBuffer;
  index: number;
  windowSize: number;
  pausedAt: number | null;
}) {
  useSerialVersion();
  let value: number | null = null;
  if (pausedAt === null) value = plot.latest()[index] ?? null;
  else {
    const column = plot.window(windowSize, plot.total - pausedAt).ys[index] ?? [];
    for (let i = column.length - 1; i >= 0 && value === null; i--) {
      if (!Number.isNaN(column[i])) value = column[i] ?? null;
    }
  }
  return (
    <span className="text-muted-foreground tabular-nums">
      {value === null ? "–" : plotValue(value)}
    </span>
  );
}
