"use client";

/**
 * The Oscilloscope panel (ADR 016): the screen of an oscilloscope part and its controls.
 *
 * While Run plays, the traces come from the scope store (every solver step, rolling buffer); the
 * trigger picks where each sweep starts; points are thinned to the screen width and drawn with
 * uPlot (canvas). Without Run it shows each channel's DC value as a flat line. The settings are the
 * part's display properties: saved with the project, undoable, never restarting the simulation.
 */
import {
  PRE_TRIGGER_DIVISIONS,
  SCOPE_CHANNELS,
  SCOPE_DIVISIONS,
  SWEEP_DIVISIONS,
  TIME_PER_DIV,
  VOLTS_PER_DIV,
  formatSI,
  parseQuantity,
  partFor,
  projectEdits,
  newTriggerMemo,
  sweepStart,
  thinTraces,
  type DcResult,
  type Part,
  type ProjectStore,
  type ScopeChannel,
  type TriggerMode,
  type TriggerSlope,
} from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import { Input } from "@robosim/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@robosim/ui/components/select";
import { Activity } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { SCOPE_TYPE } from "../../sim/sim-host";
import { useLiveResults } from "./live-results";
import { useSelection } from "./schematic-selection";
import { scopeBuffer, subscribeScopes } from "./scope-store";
import { useActiveProject } from "./studio-project";
import { useStudioStatus } from "./studio-status";

/** Low-end mode: at most one scope redraw per this many ms. */
const LOW_END_REDRAW_MS = 120;

const CHANNEL_INDEX: Record<ScopeChannel, number> = { a: 1, b: 2, c: 3, d: 4 };
const CHANNEL_COLOR: Record<ScopeChannel, string> = {
  a: "--ch1",
  b: "--ch2",
  c: "--ch3",
  d: "--ch4",
};

export type ScopeSettings = {
  timePerDiv: number;
  voltsPerDiv: Record<ScopeChannel, number>;
  position: Record<ScopeChannel, number>;
  triggerSource: ScopeChannel;
  triggerSlope: TriggerSlope;
  triggerLevel: number;
  triggerMode: TriggerMode;
};

/** A scope part's settings, with the part file's defaults for anything not set. */
export function scopeSettings(part: Part): ScopeSettings {
  const properties = partFor(SCOPE_TYPE)?.component?.properties ?? [];
  const value = (key: string) =>
    part.props[key] ?? properties.find((p) => p.key === key)?.default ?? 0;
  const num = (key: string) => Number(value(key));
  const channels = <T,>(f: (n: number) => T) =>
    Object.fromEntries(SCOPE_CHANNELS.map((c) => [c, f(CHANNEL_INDEX[c])])) as Record<
      ScopeChannel,
      T
    >;
  return {
    timePerDiv: num("timePerDiv"),
    voltsPerDiv: channels((n) => num(`voltsPerDiv${n}`)),
    position: channels((n) => num(`position${n}`)),
    triggerSource: String(value("triggerSource")) as ScopeChannel,
    triggerSlope: String(value("triggerSlope")) as TriggerSlope,
    triggerLevel: num("triggerLevel"),
    triggerMode: String(value("triggerMode")) as TriggerMode,
  };
}

/** Channels with a wire (their pin's net has another pin), from the live results. */
function connectedChannels(result: DcResult | null, partId: string): Set<ScopeChannel> {
  if (!result?.ok) return new Set(SCOPE_CHANNELS);
  const on = new Set<ScopeChannel>();
  for (const net of result.nets) {
    if (net.pins.length < 2) continue;
    for (const pin of net.pins) {
      if (pin.part === partId && (SCOPE_CHANNELS as readonly string[]).includes(pin.pin)) {
        on.add(pin.pin as ScopeChannel);
      }
    }
  }
  return on;
}

const cssColor = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";

type ScreenState = { label: string; tone: "ok" | "wait" | "muted" };

