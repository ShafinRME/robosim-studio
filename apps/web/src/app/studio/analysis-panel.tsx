"use client";

/**
 * The Analysis panel (ADR 024 §5): a DC sweep or an AC analysis (Bode plot) of the open circuit,
 * solved by our own engine in the analysis worker (the same answers as ngspice, checked in CI).
 *
 * DC sweep: one V or I source stepped from start to stop; every net's voltage is plotted against it.
 * AC: one source drives the circuit at 1 V (or 1 A) from a low to a high frequency; the chosen
 * output's gain (dB) and phase (°) are plotted on a log frequency axis, with its −3 dB points.
 * Once run, the plot follows the drawing: change a part and it is solved again.
 * The settings live with the panel for this session (they are not saved in the project).
 */
import {
  bandwidth,
  bode,
  formatSI,
  parseQuantity,
  partFor,
  type AcResult,
  type CircuitInput,
  type CircuitIssue,
  type DcSweepResult,
  type Part,
} from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import { cn } from "@robosim/ui/lib/utils";
import { Input } from "@robosim/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@robosim/ui/components/select";
import { AudioWaveform, Play } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { createAnalysisClient, type AnalysisClient } from "../../sim/analysis-client";
import { getCircuitDrawing, onCircuitDrawing, type CircuitDrawing } from "./dc-results";
import { useActiveProject } from "./studio-project";
import { useStudioStatus } from "./studio-status";

/** A sweep of 1 001 points or an AC analysis of 1 001 frequencies takes well under this. */
const ANALYSIS_TIMEOUT_MS = 15_000;
/** Solve again this long after the drawing last changed. */
const RERUN_DELAY_MS = 250;

/** Trace colours, in order (the scope's four channels, then the status colours). */
const TRACE_COLORS = [
  "--ch1",
  "--ch2",
  "--ch3",
  "--ch4",
  "--info",
  "--success",
  "--danger",
  "--warning",
];

type Mode = "dc" | "ac";

export type AnalysisSettings = {
  mode: Mode;
  /** Part id of the swept / driving source ("" = the first one). */
  source: string;
  dcStart: string;
  dcStop: string;
  dcPoints: string;
  acStart: string;
  acStop: string;
  acPerDecade: string;
  /** Net name shown in the Bode plot ("" = the best guess). */
  output: string;
};

const DEFAULTS: AnalysisSettings = {
  mode: "dc",
  source: "",
  dcStart: "0",
  dcStop: "",
  dcPoints: "101",
  acStart: "10 Hz",
  acStop: "100 kHz",
  acPerDecade: "20",
  output: "",
};

/** Per project, for this session. */
const remembered = new Map<string, AnalysisSettings>();

const cssColor = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";

function useDrawing(projectId: string | null): CircuitInput | null {
  const drawing = useSyncExternalStore<CircuitDrawing | null>(
    (listener) => onCircuitDrawing(listener),
    getCircuitDrawing,
    () => null,
  );
  return drawing && drawing.projectId === projectId ? drawing.input : null;
}

