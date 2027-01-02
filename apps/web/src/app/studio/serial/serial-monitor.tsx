"use client";

/**
 * The Serial Monitor (ADR 033 §3): what a board's sketch sends with Serial.print, and a box to send
 * it text, as in the Arduino IDE. One log per board; baud rate, line ending, timestamps and
 * autoscroll per board. The text is shown as text (one text node), never as HTML.
 */
import { BOARD_PARTS, runsPython, type Part } from "@robosim/core";
import { Button, IconButton } from "@robosim/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@robosim/ui/components/select";
import { cn } from "@robosim/ui/lib/utils";
import { ArrowDownToLine, Clock3, Eraser, Send, Unplug } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useActiveProject } from "../studio-project";
import { useSimController } from "../studio-simulation";
import { INTERRUPT, SOFT_REBOOT, replKeys } from "./repl";
import { baudMatches, wireBaud } from "./serial-log";
import {
  BAUD_RATES,
  LINE_ENDINGS,
  clearSerial,
  monitorSettings,
  serialLog,
  serialPort,
  setMonitorSettings,
  subscribeSerial,
  useSerialSelect,
  type LineEnding,
  type MonitorSettings,
} from "./serial-store";

const isBoard = (part: Part) => Object.hasOwn(BOARD_PARTS, part.type);

/** The baud rate a sketch asked for: 9615 (what 9600 really is on a 16 MHz Uno) reads as 9600. */
export function nominalBaud(actual: number): number {
  return BAUD_RATES.find((rate) => baudMatches(rate, actual)) ?? actual;
}