/** The scope screen: a uPlot chart, 10 × 8 divisions, redrawn at most once per frame. */
const ScopeScreen = memo(function ScopeScreen({
  projectId,
  part,
  settings,
  connected,
  dcValues,
  playing,
}: {
  projectId: string;
  part: Part;
  settings: ScopeSettings;
  connected: ReadonlySet<ScopeChannel>;
  dcValues: Readonly<Record<ScopeChannel, number | null>>;
  playing: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const [theme, setTheme] = useState(0);
  const [status, setStatus] = useState<ScreenState>({ label: "", tone: "muted" });
  const { lowEnd } = useStudioStatus();
  /** Single mode: the sweep that triggered, held until re-armed (by changing the mode). */
  const held = useRef<number | null>(null);
  const shown = useRef<{ x: number[]; ys: number[][] } | null>(null);
  const sweep = SWEEP_DIVISIONS * settings.timePerDiv;

  // Recreate the chart when the theme changes (canvas colours are read once).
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
    const div = settings.timePerDiv;
    const options: uPlot.Options = {
      width: Math.max(100, element.clientWidth),
      height: Math.max(80, element.clientHeight),
      legend: { show: false },
      cursor: { show: false },
      select: { show: false, left: 0, top: 0, width: 0, height: 0 },
      scales: {
        x: { time: false, range: [0, SWEEP_DIVISIONS * div] },
        y: { range: [-SCOPE_DIVISIONS.y / 2, SCOPE_DIVISIONS.y / 2] },
      },
      axes: [
        {
          stroke: text,
          size: 22,
          font: "10px var(--font-mono), monospace",
          grid: { stroke: grid, width: 1 },
          ticks: { show: false },
          splits: () => Array.from({ length: SWEEP_DIVISIONS + 1 }, (_, i) => i * div),
          values: (_u, splits) =>
            splits.map((s, i) =>
              i % 2 === 0 ? "" : formatSI(s - PRE_TRIGGER_DIVISIONS * div, "s", 3),
            ),
        },
        {
          show: true,
          size: 0,
          grid: { stroke: grid, width: 1 },
          ticks: { show: false },
          splits: () =>
            Array.from({ length: SCOPE_DIVISIONS.y + 1 }, (_, i) => i - SCOPE_DIVISIONS.y / 2),
          values: () => [],
        },
      ],
      series: [
        {},
        ...SCOPE_CHANNELS.map((c) => ({
          stroke: cssColor(CHANNEL_COLOR[c]),
          width: 1.5,
          points: { show: false },
        })),
      ],
    };
    const chart = new uPlot(options, [[], [], [], [], []], element);
    plot.current = chart;
    const resize = new ResizeObserver(() => {
      chart.setSize({
        width: Math.max(100, element.clientWidth),
        height: Math.max(80, element.clientHeight),
      });
    });
    resize.observe(element);
    return () => {
      resize.disconnect();
      chart.destroy();
      plot.current = null;
    };
  }, [theme, settings.timePerDiv]);

  /** Where the trigger search got to (only new samples are searched each frame). */
  const memo = useRef(newTriggerMemo());

  // Single mode: re-armed whenever the mode or trigger changes; the search starts over.
  useEffect(() => {
    held.current = null;
    memo.current = newTriggerMemo();
  }, [
    settings.triggerMode,
    settings.triggerSource,
    settings.triggerLevel,
    settings.triggerSlope,
    settings.timePerDiv,
    settings.voltsPerDiv,
  ]);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      const chart = plot.current;
      if (!chart || !box.current || box.current.clientWidth === 0) return;
      const scale = (c: ScopeChannel, v: number) =>
        v / settings.voltsPerDiv[c] + settings.position[c];
      const visible = (c: ScopeChannel) => connected.has(c);
      const buffer = playing ? scopeBuffer(projectId, part.id) : null;
      if (!buffer || buffer.times.length === 0) {
        // DC: flat lines at each channel's value.
        const ys = SCOPE_CHANNELS.map((c) => {
          const v = dcValues[c];
          return visible(c) && v !== null ? [scale(c, v), scale(c, v)] : [NaN, NaN];
        });
        chart.setData([[0, sweep], ...ys]);
        setStatus(
          playing
            ? { label: "Waiting for the first samples…", tone: "wait" }
            : { label: "DC values · press Run to see signals change over time", tone: "muted" },
        );
        return;
      }
      const trigger = buffer.channels[settings.triggerSource];
      let start: number | null = null;
      let triggered = false;
      if (settings.triggerMode === "single" && held.current !== null) {
        start = held.current;
        triggered = true;
      } else {
        const found = sweepStart(
          buffer.times,
          trigger,
          {
            timePerDiv: settings.timePerDiv,
            level: settings.triggerLevel,
            slope: settings.triggerSlope,
            mode: settings.triggerMode,
            // 1 % of a division of the trigger channel, like a real scope's trigger hysteresis.
            hysteresis: 0.01 * settings.voltsPerDiv[settings.triggerSource],
          },
          memo.current,
        );
        if (found) {
          start = found.start;
          triggered = found.triggered;
          // Single holds a sweep once the whole of it has been recorded.
          const complete = buffer.times[buffer.times.length - 1]! >= found.start + sweep;
          if (settings.triggerMode === "single" && triggered && complete) held.current = start;
        }
      }
      const mode = { auto: "Auto", normal: "Normal", single: "Single" }[settings.triggerMode];
      if (start === null) {
        setStatus({ label: `${mode} · waiting for a trigger`, tone: "wait" });
        return; // Normal / Single: keep showing the last sweep
      }
      const columns = Math.max(50, Math.round(chart.width));
      const { x, ys } = thinTraces(
        buffer.times,
        SCOPE_CHANNELS.map((c) => buffer.channels[c]),
        start,
        start + sweep,
        columns,
      );
      shown.current = { x, ys };
      chart.setData([
        x,
        ...SCOPE_CHANNELS.map((c, i) =>
          visible(c) ? (ys[i] ?? []).map((v) => scale(c, v)) : x.map(() => NaN),
        ),
      ]);
      setStatus(
        held.current !== null && settings.triggerMode === "single"
          ? { label: "Single · stopped (change the trigger to arm again)", tone: "ok" }
          : triggered
            ? { label: `${mode} · triggered`, tone: "ok" }
            : { label: `${mode} · no trigger (free-running)`, tone: "wait" },
      );
    };
    // Low-end mode: about 8 redraws a second instead of one per frame (ADR 016, like the readouts).
    let lastDraw = 0;
    let wait: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (frame || wait) return;
      const due = lowEnd ? lastDraw + LOW_END_REDRAW_MS - performance.now() : 0;
      const go = () => {
        wait = null;
        frame = requestAnimationFrame(() => {
          lastDraw = performance.now();
          draw();
        });
      };
      if (due > 0) wait = setTimeout(go, due);
      else go();
    };
    schedule();
    const unsubscribe = subscribeScopes(schedule);
    // A hidden panel skips drawing: draw when it is shown (its size changes from 0) or resized.
    const shownAgain = new ResizeObserver(schedule);
    if (box.current) shownAgain.observe(box.current);
    return () => {
      shownAgain.disconnect();
      unsubscribe();
      if (frame) cancelAnimationFrame(frame);
      if (wait) clearTimeout(wait);
    };
  }, [projectId, part.id, settings, connected, dcValues, playing, sweep, theme, lowEnd]);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={box}
        data-testid="scope-screen"
        data-status={status.label}
        className="absolute inset-0 overflow-hidden bg-canvas"
      />
      <p
        data-testid="scope-status"
        className={
          "pointer-events-none absolute top-1 right-2 rounded bg-surface-2/80 px-1.5 font-mono text-2xs " +
          (status.tone === "ok"
            ? "text-success"
            : status.tone === "wait"
              ? "text-warning"
              : "text-muted-foreground")
        }
      >
        {status.label}
      </p>
    </div>
  );
});