/** Recreate charts when the theme changes (canvas colours are read once). */
function useThemeVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const observer = new MutationObserver(() => setVersion((v) => v + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return version;
}

type Source = { id: string; name: string; quantity: "voltage" | "current"; value: number };

/** The parts that can drive an analysis: those with an `acInput` property (V and I sources). */
function sourcesOf(parts: readonly Part[]): Source[] {
  const found: Source[] = [];
  for (const part of parts) {
    const component = partFor(part.type)?.component;
    const key = component?.acInput;
    const property = component?.properties.find((p) => p.key === key);
    if (!key || property?.kind !== "number") continue;
    const raw = part.props[key];
    found.push({
      id: part.id,
      name: part.name,
      quantity: property.quantity === "current" ? "current" : "voltage",
      value: typeof raw === "number" ? raw : property.default,
    });
  }
  return found.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

/** What the fields ask for, checked; a plain-word message for the first field that is wrong. */
function readSettings(
  settings: AnalysisSettings,
  source: Source,
): Parsed<
  | { mode: "dc"; start: number; stop: number; points: number }
  | { mode: "ac"; start: number; stop: number; pointsPerDecade: number }
> {
  const unit = source.quantity;
  const integer = (text: string, label: string, min: number, max: number): Parsed<number> => {
    const value = Number(text.trim());
    return Number.isInteger(value) && value >= min && value <= max
      ? { ok: true, value }
      : { ok: false, message: `${label} must be a whole number from ${min} to ${max}.` };
  };
  const quantity = (
    text: string,
    q: "voltage" | "current" | "frequency",
    label: string,
  ): Parsed<number> => {
    const parsed = parseQuantity(text, q);
    return parsed.ok
      ? { ok: true, value: parsed.value }
      : { ok: false, message: `${label}: ${parsed.message}` };
  };
  if (settings.mode === "dc") {
    const start = quantity(settings.dcStart, unit, "Start");
    if (!start.ok) return start;
    const stop = quantity(
      settings.dcStop.trim() === "" ? String(source.value) : settings.dcStop,
      unit,
      "Stop",
    );
    if (!stop.ok) return stop;
    const points = integer(settings.dcPoints, "Points", 2, 1001);
    if (!points.ok) return points;
    return {
      ok: true,
      value: { mode: "dc", start: start.value, stop: stop.value, points: points.value },
    };
  }
  const start = quantity(settings.acStart, "frequency", "From");
  if (!start.ok) return start;
  const stop = quantity(settings.acStop, "frequency", "To");
  if (!stop.ok) return stop;
  const perDecade = integer(settings.acPerDecade, "Points per decade", 1, 100);
  if (!perDecade.ok) return perDecade;
  return {
    ok: true,
    value: { mode: "ac", start: start.value, stop: stop.value, pointsPerDecade: perDecade.value },
  };
}

type Outcome =
  | { mode: "dc"; source: Source; result: Extract<DcSweepResult, { ok: true }> }
  | { mode: "ac"; source: Source; result: Extract<AcResult, { ok: true }> };

/**
 * The Bode output when none is chosen: a net the user labelled OUT / VOUT, else the net whose gain
 * changes most over the range (the interesting one), never the input itself.
 */
export function guessOutput(result: Extract<AcResult, { ok: true }>): string {
  const label = result.nets.find((n) => /^v?out$/i.test(n.name));
  if (label) return label.name;
  let best = "";
  let spread = -1;
  for (const net of result.nets) {
    const { db } = bode(net.re, net.im);
    const s = Math.max(...db) - Math.min(...db);
    const flatAtOne = db.every((d) => Math.abs(d) < 1e-9);
    if (!flatAtOne && s > spread) {
      spread = s;
      best = net.name;
    }
  }
  return best || (result.nets[0]?.name ?? "");
}

// ─── Charts ──────────────────────────────────────────────────────────────────────────────────────

function axis(
  text: string,
  grid: string,
  label: string,
  format: (v: number) => string,
  {
    log = false,
    side = "x",
    bare = false,
  }: { log?: boolean; side?: "x" | "y"; bare?: boolean } = {},
) {
  // Compact axes: a short panel must still leave most of its height to the plot itself.
  // A "bare" x axis (the gain chart above the phase chart) keeps its grid but no labels.
  const x = side === "x";
  return {
    stroke: text,
    label: bare ? undefined : label,
    labelSize: bare ? 0 : 14,
    labelGap: 0,
    labelFont: "10px var(--font-sans), sans-serif",
    font: "10px var(--font-mono), monospace",
    size: bare ? 4 : x ? 20 : 46,
    gap: 3,
    // Closer y ticks than uPlot's default, so a low chart still shows several values.
    space: x ? 50 : 20,
    grid: { stroke: grid, width: 1 },
    ticks: { stroke: grid, width: 1, size: bare ? 0 : 3 },
    // A log axis has grid lines at 2…9 × each decade; only the decades are labelled.
    values: (_u: uPlot, splits: (number | null)[]) =>
      splits.map((v) =>
        bare || v === null || !Number.isFinite(v)
          ? ""
          : log && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) > 1e-9
            ? ""
            : format(v),
      ),
  };
}

/** One uPlot chart that fills its box; recreated when its options key changes. */
function Chart({
  makeOptions,
  data,
  optionsKey,
  testId,
  onCursor,
}: {
  makeOptions: (width: number, height: number) => uPlot.Options;
  data: uPlot.AlignedData;
  optionsKey: string;
  testId: string;
  /** The data index under the pointer (null when it leaves the plot). */
  onCursor: (index: number | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<uPlot | null>(null);
  const makeRef = useRef(makeOptions);
  const dataRef = useRef(data);
  const cursorRef = useRef(onCursor);
  useEffect(() => {
    makeRef.current = makeOptions;
    dataRef.current = data;
    cursorRef.current = onCursor;
  });
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const size = () => ({
      width: Math.max(160, element.clientWidth),
      height: Math.max(80, element.clientHeight),
    });
    const { width, height } = size();
    const options = makeRef.current(width, height);
    const created = new uPlot(
      {
        ...options,
        legend: { show: false },
        hooks: {
          setCursor: [
            (u: uPlot) =>
              cursorRef.current(
                u.cursor.left === undefined || u.cursor.left < 0 ? null : (u.cursor.idx ?? null),
              ),
          ],
        },
      },
      dataRef.current,
      element,
    );
    chart.current = created;
    const resize = new ResizeObserver(() => created.setSize(size()));
    resize.observe(element);
    return () => {
      resize.disconnect();
      created.destroy();
      chart.current = null;
    };
  }, [optionsKey]);
  useEffect(() => {
    chart.current?.setData(data);
  }, [data]);
  return (
    <div
      ref={box}
      className="analysis-chart relative min-h-28 flex-1 overflow-hidden"
      data-testid={testId}
    />
  );
}

/** The readout over a plot: the value of every trace at the pointer (or at the last point). */
function Readout({
  items,
}: {
  items: readonly { label: string; value: string; color?: string }[];
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-b border-border px-2 py-1 font-mono text-2xs"
      data-testid="analysis-readout"
    >
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          {item.color ? (
            <span
              className="inline-block h-0.5 w-3 rounded-full"
              style={{ background: `var(${item.color})` }}
              aria-hidden
            />
          ) : null}
          <span className="text-muted-foreground">{item.label}</span>
          <span className="text-foreground">{item.value}</span>
        </span>
      ))}
    </div>
  );
}