/** "12.345 s" chip time as the timestamp column ("00:12.345"). */
export function chipStamp(time: number): string {
  const ms = Math.max(0, Math.round(time * 1000));
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

const ENDING_LABELS: Record<LineEnding, string> = {
  none: "No line ending",
  nl: "New line",
  cr: "Carriage return",
  both: "Both NL & CR",
};

/** Selected board per project (the first board by default). */
export const chosenBoard = new Map<string, string>();

export function SerialMonitorPanel() {
  const { state } = useActiveProject();
  const project = state?.project;
  const boards = useMemo(() => project?.parts.filter(isBoard) ?? [], [project?.parts]);
  const [, setPick] = useState(0);
  const board = boards.find((b) => b.id === chosenBoard.get(project?.id ?? "")) ?? boards[0];

  if (!project) return <Note text="Open or create a project to use the Serial Monitor." />;
  if (!board) {
    return (
      <Note text="No board in this circuit. Add an Arduino, an ESP32 or a Pico; what its program prints appears here." />
    );
  }
  return (
    <Monitor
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

function Monitor({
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
  // Only the port and the settings: the output below follows every new byte on its own.
  const settings = useSerialSelect(() => monitorSettings(projectId, board.id));
  const port = useSerialSelect(() => serialPort(projectId, board.id));
  const controller = useSimController();
  const name = board.name || board.id;
  const python = runsPython(board.type) && board.props.program !== "sketch";
  const [message, setMessage] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const history = useRef<string[]>([]);
  const back = useRef(-1);

  const set = (change: Parameters<typeof setMonitorSettings>[2]) =>
    setMonitorSettings(projectId, board.id, change);

  const baud = wireBaud(port);
  const mismatch = baud !== null && !baudMatches(settings.baud, baud);
  const status = !port
    ? "Not running: press Run to start the program."
    : port.usb
      ? port.baud === null
        ? "USB: the board is starting…"
        : python
          ? "USB · connected to MicroPython"
          : "USB · sending and receiving (any speed)"
      : port.baud === null
        ? "Serial is off: the sketch has not called Serial.begin()."
        : `Serial.begin(${nominalBaud(port.baud)}) · ${port.receiving ? "sending and receiving" : "sending"}`;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!python && !message && settings.ending === "none") return;
    const full = python
      ? replKeys(serialLog(projectId, board.id).partial, message)
      : message + LINE_ENDINGS[settings.ending];
    if (message) {
      history.current = [message, ...history.current.filter((m) => m !== message)].slice(0, 50);
    }
    back.current = -1;
    const bytes = new TextEncoder().encode(full).length;
    const taken = await controller.writeSerial(board.id, full);
    if (taken === bytes) {
      setMessage("");
      setHint(null);
    } else if (taken === 0) {
      setHint(
        !port
          ? "Nothing was sent: the circuit is not running. Press Run first."
          : `Nothing was sent: ${name}'s sketch does not read serial input (it needs Serial.begin()).`,
      );
    } else {
      setMessage("");
      setHint(
        `Only ${taken} of ${bytes} bytes were sent: the sketch reads more slowly than you type.`,
      );
    }
  };

  /** Ctrl+C and Ctrl+D, which are keys and no text. */
  const press = async (keys: string) => {
    const taken = await controller.writeSerial(board.id, keys);
    setHint(taken === 0 ? "Nothing was sent: the circuit is not running. Press Run first." : null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-1" data-testid="serial-monitor">
      <h2 className="sr-only">Serial Monitor</h2>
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
        <span
          className={cn(
            "min-w-0 truncate text-2xs",
            port?.baud ? "text-faint-foreground" : "text-warning",
            !port && "text-faint-foreground",
          )}
          data-testid="serial-status"
          title={status}
        >
          {!port || port.baud === null ? (
            <Unplug aria-hidden className="mr-1 inline size-3" />
          ) : null}
          {status}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <IconButton
            label={settings.timestamps ? "Hide timestamps" : "Show timestamps (the sketch's time)"}
            size="icon-sm"
            aria-pressed={settings.timestamps}
            className={cn(settings.timestamps && "bg-brand-soft text-brand")}
            onClick={() => set({ timestamps: !settings.timestamps })}
          >
            <Clock3 aria-hidden />
          </IconButton>
          <IconButton
            label={settings.autoscroll ? "Stop scrolling to new lines" : "Scroll to new lines"}
            size="icon-sm"
            aria-pressed={settings.autoscroll}
            className={cn(settings.autoscroll && "bg-brand-soft text-brand")}
            onClick={() => set({ autoscroll: !settings.autoscroll })}
          >
            <ArrowDownToLine aria-hidden />
          </IconButton>
          <IconButton
            label="Clear the output"
            size="icon-sm"
            onClick={() => clearSerial(projectId, board.id)}
            data-testid="serial-clear"
          >
            <Eraser aria-hidden />
          </IconButton>
          {python ? (
            <>
              <Button
                size="sm"
                variant="outline"
                title="Interrupt the program and get the >>> prompt (Ctrl+C in the box below)"
                onClick={() => void press(INTERRUPT)}
                data-testid="serial-interrupt"
              >
                Ctrl+C
              </Button>
              <Button
                size="sm"
                variant="outline"
                title="Restart MicroPython: main.py runs again from the beginning (Ctrl+D in the box below)"
                onClick={() => void press(SOFT_REBOOT)}
                data-testid="serial-reboot"
              >
                Ctrl+D
              </Button>
            </>
          ) : (
            <Select value={String(settings.baud)} onValueChange={(v) => set({ baud: Number(v) })}>
              <SelectTrigger
                size="sm"
                aria-label="Baud rate"
                className="w-28"
                data-testid="serial-baud"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BAUD_RATES.map((rate) => (
                  <SelectItem key={rate} value={String(rate)}>
                    {rate} baud
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>
      {mismatch && port?.baud ? (
        <p
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-border bg-surface-2 px-2.5 py-1 text-2xs text-warning"
          data-testid="serial-mismatch"
        >
          The sketch sends at {nominalBaud(port.baud)} baud and the monitor listens at{" "}
          {settings.baud}: the text comes out garbled, as on a real board.
          <Button
            size="sm"
            variant="outline"
            className="ml-auto h-5 px-1.5 text-2xs"
            onClick={() => set({ baud: nominalBaud(port.baud ?? settings.baud) })}
          >
            Use {nominalBaud(port.baud)}
          </Button>
        </p>
      ) : null}
      <MonitorOutput
        projectId={projectId}
        part={board.id}
        name={name}
        settings={settings}
        running={port !== null}
        python={python}
      />
      {hint ? (
        <p
          role="status"
          className="shrink-0 border-t border-border px-2.5 py-1 text-2xs text-warning"
          data-testid="serial-hint"
        >
          {hint}
        </p>
      ) : null}
      <form onSubmit={send} className="flex shrink-0 items-center gap-1 border-t border-border p-1">
        <input
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            const { selectionStart, selectionEnd } = event.currentTarget;
            if (python && event.ctrlKey && !event.shiftKey && !event.altKey) {
              // With text selected Ctrl+C still copies.
              const keys =
                event.key === "c" && selectionStart === selectionEnd
                  ? INTERRUPT
                  : event.key === "d"
                    ? SOFT_REBOOT
                    : null;
              if (keys) {
                event.preventDefault();
                void press(keys);
                return;
              }
            }
            // ↑ / ↓: the messages sent before, newest first.
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            const list = history.current;
            if (list.length === 0) return;
            event.preventDefault();
            back.current =
              event.key === "ArrowUp"
                ? Math.min(list.length - 1, back.current + 1)
                : Math.max(-1, back.current - 1);
            setMessage(back.current < 0 ? "" : (list[back.current] ?? ""));
          }}
          maxLength={1000}
          spellCheck={false}
          placeholder={
            python ? `Python for ${name} (Enter to run)` : `Message to ${name} (Enter to send)`
          }
          aria-label={`Message to ${name}`}
          data-testid="serial-input"
          className="h-6 min-w-0 flex-1 rounded-sm border border-input bg-surface-2 px-2 font-mono text-2xs text-foreground outline-none focus-visible:border-brand"
        />
        {python ? null : (
          <Select value={settings.ending} onValueChange={(v) => set({ ending: v as LineEnding })}>
            <SelectTrigger
              size="sm"
              aria-label="Line ending"
              className="w-36"
              data-testid="serial-ending"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ENDING_LABELS) as LineEnding[]).map((ending) => (
                <SelectItem key={ending} value={ending}>
                  {ENDING_LABELS[ending]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button size="sm" type="submit" data-testid="serial-send">
          <Send aria-hidden /> Send
        </Button>
      </form>
    </div>
  );
}

/** Height of one output line (the `leading-5` below). */
const LINE_PX = 20;

/**
 * The received text, apart from the controls: a virtual list, as the Arduino IDE 2 monitor has.
 * Lines do not wrap, so each is LINE_PX high: a spacer gives the scrollbar its length and only the
 * lines in view are on the page, written once per frame at most. A flood at 115 200 baud
 * (~700 lines a second) costs the same as a quiet sketch.
 */
function MonitorOutput({
  projectId,
  part,
  name,
  settings,
  running,
  python,
}: {
  projectId: string;
  part: string;
  name: string;
  settings: MonitorSettings;
  running: boolean;
  python: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const empty = useSerialSelect(() => {
    const log = serialLog(projectId, part);
    return log.lines.length === 0 && log.partial === "";
  });

  useEffect(() => {
    const scroll = scroller.current;
    const room = spacer.current;
    const shown = view.current;
    if (!scroll || !room || !shown) return;
    const log = serialLog(projectId, part);
    const stamp = (text: string, time: number) =>
      settings.timestamps ? `${chipStamp(time)} → ${text}` : text;
    let height = scroll.clientHeight;
    let frame = 0;
    let drawn = "";
    const render = () => {
      frame = 0;
      const total = log.lines.length + (log.partial ? 1 : 0);
      const fits = Math.ceil(height / LINE_PX) + 1;
      room.style.height = `${total * LINE_PX}px`;
      let first: number;
      if (settings.autoscroll) {
        first = Math.max(0, total - fits);
        scroll.scrollTop = total * LINE_PX; // the browser keeps it within range
      } else {
        first = Math.min(Math.floor(scroll.scrollTop / LINE_PX), Math.max(0, total - 1));
      }
      const parts: string[] = [];
      for (let i = first; i < Math.min(total, first + fits); i++) {
        const line = log.lines[i];
        parts.push(line ? stamp(line.text, line.time) : stamp(log.partial, log.partialTime));
      }
      const text = parts.join("\n");
      shown.style.transform = `translateY(${first * LINE_PX}px)`;
      if (text !== drawn) shown.textContent = drawn = text;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    render();
    const unsubscribe = subscribeSerial(schedule);
    const resize = new ResizeObserver(() => {
      height = scroll.clientHeight;
      schedule();
    });
    resize.observe(scroll);
    scroll.addEventListener("scroll", schedule, { passive: true });
    return () => {
      unsubscribe();
      resize.disconnect();
      scroll.removeEventListener("scroll", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [projectId, part, settings.timestamps, settings.autoscroll]);

  return (
    <div
      ref={scroller}
      role="log"
      aria-label={`Serial output of ${name}`}
      data-testid="serial-output"
      className="relative min-h-0 flex-1 overflow-auto px-2.5 py-1.5 font-mono text-2xs leading-5 whitespace-pre text-foreground"
    >
      <div ref={spacer} className="relative">
        <div ref={view} className="absolute inset-x-0 top-0 will-change-transform" />
      </div>
      {empty ? (
        <span className="absolute inset-x-2.5 top-1.5 text-faint-foreground">
          {running
            ? "Nothing received yet."
            : python
              ? "What the program prints, and Python's >>> prompt, appear here while the circuit runs."
              : "Output of Serial.print appears here while the circuit runs."}
        </span>
      ) : null}
    </div>
  );
}