/** A compact select for one setting. */
function Choice({
  label,
  value,
  options,
  onChange,
  width = "w-[7.25rem]",
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  width?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className={width}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The trigger level: typed like any voltage ("2.5", "500m", "1 V"), applied on Enter or blur. */
function LevelField({ value, onCommit }: { value: number; onCommit: (v: number) => boolean }) {
  const [draft, setDraft] = useState(formatSI(value, "V", 4));
  const commit = () => {
    const parsed = parseQuantity(draft, "voltage", { min: -1e4, max: 1e4 });
    if (!parsed.ok || !onCommit(parsed.value)) setDraft(formatSI(value, "V", 4));
  };
  return (
    <Input
      aria-label="Trigger level"
      className="h-7 w-20 font-mono text-2xs"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

const nearest = (list: readonly number[], v: number) =>
  list.reduce((best, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(best / v)) ? x : best));

/**
 * The control strip. Memoised: it changes only with the settings, not with every snapshot while
 * Run plays (its ~90 select options cost a lot to render, measured on Day 20).
 */
const ScopeControls = memo(function ScopeControls({
  store,
  scope,
  scopes,
  settings,
  connected,
  onChoose,
}: {
  store: ProjectStore;
  scope: Part;
  scopes: readonly Part[];
  settings: ScopeSettings;
  connected: ReadonlySet<ScopeChannel>;
  onChoose: (id: string) => void;
}) {
  const { post } = useStudioStatus();
  const set = (key: string, value: number | string) => apply(store, scope, key, value, post);
  const channelLetter = (c: ScopeChannel) => c.toUpperCase();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-2 py-1 text-2xs">
      {scopes.length > 1 ? (
        <Choice
          label="Oscilloscope"
          value={scope.id}
          options={scopes.map((s) => ({ value: s.id, label: s.name }))}
          onChange={onChoose}
        />
      ) : (
        <span className="font-mono font-medium text-foreground">{scope.name}</span>
      )}
      <label className="flex items-center gap-1 text-muted-foreground">
        Time
        <Choice
          label="Time per division"
          value={String(nearest(TIME_PER_DIV, settings.timePerDiv))}
          options={TIME_PER_DIV.map((t) => ({
            value: String(t),
            label: `${formatSI(t, "s")}/div`,
          }))}
          onChange={(v) => set("timePerDiv", Number(v))}
        />
      </label>
      {SCOPE_CHANNELS.map((c) => (
        <label
          key={c}
          className="flex items-center gap-1"
          style={{ color: `var(${CHANNEL_COLOR[c]})` }}
          data-channel={c}
          data-connected={connected.has(c) || undefined}
        >
          <span className="font-mono font-semibold">{channelLetter(c)}</span>
          <Choice
            label={`Channel ${channelLetter(c)} volts per division`}
            value={String(nearest(VOLTS_PER_DIV, settings.voltsPerDiv[c]))}
            options={VOLTS_PER_DIV.map((v) => ({
              value: String(v),
              label: `${formatSI(v, "V")}/div`,
            }))}
            onChange={(v) => set(`voltsPerDiv${CHANNEL_INDEX[c]}`, Number(v))}
          />
        </label>
      ))}
      <span className="flex items-center gap-1 text-muted-foreground">
        Trigger
        <Choice
          label="Trigger source"
          value={settings.triggerSource}
          options={SCOPE_CHANNELS.map((c) => ({ value: c, label: channelLetter(c) }))}
          onChange={(v) => set("triggerSource", v)}
          width="w-14"
        />
        <Choice
          label="Trigger slope"
          value={settings.triggerSlope}
          options={[
            { value: "rising", label: "↗ Rising" },
            { value: "falling", label: "↘ Falling" },
          ]}
          onChange={(v) => set("triggerSlope", v)}
        />
        <LevelField
          key={`${scope.id}:${settings.triggerLevel}`}
          value={settings.triggerLevel}
          onCommit={(v) => set("triggerLevel", v)}
        />
        <Choice
          label="Trigger mode"
          value={settings.triggerMode}
          options={[
            { value: "auto", label: "Auto" },
            { value: "normal", label: "Normal" },
            { value: "single", label: "Single" },
          ]}
          onChange={(v) => set("triggerMode", v)}
        />
        {settings.triggerMode === "single" ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7"
            onClick={() => {
              // Arming again: switch through Normal so the held sweep is released.
              set("triggerMode", "normal");
              set("triggerMode", "single");
            }}
          >
            Arm
          </Button>
        ) : null}
      </span>
    </div>
  );
});

export function ScopePanel() {
  const { store, state } = useActiveProject();
  const projectId = state?.project.id ?? null;
  const parts = useMemo(() => state?.project.parts ?? [], [state?.project.parts]);
  const selectedIds = useSelection(projectId);
  const scopes = useMemo(() => parts.filter((p) => p.type === SCOPE_TYPE), [parts]);
  const [chosen, setChosen] = useState<string | null>(null);
  const live = useLiveResults(projectId);
  const scope =
    scopes.find((s) => selectedIds.includes(s.id)) ??
    scopes.find((s) => s.id === chosen) ??
    scopes[0];
  const settings = useMemo(() => (scope ? scopeSettings(scope) : null), [scope]);
  // Keyed by content, so the screen is not set up again for every snapshot while Run plays.
  const connectedKey = scope ? [...connectedChannels(live.result, scope.id)].sort().join("") : "";
  const connected = useMemo(
    () => new Set(connectedKey.split("").filter(Boolean) as ScopeChannel[]),
    [connectedKey],
  );
  const playing = live.time !== null;
  // DC values matter only while not playing (then they change only with the drawing).
  const dcKey =
    !playing && live.result?.ok && scope
      ? JSON.stringify(
          live.result.parts.find((p) => p.id === scope.id)?.readouts.map((r) => r.value) ?? [],
        )
      : "";
  const dcValues = useMemo(() => {
    const values = (dcKey ? JSON.parse(dcKey) : []) as number[];
    return Object.fromEntries(SCOPE_CHANNELS.map((c, i) => [c, values[i] ?? null])) as Record<
      ScopeChannel,
      number | null
    >;
  }, [dcKey]);

  if (!store || !state || !projectId) return <Empty title="No project" />;
  if (!scope || !settings) return <Empty title="No oscilloscope yet" />;

  return (
    <div className="flex h-full flex-col" data-testid="scope-panel" data-scope={scope.name}>
      <ScopeControls
        store={store}
        scope={scope}
        scopes={scopes}
        settings={settings}
        connected={connected}
        onChoose={setChosen}
      />
      <ScopeScreen
        projectId={projectId}
        part={scope}
        settings={settings}
        connected={connected}
        dcValues={dcValues}
        playing={playing}
      />
    </div>
  );
}

function apply(
  store: ProjectStore,
  scope: Part,
  key: string,
  value: number | string,
  post: (level: "warning", text: string) => void,
): boolean {
  try {
    store.getState().apply(projectEdits.setPartsProp([scope.id], key, value));
    return true;
  } catch (error) {
    post("warning", error instanceof Error ? error.message : String(error));
    return false;
  }
}

function Empty({ title }: { title: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
      <Activity className="size-5 text-faint-foreground" aria-hidden />
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <p className="max-w-72 text-2xs text-faint-foreground">
        Add an Oscilloscope from Parts → Instruments, wire channel A to the point you want to see
        and COM to ground, then press Run.
      </p>
    </div>
  );
}