const SweepChart = memo(function SweepChart({ outcome }: { outcome: Outcome & { mode: "dc" } }) {
  const theme = useThemeVersion();
  const { result, source } = outcome;
  const unit = source.quantity === "current" ? "A" : "V";
  const names = result.nets.map((n) => n.name);
  const data = useMemo(
    () => [result.values as number[], ...result.nets.map((n) => n.voltages as number[])],
    [result],
  ) as uPlot.AlignedData;
  const [index, setIndex] = useState<number | null>(null);
  const at = index ?? result.values.length - 1;
  const color = (i: number) => TRACE_COLORS[i % TRACE_COLORS.length] ?? "--ch1";
  return (
    <>
      <Readout
        items={[
          { label: `${source.name} =`, value: formatSI(result.values[at] ?? 0, unit, 4) },
          ...result.nets.map((net, i) => ({
            label: net.name,
            value: formatSI(net.voltages[at] ?? 0, "V", 4),
            color: color(i),
          })),
        ]}
      />
      <Chart
        testId="sweep-chart"
        optionsKey={`${theme}:${source.name}:${unit}:${names.join(",")}`}
        data={data}
        onCursor={setIndex}
        makeOptions={(width, height) => {
          const grid = cssColor("--border");
          const text = cssColor("--muted-foreground");
          return {
            width,
            height,
            cursor: { drag: { x: true, y: false } },
            scales: { x: { time: false } },
            axes: [
              axis(text, grid, `${source.name} (${unit})`, (v) => formatSI(v, unit, 3)),
              axis(text, grid, "Voltage (V)", (v) => formatSI(v, "V", 3), { side: "y" }),
            ],
            series: [
              { label: source.name },
              ...names.map((name, i) => ({
                label: name,
                stroke: cssColor(color(i)),
                width: 1.5,
                points: { show: false },
              })),
            ],
          };
        }}
      />
    </>
  );
});

