"use client";

/**
 * The Logic Analyzer (ADR 040): the levels of a board's pins as lines over time, and a view of all
 * its pins as they are now. The simulation records every change with the chip's own clock, so a
 * pulse is measured as exactly as the program made it. The picture follows the present until the
 * person clicks or drags in it; then it holds still, to measure in.
 */
import {
  BOARD_PARTS,
  type LogicRecording,
  boardById,
  ioPinsOf,
  measure,
  nearestEdge,
  stretches,
  type Part,
  type PinMode,
} from "@robosim/core";
import { Button, IconButton } from "@robosim/ui/components/button";
import { Segmented, SegmentedItem } from "@robosim/ui/components/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@robosim/ui/components/select";
import { cn } from "@robosim/ui/lib/utils";
import { Pause, Radio, StepForward, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { chosenBoard } from "../serial/serial-monitor";
import { serialPort } from "../serial/serial-store";
import { useActiveProject } from "../studio-project";
import { useSimController } from "../studio-simulation";
import { useStudioStatus } from "../studio-status";
import { logicRecording, recordingState, subscribeLogic, useLogicSelect } from "./logic-store";
import {
  DEFAULT_SPAN,
  changeText,
  cursorText,
  measurementText,
  moved,
  pinsInUse,
  pulseText,
  rowText,
  tickStep,
  timeLabel,
  windowOf,
  zoomed,
  type View,
} from "./logic-view";

const ROW = 28;
const AXIS = 20;
const LOW_END_REDRAW_MS = 120;
/** The numbers beside the lines change at most this often: faster cannot be read. */
const READOUT_MS = 250;
/** A click this close (px) to a level change takes its exact time. */
const SNAP = 7;
const COLORS = ["--ch1", "--ch2", "--ch3", "--ch4", "--ch5", "--ch6", "--ch7", "--ch8"];

const isBoard = (part: Part) => Object.hasOwn(BOARD_PARTS, part.type);
const cssColor = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";

const MODE_TEXT: Readonly<Record<PinMode, string>> = {
  input: "IN",
  "input-pullup": "PULL-UP",
  "input-pulldown": "PULL-DOWN",
  "output-low": "OUT",
  "output-high": "OUT",
};

type Shown = "timeline" | "pins";
/** What the person set for each board, kept while the page is open. */
type Kept = { shown: Shown; view: View; chosen: readonly string[] | null };
const kept = new Map<string, Kept>();

export function LogicAnalyzerPanel() {
  const { state } = useActiveProject();
  const project = state?.project;
  const boards = useMemo(() => project?.parts.filter(isBoard) ?? [], [project?.parts]);
  const [, setPick] = useState(0);
  const board = boards.find((b) => b.id === chosenBoard.get(project?.id ?? "")) ?? boards[0];

  if (!project) return <Note text="Open or create a project to use the Logic Analyzer." />;
  if (!board) {
    return (
      <Note text="No board in this circuit. Add an Arduino: the levels of its pins are drawn here over time." />
    );
  }
  return (
    <Analyzer
      key={`${project.id}:${board.id}:${board.type}`}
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

function Analyzer({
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
  const id = `${projectId}\u0000${board.id}`;
  const name = board.name || board.id;
  const start = kept.get(id);
  const [shown, setShown] = useState<Shown>(start?.shown ?? "timeline");
  const [view, setView] = useState<View>(start?.view ?? { span: DEFAULT_SPAN, right: null });
  /** The pins the person picked, or null: those in use. */
  const [chosen, setChosen] = useState<readonly string[] | null>(start?.chosen ?? null);
  const [cursors, setCursors] = useState<{ a: number | null; b: number | null }>({
    a: null,
    b: null,
  });
  useEffect(() => void kept.set(id, { shown, view, chosen }), [id, shown, view, chosen]);

  const recording = useLogicSelect(() => logicRecording(projectId, board.id));
  const running = useLogicSelect(() => recordingState(projectId));
  const inUse = useLogicSelect(() => pinsInUse(logicRecording(projectId, board.id)).join(" "));
  const all = useMemo(() => {
    const definition = boardById(BOARD_PARTS[board.type] ?? "");
    return definition ? ioPinsOf(definition) : [];
  }, [board.type]);
  const pins = useMemo(
    () => (chosen ? all.filter((pin) => chosen.includes(pin)) : inUse.split(" ").filter(Boolean)),
    [chosen, all, inUse],
  );

  // A new run: the old view and cursors point at times that are gone.
  const [seen, setSeen] = useState(recording);
  if (seen !== recording) {
    setSeen(recording);
    setCursors({ a: null, b: null });
    setView((was) => ({ span: was.span, right: null }));
  }

  const controller = useSimController();
  const { post } = useStudioStatus();
  const [stepping, setStepping] = useState(false);
  /** Where the last step stopped, until the program goes on. */
  const [stopped, setStopped] = useState("");
  // Cleared as it starts to run, not while it does: a step's answer may come before the snapshot
  // that says "paused".
  const [wasRunning, setWasRunning] = useState(running);
  if (wasRunning !== running) {
    setWasRunning(running);
    if (running === "running") setStopped("");
  }
  /** On to the next change of a pin shown; the cursors then mark it and the one before. */
  const nextChange = async () => {
    if (stepping) return;
    setStepping(true);
    try {
      const change = await controller.stepToChange(board.id, pins);
      if (!change) {
        setStopped("");
        if (change === null) post("info", `${name}: none of the pins shown changed for now.`);
        return;
      }
      setStopped(changeText(change));
      setCursors((was) => ({ a: change.time, b: was.a }));
      setView((was) => ({ span: was.span, right: null }));
    } catch (error) {
      post("error", `Simulation error: ${error instanceof Error ? error.message : "unknown"}.`);
    } finally {
      setStepping(false);
    }
  };

  const until = () => logicRecording(projectId, board.id)?.until ?? 0;
  const zoom = (factor: number) => setView((was) => zoomed(was, factor, 0.5, until()));
  const live = view.right === null;
  const status = !recording
    ? "Press Run: every pin is recorded."
    : running === "stopped"
      ? "Stopped · the last run"
      : running === "paused"
        ? live
          ? stopped || "Paused"
          : "Paused · held"
        : live
          ? "Live"
          : "Held · still recording";

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-1" data-testid="logic-analyzer">
      <h2 className="sr-only">Logic Analyzer</h2>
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
        <Segmented
          aria-label="Show"
          className="h-6"
          value={shown}
          onValueChange={(value) => setShown(value as Shown)}
        >
          <SegmentedItem value="timeline">Timeline</SegmentedItem>
          <SegmentedItem value="pins">Pins</SegmentedItem>
        </Segmented>
        <span
          className="min-w-0 truncate text-2xs text-faint-foreground"
          data-testid="logic-status"
          title={status}
        >
          {status}
        </span>
        {shown === "timeline" ? (
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {cursors.a !== null || cursors.b !== null ? (
              <>
                <span
                  className="px-1 font-mono text-2xs text-foreground tabular-nums"
                  data-testid="logic-cursors"
                >
                  {cursorText(cursors.a, cursors.b, view.span)}
                </span>
                <IconButton
                  label="Remove the cursors"
                  size="icon-sm"
                  onClick={() => setCursors({ a: null, b: null })}
                >
                  <X aria-hidden />
                </IconButton>
              </>
            ) : null}
            <IconButton
              label="Run to the next change of a pin shown, and pause there"
              size="icon-sm"
              disabled={stepping}
              onClick={() => void nextChange()}
              data-testid="logic-next"
            >
              <StepForward aria-hidden />
            </IconButton>
            <IconButton label="Zoom out" size="icon-sm" onClick={() => zoom(2)}>
              <ZoomOut aria-hidden />
            </IconButton>
            <IconButton label="Zoom in" size="icon-sm" onClick={() => zoom(0.5)}>
              <ZoomIn aria-hidden />
            </IconButton>
            <IconButton
              label={live ? "Hold the picture (recording goes on)" : "Follow live again"}
              size="icon-sm"
              aria-pressed={!live}
              className={cn(!live && "bg-brand-soft text-brand")}
              onClick={() =>
                setView((was) => ({
                  span: was.span,
                  right: was.right === null ? windowOf(was, until()).to : null,
                }))
              }
              data-testid="logic-hold"
            >
              {live ? <Pause aria-hidden /> : <Radio aria-hidden />}
            </IconButton>
          </div>
        ) : null}
      </div>
      {shown === "pins" ? (
        <PinStates
          projectId={projectId}
          part={board.id}
          all={all}
          pins={pins}
          automatic={chosen === null}
          onChoose={setChosen}
        />
      ) : pins.length === 0 ? (
        <Note
          text={
            chosen
              ? "No pin is chosen. Pick some under Pins."
              : recording
                ? "The program has not used a pin yet."
                : "Press Run: the pins the program uses appear here, each with its level over time."
          }
        />
      ) : (
        <Timeline
          projectId={projectId}
          part={board.id}
          pins={pins}
          view={view}
          onView={setView}
          cursors={cursors}
          onCursors={setCursors}
          onNext={() => void nextChange()}
        />
      )}
    </div>
  );
}

function Timeline({
  projectId,
  part,
  pins,
  view,
  onView,
  cursors,
  onCursors,
  onNext,
}: {
  projectId: string;
  part: string;
  pins: readonly string[];
  view: View;
  onView: (change: (was: View) => View) => void;
  cursors: { a: number | null; b: number | null };
  onCursors: (
    change: (was: { a: number | null; b: number | null }) => { a: number | null; b: number | null },
  ) => void;
  onNext: () => void;
}) {
  const { lowEnd } = useStudioStatus();
  const axis = useRef<HTMLCanvasElement>(null);
  const lines = useRef<HTMLCanvasElement>(null);
  const [theme, setTheme] = useState(0);
  const [readouts, setReadouts] = useState<readonly { text: string; measured: boolean }[]>([]);
  const [hover, setHover] = useState<{ x: number; row: number } | null>(null);
  const [hoverText, setHoverText] = useState("");
  const drag = useRef<{ x: number; right: number; moved: boolean } | null>(null);

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme((t) => t + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  // Drawn at most once per frame, whatever changed; Low-end: about 8 times a second.
  const lastDraw = useRef(0);
  const lastReadout = useRef(0);
  useEffect(() => {
    const canvas = lines.current;
    const top = axis.current;
    if (!canvas || !top) return;
    const colors = {
      grid: cssColor("--border"),
      text: cssColor("--muted-foreground"),
      strong: cssColor("--foreground"),
      brand: cssColor("--brand"),
      rows: pins.map((_, i) => cssColor(COLORS[i % COLORS.length]!)),
    };
    let frame = 0;
    let wait: ReturnType<typeof setTimeout> | null = null;
    let late: ReturnType<typeof setTimeout> | null = null;

    const readout = (recording: LogicRecording, from: number, to: number) => {
      lastReadout.current = performance.now();
      const next = pins.map((pin) => {
        const trace = recording.traces[recording.pins.indexOf(pin)];
        if (!trace) return { text: "", measured: false };
        // The bits the serial hardware sends are not recorded (ADR 040 §4).
        if (pin === "D1" && serialPort(projectId, part)?.baud)
          return { text: "Serial Monitor", measured: false };
        return rowText(trace, from, Math.min(to, recording.until));
      });
      setReadouts((was) =>
        was.length === next.length && was.every((r, i) => r.text === next[i]!.text) ? was : next,
      );
    };

    const draw = () => {
      frame = 0;
      const width = canvas.clientWidth;
      if (width === 0) return;
      lastDraw.current = performance.now();
      const recording = logicRecording(projectId, part);
      const { from, to } = windowOf(view, recording?.until ?? 0);
      const at = (time: number) => ((time - from) / (to - from)) * width;
      const height = pins.length * ROW;
      const ratio = window.devicePixelRatio || 1;
      const paper = (element: HTMLCanvasElement, h: number) => {
        const [w, tall] = [Math.round(width * ratio), Math.round(h * ratio)];
        if (element.width !== w) element.width = w;
        if (element.height !== tall) element.height = tall;
        const context = element.getContext("2d");
        context?.setTransform(ratio, 0, 0, ratio, 0, 0);
        context?.clearRect(0, 0, width, h);
        return context;
      };
      const c = paper(canvas, height);
      const head = paper(top, AXIS);
      if (!c || !head) return;

      const step = tickStep(to - from, width);
      head.font = "10px ui-monospace, monospace";
      head.fillStyle = colors.text;
      head.textAlign = "center";
      c.lineWidth = 1;
      c.strokeStyle = colors.grid;
      for (let k = Math.ceil(from / step - 1e-9); k * step <= to; k++) {
        const x = Math.round(at(k * step)) + 0.5;
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, height);
        c.stroke();
        const label = timeLabel(k * step, step);
        const half = head.measureText(label).width / 2;
        if (x > half && x < width - half) head.fillText(label, x, 14);
      }

      if (recording) {
        const end = Math.min(width, at(recording.until));
        pins.forEach((pin, row) => {
          const y = row * ROW;
          const [high, low] = [y + 6.5, y + ROW - 6.5];
          c.strokeStyle = colors.grid;
          c.beginPath();
          c.moveTo(0, y + ROW - 0.5);
          c.lineTo(width, y + ROW - 0.5);
          c.stroke();
          const trace = recording.traces[recording.pins.indexOf(pin)];
          if (!trace || end <= 0) return;
          // Nothing is known before the oldest change kept, nor after the present.
          const first = Math.max(0, at(trace.from));
          if (first >= end) return;
          c.save();
          c.beginPath();
          c.rect(first, y, end - first, ROW);
          c.clip();
          c.strokeStyle = c.fillStyle = colors.rows[row]!;
          c.lineWidth = 1.5;
          c.beginPath();
          let last: number | null = null;
          for (const { x0, x1, kind } of stretches(trace, from, to, width)) {
            if (kind === "busy") {
              c.globalAlpha = 0.45;
              c.fillRect(x0, high, x1 - x0, low - high);
              c.globalAlpha = 1;
              last = null;
              continue;
            }
            const level = kind === "high" ? high : low;
            if (last === null) c.moveTo(x0, level);
            else c.lineTo(x0, level);
            c.lineTo(x1, level);
            last = level;
          }
          c.stroke();
          c.restore();
        });
        for (const gap of recording.gaps) {
          const [x0, x1] = [Math.max(0, at(gap.from)), Math.min(width, at(gap.to))];
          if (x1 <= x0) continue;
          c.globalAlpha = 0.18;
          c.fillStyle = colors.strong;
          c.fillRect(x0, 0, Math.max(1, x1 - x0), height);
          c.globalAlpha = 1;
        }
      }

      const vertical = (x: number, color: string, dash: number[]) => {
        c.strokeStyle = color;
        c.setLineDash(dash);
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(Math.round(x) + 0.5, 0);
        c.lineTo(Math.round(x) + 0.5, height);
        c.stroke();
        c.setLineDash([]);
      };
      if (hover) vertical(hover.x, colors.text, [3, 3]);
      for (const [name, time] of [
        ["A", cursors.a],
        ["B", cursors.b],
      ] as const) {
        if (time === null) continue;
        const x = at(time);
        if (x < 0 || x > width) continue;
        vertical(x, colors.brand, []);
        head.fillStyle = colors.brand;
        head.fillRect(x - 6, 5, 12, 12);
        head.fillStyle = cssColor("--surface-1");
        head.fillText(name, x, 14.5);
        head.fillStyle = colors.text;
      }

      if (recording) {
        const trace = hover && recording.traces[recording.pins.indexOf(pins[hover.row] ?? "")];
        const time = hover ? from + (hover.x / width) * (to - from) : 0;
        setHoverText(
          hover && trace && time <= recording.until && time >= trace.from
            ? pulseText(pins[hover.row]!, trace, time)
            : "",
        );
        const due = lastReadout.current + READOUT_MS - performance.now();
        if (due <= 0) readout(recording, from, to);
        else {
          if (late) clearTimeout(late);
          late = setTimeout(() => readout(recording, from, to), due);
        }
      }
    };
    const schedule = () => {
      if (frame || wait) return;
      const due = lowEnd ? lastDraw.current + LOW_END_REDRAW_MS - performance.now() : 0;
      const go = () => {
        wait = null;
        frame = requestAnimationFrame(draw);
      };
      if (due > 0) wait = setTimeout(go, due);
      else go();
    };
    schedule();
    const unsubscribe = subscribeLogic(() => {
      // Held: what is on screen changes only while the present is still in it.
      const until = logicRecording(projectId, part)?.until ?? 0;
      if (view.right === null || until <= windowOf(view, until).to) schedule();
    });
    const sized = new ResizeObserver(schedule);
    sized.observe(canvas);
    return () => {
      unsubscribe();
      sized.disconnect();
      if (frame) cancelAnimationFrame(frame);
      if (wait) clearTimeout(wait);
      if (late) clearTimeout(late);
    };
  }, [projectId, part, pins, view, cursors, hover, theme, lowEnd]);

  const until = () => logicRecording(projectId, part)?.until ?? 0;

  // The wheel zooms at the pointer: a native listener, since React's is passive.
  useEffect(() => {
    const canvas = lines.current;
    if (!canvas) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = canvas.getBoundingClientRect();
      const now = logicRecording(projectId, part)?.until ?? 0;
      const turn = event.deltaY || event.deltaX;
      if (event.shiftKey) onView((was) => moved(was, Math.sign(turn) * was.span * 0.1, now));
      else {
        const at = (event.clientX - box.left) / box.width;
        onView((was) => zoomed(was, turn > 0 ? 1.25 : 0.8, at, now));
      }
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  }, [projectId, part, onView]);

  const place = (x: number, row: number, second: boolean) => {
    const width = lines.current?.clientWidth ?? 0;
    const recording = logicRecording(projectId, part);
    if (!width || !recording) return;
    const { from, to } = windowOf(view, recording.until);
    const time = from + (x / width) * (to - from);
    if (time > recording.until) return;
    const trace = recording.traces[recording.pins.indexOf(pins[row] ?? "")];
    const edge = trace ? nearestEdge(trace, time, ((to - from) / width) * SNAP) : null;
    onView((was) => ({ span: was.span, right: to }));
    onCursors((was) => (second ? { ...was, b: edge ?? time } : { ...was, a: edge ?? time }));
  };

  return (
    <>
      <div className="flex shrink-0 border-b border-border">
        <div className="w-28 shrink-0" />
        <canvas ref={axis} className="block min-w-0 flex-1" style={{ height: AXIS }} aria-hidden />
        <div className="w-32 shrink-0" />
      </div>
      <div className="flex min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <ul className="w-28 shrink-0" aria-label="Pins on the timeline">
          {pins.map((pin, i) => (
            <li
              key={pin}
              className="flex items-center gap-1.5 border-b border-border px-2 font-mono text-2xs"
              style={{ height: ROW }}
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: `var(${COLORS[i % COLORS.length]})` }}
              />
              <span className="text-foreground">{pin}</span>
              <PinModeText projectId={projectId} part={part} pin={pin} />
            </li>
          ))}
        </ul>
        <div
          role="group"
          tabIndex={0}
          aria-label="Timeline. Arrow keys move, plus and minus zoom, N runs to the next change, End follows live, Escape removes the cursors."
          className="min-w-0 flex-1 cursor-crosshair touch-none bg-canvas select-none"
          style={{ height: pins.length * ROW }}
          data-testid="logic-timeline"
          onKeyDown={(event) => {
            const now = until();
            const act: Record<string, () => void> = {
              ArrowLeft: () => onView((was) => moved(was, -was.span * 0.1, now)),
              ArrowRight: () => onView((was) => moved(was, was.span * 0.1, now)),
              "+": () => onView((was) => zoomed(was, 0.5, 0.5, now)),
              "=": () => onView((was) => zoomed(was, 0.5, 0.5, now)),
              "-": () => onView((was) => zoomed(was, 2, 0.5, now)),
              n: onNext,
              End: () => onView((was) => ({ span: was.span, right: null })),
              Escape: () => onCursors(() => ({ a: null, b: null })),
            };
            const action = event.ctrlKey || event.altKey || event.metaKey ? null : act[event.key];
            if (!action) return;
            event.preventDefault();
            action();
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            const { to } = windowOf(view, until());
            drag.current = { x: event.clientX, right: to, moved: false };
          }}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const x = event.clientX - box.left;
            const held = drag.current;
            if (held && (held.moved || Math.abs(event.clientX - held.x) > 3)) {
              held.moved = true;
              const shift = ((held.x - event.clientX) / box.width) * view.span;
              const now = until();
              onView((was) => moved({ span: was.span, right: held.right }, shift, now));
            }
            setHover({ x, row: Math.floor((event.clientY - box.top) / ROW) });
          }}
          onPointerUp={(event) => {
            const held = drag.current;
            drag.current = null;
            if (!held || held.moved) return;
            const box = event.currentTarget.getBoundingClientRect();
            place(
              event.clientX - box.left,
              Math.floor((event.clientY - box.top) / ROW),
              event.shiftKey,
            );
          }}
          onPointerCancel={() => (drag.current = null)}
          onPointerLeave={() => setHover(null)}
        >
          <canvas
            ref={lines}
            className="block w-full"
            style={{ height: pins.length * ROW }}
            aria-hidden
          />
        </div>
        <ul className="w-32 shrink-0" aria-label="Frequency and duty on screen">
          {pins.map((pin, i) => (
            <li
              key={pin}
              data-testid={`logic-row-${pin}`}
              title={`${pin}: ${readouts[i]?.text ?? ""}`}
              className={cn(
                "flex items-center truncate border-b border-border px-2 font-mono text-2xs tabular-nums",
                readouts[i]?.measured ? "text-foreground" : "text-faint-foreground",
              )}
              style={{ height: ROW }}
            >
              {readouts[i]?.text ?? ""}
            </li>
          ))}
        </ul>
      </div>
      <p
        className="h-5 shrink-0 truncate border-t border-border px-2 font-mono text-2xs leading-5 text-muted-foreground tabular-nums"
        data-testid="logic-pulse"
      >
        {hoverText || "Point at a line to measure a pulse. Click sets cursor A, Shift+click B."}
      </p>
    </>
  );
}