const BodeChart = memo(function BodeChart({
  outcome,
  output,
}: {
  outcome: Outcome & { mode: "ac" };
  output: string;
}) {
  const theme = useThemeVersion();
  const { result } = outcome;
  const net = result.nets.find((n) => n.name === output);
  const { db, phase } = useMemo(() => (net ? bode(net.re, net.im) : { db: [], phase: [] }), [net]);
  const gainData = useMemo(
    () => [result.frequencies as number[], db] as uPlot.AlignedData,
    [result, db],
  );
  const phaseData = useMemo(
    () => [result.frequencies as number[], phase] as uPlot.AlignedData,
    [result, phase],
  );
  const [index, setIndex] = useState<number | null>(null);
  const at = index ?? 0;
  const sync = "robosim-bode";
  // Stacked (the usual Bode layout, one shared frequency axis) when there is height for both;
  // side by side in a wide, low panel, so neither chart is squashed or scrolled away.
  const frame = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const check = () =>
      setWide(element.clientHeight < 300 && element.clientWidth >= 2 * element.clientHeight + 300);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const make =
    (label: string, color: string, digits: number, bare: boolean) =>
    (width: number, height: number): uPlot.Options => {
      const grid = cssColor("--border");
      const text = cssColor("--muted-foreground");
      return {
        width,
        height,
        cursor: { sync: { key: sync }, drag: { x: true, y: false } },
        scales: { x: { time: false, distr: 3 } },
        axes: [
          axis(text, grid, "Frequency (Hz)", (v) => formatSI(v, "Hz", 3), { log: true, bare }),
          axis(text, grid, label, (v) => signed(v, digits), { side: "y" }),
        ],
        series: [
          { label: "f" },
          { label, stroke: cssColor(color), width: 1.75, points: { show: false } },
        ],
      };
    };
  return (
    <>
      <Readout
        items={[
          { label: "f =", value: formatSI(result.frequencies[at] ?? 0, "Hz", 4) },
          { label: `${output} gain`, value: `${signed(db[at] ?? 0, 2)} dB`, color: "--ch2" },
          { label: "phase", value: `${signed(phase[at] ?? 0, 1)}°`, color: "--ch1" },
        ]}
      />
      <div
        ref={frame}
        className={cn("flex min-h-0 flex-1 overflow-y-auto", wide ? "flex-row" : "flex-col")}
      >
        <Chart
          testId="bode-gain"
          optionsKey={`${theme}:${output}:gain:${wide}`}
          data={gainData}
          onCursor={setIndex}
          makeOptions={make("Gain (dB)", "--ch2", 0, !wide)}
        />
        <Chart
          testId="bode-phase"
          optionsKey={`${theme}:${output}:phase:${wide}`}
          data={phaseData}
          onCursor={setIndex}
          makeOptions={make("Phase (°)", "--ch1", 0, false)}
        />
      </div>
    </>
  );
});

// ─── Panel ───────────────────────────────────────────────────────────────────────────────────────

function Field({
  label,
  value,
  onChange,
  onEnter,
  width = "w-24",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
  width?: string;
  placeholder?: string;
}) {
  return (
    <label className="flex items-center gap-1 text-muted-foreground">
      {label}
      <Input
        aria-label={label}
        // A name lets the browser tell the fields apart (Day 31, Brave's Issues panel).
        name={`analysis-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
        className={`h-7 ${width} font-mono text-2xs`}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onEnter();
        }}
      />
    </label>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
  width = "w-28",
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
  width?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={`h-7 ${width} font-mono text-2xs`}>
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

/** A number with a true minus sign and never "−0.00" (rounding noise around 0 dB). */
export function signed(value: number, digits: number): string {
  const text = Math.abs(value).toFixed(digits);
  return value < 0 && Number(text) !== 0 ? `−${text}` : text;
}

/** A plain-word line under the controls: what was run, or what is wrong. */
function summaryOf(outcome: Outcome, output: string): string {
  if (outcome.mode === "dc") {
    const { values } = outcome.result;
    const unit = outcome.source.quantity === "current" ? "A" : "V";
    return `DC sweep of ${outcome.source.name}: ${formatSI(values[0] ?? 0, unit, 4)} → ${formatSI(values.at(-1) ?? 0, unit, 4)}, ${values.length} points.`;
  }
  const { frequencies, nets } = outcome.result;
  const net = nets.find((n) => n.name === output);
  const parts = [
    `AC from ${outcome.source.name}: ${formatSI(frequencies[0] ?? 0, "Hz", 3)} → ${formatSI(frequencies.at(-1) ?? 0, "Hz", 3)}, ${frequencies.length} points.`,
  ];
  if (net) {
    const bw = bandwidth(frequencies, bode(net.re, net.im).db);
    if (bw) {
      parts.push(
        `${output}: peak ${signed(bw.peakDb, 2)} dB at ${formatSI(bw.peakFrequency, "Hz", 3)};`,
      );
      const corners = [bw.lower, bw.upper]
        .filter((f): f is number => f !== undefined)
        .map((f) => formatSI(f, "Hz", 3));
      parts.push(
        corners.length ? `−3 dB at ${corners.join(" and ")}.` : "no −3 dB point in range.",
      );
    }
  }
  return parts.join(" ");
}

export function AnalysisPanel() {
  const { state } = useActiveProject();
  const { post } = useStudioStatus();
  const projectId = state?.project.id ?? null;
  const parts = state?.project.parts;
  const sources = useMemo(() => sourcesOf(parts ?? []), [parts]);
  const input = useDrawing(projectId);

  const [settings, setSettingsState] = useState<AnalysisSettings>(
    () => (projectId && remembered.get(projectId)) || DEFAULTS,
  );
  const setSettings = (change: Partial<AnalysisSettings>) => {
    setSettingsState((before) => {
      const next = { ...before, ...change };
      if (projectId) remembered.set(projectId, next);
      return next;
    });
  };

  const source = sources.find((s) => s.id === settings.source) ?? sources[0];
  const [outcome, setOutcome] = useState<(Outcome & { projectId: string | null }) | null>(null);
  const [problem, setProblem] = useState<CircuitIssue | { message: string; hint?: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  /** Run once: a change to the drawing solves it again. */
  const [armed, setArmed] = useState(false);
  const [shownFor, setShownFor] = useState(projectId);
  if (shownFor !== projectId) {
    // Another project: its own settings, no old result, and nothing runs until Run is pressed.
    setShownFor(projectId);
    setSettingsState((projectId && remembered.get(projectId)) || DEFAULTS);
    setOutcome(null);
    setProblem(null);
    setArmed(false);
    setBusy(false);
  }

  const client = useRef<AnalysisClient | null>(null);
  useEffect(() => {
    const created = createAnalysisClient({ timeoutMs: ANALYSIS_TIMEOUT_MS });
    client.current = created;
    return () => {
      created.dispose();
      if (client.current === created) client.current = null;
    };
  }, []);

  const run = async (quiet = false) => {
    if (!source || !input || !client.current) return;
    const read = readSettings(settings, source);
    if (!read.ok) {
      setProblem({ message: read.message });
      if (!quiet) post("warning", read.message);
      return;
    }
    setBusy(true);
    const request = read.value;
    const answer =
      request.mode === "dc"
        ? await client.current.solveSweep(input, {
            source: source.id,
            start: request.start,
            stop: request.stop,
            points: request.points,
          })
        : await client.current.solveAc(input, {
            input: source.id,
            start: request.start,
            stop: request.stop,
            pointsPerDecade: request.pointsPerDecade,
          });
    if (!answer) return; // a newer run is on its way
    setBusy(false);
    setArmed(true);
    if (!answer.ok) {
      const first = answer.issues.find((i) => i.severity === "error") ?? answer.issues[0];
      setProblem(first ?? { message: "The analysis could not be run." });
      if (!quiet && first) post("error", first.message);
      return;
    }
    setProblem(null);
    const next =
      request.mode === "dc"
        ? { mode: "dc" as const, source, result: answer as Extract<DcSweepResult, { ok: true }> }
        : { mode: "ac" as const, source, result: answer as Extract<AcResult, { ok: true }> };
    setOutcome({ ...next, projectId });
    if (!quiet) {
      const output = next.mode === "ac" ? settings.output || guessOutput(next.result) : "";
      post("success", summaryOf(next, output));
    }
  };
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  // Once run, follow the drawing: solve again a moment after it changes.
  useEffect(() => {
    if (!armed || !input) return;
    const timer = setTimeout(() => void runRef.current(true), RERUN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [armed, input]);

  if (!state || !projectId) return <Empty title="No project" text="Open or create a project." />;
  if (!source) {
    return (
      <Empty
        title="No source to analyse"
        text="Add a DC voltage source or a DC current source: the sweep steps it, the AC analysis drives the circuit from it."
      />
    );
  }

  const shown =
    outcome && outcome.projectId === projectId && outcome.mode === settings.mode ? outcome : null;
  const output =
    shown?.mode === "ac"
      ? shown.result.nets.some((n) => n.name === settings.output)
        ? settings.output
        : guessOutput(shown.result)
      : "";
  const unit = source.quantity === "current" ? "A" : "V";
  const go = () => void run();

  return (
    <div className="flex h-full flex-col" data-testid="analysis-panel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-2 py-1 text-2xs">
        <div
          role="radiogroup"
          aria-label="Analysis"
          className="flex overflow-hidden rounded-sm border border-border"
        >
          {(
            [
              ["dc", "DC sweep"],
              ["ac", "AC · Bode"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={settings.mode === mode}
              className="h-7 px-2 font-medium text-muted-foreground aria-checked:bg-accent aria-checked:text-foreground"
              onClick={() => setSettings({ mode })}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1 text-muted-foreground">
          {settings.mode === "dc" ? "Sweep" : "Input"}
          <Choice
            label={settings.mode === "dc" ? "Source to sweep" : "Input source"}
            value={source.id}
            options={sources.map((s) => ({ value: s.id, label: s.name }))}
            onChange={(id) => setSettings({ source: id })}
            width="w-20"
          />
        </label>
        {settings.mode === "dc" ? (
          <>
            <Field
              label="Start"
              value={settings.dcStart}
              onChange={(v) => setSettings({ dcStart: v })}
              onEnter={go}
            />
            <Field
              label="Stop"
              value={settings.dcStop}
              placeholder={formatSI(source.value, unit, 4)}
              onChange={(v) => setSettings({ dcStop: v })}
              onEnter={go}
            />
            <Field
              label="Points"
              value={settings.dcPoints}
              width="w-16"
              onChange={(v) => setSettings({ dcPoints: v })}
              onEnter={go}
            />
          </>
        ) : (
          <>
            <Field
              label="From"
              value={settings.acStart}
              onChange={(v) => setSettings({ acStart: v })}
              onEnter={go}
            />
            <Field
              label="To"
              value={settings.acStop}
              onChange={(v) => setSettings({ acStop: v })}
              onEnter={go}
            />
            <Field
              label="Points / decade"
              value={settings.acPerDecade}
              width="w-14"
              onChange={(v) => setSettings({ acPerDecade: v })}
              onEnter={go}
            />
            {shown?.mode === "ac" ? (
              <label className="flex items-center gap-1 text-muted-foreground">
                Output
                <Choice
                  label="Output net"
                  value={output}
                  options={shown.result.nets.map((n) => ({ value: n.name, label: n.name }))}
                  onChange={(name) => setSettings({ output: name })}
                  width="w-32"
                />
              </label>
            ) : null}
          </>
        )}
        <Button size="sm" className="h-7 gap-1" onClick={go} disabled={!input || busy}>
          <Play className="size-3.5" aria-hidden />
          {busy ? "Running…" : "Run"}
        </Button>
      </div>
      <p
        className="border-b border-border px-2 py-1 text-2xs text-muted-foreground"
        data-testid="analysis-summary"
        role="status"
      >
        {problem ? (
          <span className="text-danger">
            {problem.message}
            {problem.hint ? ` ${problem.hint}` : ""}
          </span>
        ) : shown ? (
          summaryOf(shown, output)
        ) : settings.mode === "dc" ? (
          `Steps ${source.name} from Start to Stop and plots every net's voltage. Press Run.`
        ) : (
          `Drives the circuit from ${source.name} at 1 ${unit} and plots gain and phase against frequency. Press Run.`
        )}
      </p>
      {shown?.mode === "dc" ? <SweepChart outcome={shown} /> : null}
      {shown?.mode === "ac" ? <BodeChart outcome={shown} output={output} /> : null}
      {!shown ? <div className="flex-1" /> : null}
    </div>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
      <AudioWaveform className="size-5 text-faint-foreground" aria-hidden />
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <p className="max-w-80 text-2xs text-faint-foreground">{text}</p>
    </div>
  );
}