function PinModeText({ projectId, part, pin }: { projectId: string; part: string; pin: string }) {
  const mode = useLogicSelect(() => {
    const recording = logicRecording(projectId, part);
    return recording?.modes[recording.pins.indexOf(pin)] ?? "input";
  });
  return <span className="text-2xs text-faint-foreground">{MODE_TEXT[mode]}</span>;
}

/** Every pin as it is now; a click puts it on the timeline or takes it off. */
function PinStates({
  projectId,
  part,
  all,
  pins,
  automatic,
  onChoose,
}: {
  projectId: string;
  part: string;
  all: readonly string[];
  pins: readonly string[];
  automatic: boolean;
  onChoose: (pins: readonly string[] | null) => void;
}) {
  // At most eight times a second: levels that change faster are shown by their frequency.
  const [, setTick] = useState(0);
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeLogic(() => {
      wait ??= setTimeout(() => {
        wait = null;
        setTick((n) => n + 1);
      }, 125);
    });
    return () => {
      unsubscribe();
      if (wait) clearTimeout(wait);
    };
  }, []);
  const recording = logicRecording(projectId, part);

  const group = (title: string, ids: readonly string[]) => (
    <section aria-label={title} className="p-2">
      <h3 className="pb-1.5 text-2xs text-muted-foreground">{title}</h3>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] gap-1">
        {ids.map((pin) => {
          const i = all.indexOf(pin);
          const trace = recording?.traces[i];
          const mode = recording?.modes[i] ?? "input";
          const found =
            recording && trace ? measure(trace, recording.until - 0.1, recording.until) : null;
          const level = trace?.level ?? false;
          const shown = pins.includes(pin);
          return (
            <li key={pin}>
              <button
                type="button"
                aria-pressed={shown}
                title={shown ? `Take ${pin} off the timeline` : `Show ${pin} on the timeline`}
                data-testid={`logic-pin-${pin}`}
                onClick={() => onChoose(shown ? pins.filter((p) => p !== pin) : [...pins, pin])}
                className={cn(
                  "flex h-7 w-full items-center gap-1.5 rounded-sm border px-1.5 font-mono text-2xs hover:bg-surface-2",
                  shown ? "border-brand" : "border-border",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0 rounded-full border",
                    level && recording ? "border-success bg-success" : "border-border",
                  )}
                />
                <span className="text-foreground">{pin}</span>
                <span className="text-2xs text-faint-foreground">{MODE_TEXT[mode]}</span>
                <span className="ml-auto truncate text-muted-foreground tabular-nums">
                  {!recording ? "–" : found ? measurementText(found) : level ? "HIGH" : "LOW"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="logic-pins">
      <div className="flex items-center gap-2 px-2 pt-2 text-2xs text-faint-foreground">
        <span>
          {automatic
            ? "The timeline shows the pins in use. Click a pin to choose for yourself."
            : "The timeline shows the pins you chose."}
        </span>
        {automatic ? null : (
          <Button
            size="sm"
            variant="outline"
            className="h-5 px-1.5 text-2xs"
            onClick={() => onChoose(null)}
          >
            Pins in use
          </Button>
        )}
      </div>
      {group(
        "Digital pins",
        all.filter((pin) => pin.startsWith("D")),
      )}
      {group(
        "Analog pins, read as digital",
        all.filter((pin) => pin.startsWith("A")),
      )}
    </div>
  );
}
