/**
 * Transient analysis (ADR 014): the circuit switched on at t = 0 and followed in time.
 *
 * Each time point is a Newton solve (ADR 013) with the reactive parts replaced by their companion
 * models (trapezoidal; backward Euler on the first step). The step size adapts to a local-truncation-
 * error estimate: the corrected solution is compared with a polynomial predictor through the last
 * accepted points. Pure and synchronous: tests run it directly, the simulation worker runs it as a
 * model. Never NaN: anything that stops the run becomes a plain-word issue.
 */
import type { IntegrationMethod } from "./component";
import {
  FLOATING_TIE,
  placeDevices,
  readResults,
  type DcNet,
  type DcPart,
  type Placed,
  type PlacedCircuit,
} from "./dc";
import {
  listNames,
  referenceTies,
  solverIssues,
  type CircuitIssue,
  type DefinitionLookup,
} from "./issues";
import { MnaStampError, createSolution, type MnaContext } from "./mna";
import { NetlistError, buildNetlist, type CircuitInput, type Netlist } from "./netlist";
import { solveNewton } from "./newton";
import { formatQuantity } from "./quantities";
import type { SparseSymbolic } from "./sparse";

/** Relative error allowed per step (on every unknown). */
export const TRANSIENT_RELTOL = 1e-5;
/** Absolute error allowed per step: node voltages (V) and branch currents (A). */
export const TRANSIENT_VOLTAGE_ABSTOL = 1e-6;
export const TRANSIENT_CURRENT_ABSTOL = 1e-9;
/** Smallest step (s) before the run gives up. */
export const MIN_TIME_STEP = 1e-15;
/**
 * Most solver steps (accepted + rejected) one `advanceTo` may take. Ordinary circuits need a few
 * hundred per screen update; a circuit that would need more (values so far apart that every step
 * is rejected) stops with a plain-word message instead of freezing Run.
 */
export const MAX_STEPS_PER_ADVANCE = 50_000;

export interface TransientSample {
  /** Simulated time (s). */
  readonly time: number;
  readonly nets: readonly DcNet[];
  readonly parts: readonly DcPart[];
}

export interface TransientRun {
  /** Simulated time reached so far (s). */
  readonly time: number;
  /** Accepted and rejected steps so far (for tests and the status bar). */
  readonly stats: { readonly accepted: number; readonly rejected: number };
  /**
   * Advances to exactly `time` (adaptive steps inside, never longer than `time − now`). Returns the
   * issue that stopped the run, if any; the run then stays where it stopped.
   */
  advanceTo(time: number): { ok: true } | { ok: false; issue: CircuitIssue };
  /** Values at the present time. */
  sample(): TransientSample;
  /** Periods (s) of the periodic sources in the circuit (function generators, ADR 016). */
  readonly periods: readonly number[];
  /**
   * Records the readouts of these parts at every accepted step from now on (an oscilloscope's
   * channels, ADR 016), starting with the present time. Replaces the previous list.
   */
  trace(partIds: readonly string[]): void;
  /** What was recorded since the last call (oldest first), then forgets it. */
  takeTrace(): TraceChunk;
}

/** Readouts of the traced parts at each recorded time. Plain data (crosses the worker boundary). */
export interface TraceChunk {
  readonly times: number[];
  readonly parts: readonly { readonly id: string; readonly values: Record<string, number[]> }[];
}

/** At most this many points are kept between two `takeTrace` calls (the oldest are dropped). */
export const MAX_TRACE_POINTS = 100_000;

export type TransientStart =
  | { readonly ok: true; readonly run: TransientRun; readonly issues: readonly CircuitIssue[] }
  | { readonly ok: false; readonly issues: readonly CircuitIssue[] };

/**
 * Nodes not joined to ground through any part at all get no values (as in the DC result), unless a
 * meter's reference pin is in their island (ADR 015): then that island is tied to ground at one pin.
 */
function isolatedNodes(
  netlist: Netlist,
  references: readonly number[],
): { hidden: Set<number>; ties: number[] } {
  const parent = netlist.nets.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i] as number] as number;
    return i;
  };
  for (const component of netlist.components) {
    const [first, ...rest] = component.pins;
    if (!first) continue;
    for (const pin of rest) parent[find(pin.node)] = find(first.node);
  }
  const ties: number[] = [];
  for (const node of references) {
    if (find(node) === find(0)) continue;
    ties.push(node);
    parent[find(node)] = find(0);
  }
  const ground = find(0);
  return {
    hidden: new Set(netlist.nets.map((n) => n.node).filter((node) => find(node) !== ground)),
    ties,
  };
}

/** Starts a transient run of a netlist at t = 0 from the parts' initial conditions. */
export function createTransient(netlist: Netlist, lookup: DefinitionLookup): TransientStart {
  const placed = placeDevices(netlist, lookup);
  if (!placed.ok) return { ok: false, issues: placed.issues };
  const circuit: PlacedCircuit = placed.circuit;
  const { devices, branchOwner, nodeCount } = circuit;
  const branchCount = branchOwner.length;
  const size = nodeCount - 1 + branchCount;
  const nonlinear = devices.filter((d) => d.device.stampNonlinear);
  const names = [...new Set(nonlinear.map((d) => d.designator))].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
  const { hidden, ties } = isolatedNodes(netlist, referenceTies(netlist, lookup));
  const cache: { symbolic?: SparseSymbolic } = {};

  const state = new Float64Array(circuit.stateSize);
  for (const { device } of devices) device.initialState?.(state);

  /** One time point at `at` (= time + h) from `x` with `method`; null if Newton did not settle. */
  const solveStep = (x: Float64Array, h: number, method: IntegrationMethod, at: number) => {
    const outcome = solveNewton({
      nodeCount,
      branchCount,
      hasNonlinear: nonlinear.length > 0,
      initialGuess: x,
      cache,
      stampLinear(ctx: MnaContext) {
        for (const { device } of devices) {
          if (device.stampTransient) device.stampTransient(ctx, state, h, method, at);
          else device.stamp(ctx);
        }
        for (const node of ties) ctx.conductance(node, 0, FLOATING_TIE);
      },
      stampNonlinear(ctx, guess) {
        for (const { device } of nonlinear) device.stampNonlinear?.(ctx, guess);
      },
    });
    return outcome.ok ? outcome.x : null;
  };

  const accept = (x: Float64Array, h: number, method: IntegrationMethod) => {
    const solution = createSolution(x, nodeCount, branchCount);
    for (const { device } of devices) device.accept?.(solution, state, h, method);
  };

  // t = 0: a backward-Euler solve with a vanishing step makes the node voltages consistent with the
  // initial conditions (capacitor voltages, inductor currents) without moving time.
  const IC_STEP = 1e-12;
  let x: Float64Array;
  try {
    const initial = solveStep(new Float64Array(size), IC_STEP, "be", 0);
    if (!initial) {
      return {
        ok: false,
        issues: [
          solverIssues.noConvergence(
            nonlinear.map((d) => d.id),
            names,
          ),
          ...circuit.checked,
        ],
      };
    }
    x = initial;
    accept(x, IC_STEP, "be");
  } catch (error) {
    if (error instanceof MnaStampError) {
      return { ok: false, issues: [solverIssues.modelError(error.message)] };
    }
    throw error;
  }

  // Accepted history for the predictor (newest last): times and solutions.
  const times: number[] = [0];
  const history: Float64Array[] = [x];
  let time = 0;
  let next = Number.POSITIVE_INFINITY; // proposed next step (none yet)
  let firstStep = true;
  const stats = { accepted: 0, rejected: 0 };

  // Edges of the sources (ADR 016): never stepped over; after one the run restarts like at t = 0.
  const edged = devices.filter((d) => d.device.nextBreakpoint).map((d) => d.device);
  const nextEdge = (after: number) => {
    let edge = Number.POSITIVE_INFINITY;
    for (const device of edged) edge = Math.min(edge, device.nextBreakpoint?.(after) ?? edge);
    return edge;
  };
  const periods = devices
    .map((d) => d.device.period)
    .filter((t): t is number => typeof t === "number" && t > 0 && Number.isFinite(t));

  // Traced parts (an oscilloscope's channels): their readouts at every accepted step.
  let traced: { id: string; device: Placed["device"] }[] = [];
  let traceTimes: number[] = [];
  let traceValues = new Map<string, Record<string, number[]>>();
  const record = () => {
    if (traced.length === 0) return;
    const solution = createSolution(x, nodeCount, branchCount);
    traceTimes.push(time);
    for (const { id, device } of traced) {
      const values = traceValues.get(id) ?? {};
      for (const readout of device.report(solution, state)) {
        (values[readout.key] ??= []).push(readout.value + 0);
      }
      traceValues.set(id, values);
    }
    if (traceTimes.length > MAX_TRACE_POINTS) {
      const drop = traceTimes.length - MAX_TRACE_POINTS;
      traceTimes = traceTimes.slice(drop);
      for (const values of traceValues.values()) {
        for (const key of Object.keys(values)) values[key] = (values[key] as number[]).slice(drop);
      }
    }
  };

  const tolerance = (i: number, a: number, b: number) =>
    TRANSIENT_RELTOL * Math.max(Math.abs(a), Math.abs(b)) +
    (i < nodeCount - 1 ? TRANSIENT_VOLTAGE_ABSTOL : TRANSIENT_CURRENT_ABSTOL);

  /**
   * Error ratio of a step (≤ 1 is good) and the method order, from the difference between the
   * corrected solution and the polynomial through the last points (Milne's estimate).
   */
  const errorRatio = (candidate: Float64Array, at: number, method: IntegrationMethod) => {
    const order = method === "be" ? 1 : 2;
    const points = Math.min(history.length, order + 1);
    if (points < order + 1) return { ratio: 0, order };
    const ts = times.slice(-points);
    const xs = history.slice(-points);
    // Lagrange extrapolation weights at `at`.
    const weights = ts.map((ti, i) =>
      ts.reduce((w, tj, j) => (j === i ? w : (w * (at - tj)) / (ti - tj)), 1),
    );
    // LTE ≈ |corrected − predicted| × C/(1 + C): C = 1/2 for BE, 1/12 for the trapezoidal rule.
    const factor = method === "be" ? 1 / 3 : 1 / 13;
    let ratio = 0;
    for (let i = 0; i < size; i++) {
      let predicted = 0;
      for (let p = 0; p < points; p++)
        predicted += (weights[p] as number) * ((xs[p] as Float64Array)[i] as number);
      const value = candidate[i] as number;
      ratio = Math.max(
        ratio,
        (factor * Math.abs(value - predicted)) / tolerance(i, value, predicted),
      );
    }
    return { ratio, order };
  };

  const stuck = (at: number, tooMany = false): CircuitIssue => {
    const base = solverIssues.noConvergence(
      nonlinear.map((d) => d.id),
      names,
    );
    return {
      ...base,
      message: `The simulation could not continue at t = ${formatQuantity(at, "time")}${names.length ? ` (${listNames(names)})` : ""}${tooMany ? ": it needs too many tiny time steps" : ""}.`,
      ...(tooMany
        ? {
            hint: "Look for very large and very small values side by side, or a part with a pin left open.",
          }
        : {}),
    };
  };

  const run: TransientRun = {
    get time() {
      return time;
    },
    stats,
    advanceTo(target) {
      if (!Number.isFinite(target) || target < time) throw new RangeError("time must not go back");
      const span = target - time;
      // The first two steps cannot be checked yet (the predictor needs points): start very small.
      if (!Number.isFinite(next)) next = span * 1e-6;
      let work = 0;
      try {
        while (time < target) {
          if (++work > MAX_STEPS_PER_ADVANCE) return { ok: false, issue: stuck(time, true) };
          const remaining = target - time;
          let h = Math.min(next, remaining);
          // Do not leave a sliver for the next step: take it now.
          if (remaining - h < 1e-9 * remaining) h = remaining;
          // Land exactly on the next edge of a source, never across it.
          const edge = edged.length ? nextEdge(time) : Number.POSITIVE_INFINITY;
          const toEdge = edge - time;
          const onEdge = toEdge <= h * (1 + 1e-9);
          if (onEdge) h = toEdge;
          const minimum = Math.max(MIN_TIME_STEP, time * 1e-12);
          if (h < minimum) return { ok: false, issue: stuck(time) };
          const method: IntegrationMethod = firstStep ? "be" : "trap";
          const at = onEdge ? edge : h === remaining ? target : time + h;
          const candidate = solveStep(x, h, method, at);
          if (!candidate) {
            stats.rejected++;
            next = h / 8;
            continue;
          }
          const { ratio, order } = errorRatio(candidate, time + h, method);
          if (ratio > 1) {
            stats.rejected++;
            next = h * Math.max(0.25, 0.9 * ratio ** (-1 / (order + 1)));
            continue;
          }
          accept(candidate, h, method);
          x = candidate;
          time = at;
          times.push(time);
          history.push(candidate);
          if (history.length > 3) {
            times.shift();
            history.shift();
          }
          stats.accepted++;
          record();
          if (onEdge) {
            // A jump or a corner: start again as at t = 0 — backward Euler, a tiny first step, no
            // history across the edge (the predictor would see the jump as a huge error).
            times.splice(0, times.length - 1);
            history.splice(0, history.length - 1);
            firstStep = true;
            const following = nextEdge(time) - time;
            next = Number.isFinite(following) ? following * 1e-3 : Math.max(h, 1e-12);
            continue;
          }
          firstStep = false;
          const grow = ratio === 0 ? 2 : Math.min(2, 0.9 * ratio ** (-1 / (order + 1)));
          // A step cut short to land on `target` or an edge does not shrink the next one.
          next = Math.max(next, h) * grow;
        }
      } catch (error) {
        if (error instanceof MnaStampError) {
          return { ok: false, issue: solverIssues.modelError(error.message) };
        }
        throw error;
      }
      return { ok: true };
    },
    sample() {
      const solution = createSolution(x, nodeCount, branchCount);
      const { nets, parts } = readResults(netlist, devices as Placed[], solution, hidden, state);
      return { time, nets, parts };
    },
    periods,
    trace(partIds) {
      const wanted = new Set(partIds);
      traced = devices.filter((d) => wanted.has(d.id)).map((d) => ({ id: d.id, device: d.device }));
      traceTimes = [];
      traceValues = new Map();
      record();
    },
    takeTrace() {
      const chunk: TraceChunk = {
        times: traceTimes,
        parts: traced.map(({ id }) => ({ id, values: traceValues.get(id) ?? {} })),
      };
      traceTimes = [];
      traceValues = new Map();
      return chunk;
    },
  };
  return { ok: true, run, issues: circuit.checked };
}

/** A transient run straight from the drawing (`connectivityOf(project).input`). */
export function createCircuitTransient(
  input: CircuitInput,
  lookup: DefinitionLookup,
): TransientStart {
  let netlist: Netlist;
  try {
    netlist = buildNetlist(input);
  } catch (error) {
    if (error instanceof NetlistError) {
      return { ok: false, issues: [solverIssues.modelError(error.message)] };
    }
    throw error;
  }
  return createTransient(netlist, lookup);
}

/** Look-ahead horizons (s) in the 1-2-5 series of instruments: 1 µs, 2 µs, 5 µs, 10 µs … 100 s. */
const PROBE_HORIZONS = [-6, -5, -4, -3, -2, -1, 0, 1]
  .flatMap((e) => [1, 2, 5].map((m) => Number((m * 10 ** e).toPrecision(1))))
  .concat([100]);
/** The look-ahead stops after this many accepted steps (an oscillator never settles). */
const PROBE_STEP_BUDGET = 5_000;

/**
 * How much circuit time is worth watching (s). A look-ahead run samples the circuit in the 1-2-5
 * series (1 µs … 100 s, or until the step budget runs out for an oscillator), then returns the earliest
 * sample from which every net voltage and part current stays within 0.1 % (of the largest value of
 * its kind over the run) of where the circuit ends up. 0 when it is already there at t = 0 (no
 * capacitor or inductor doing anything) or the circuit cannot run.
 */
export function settlingSpan(start: () => TransientStart): number {
  const first = start();
  if (!first.ok) return 0;
  const run = first.run;
  // A periodic source never settles: about five periods of the slowest one (ADR 016).
  if (run.periods.length > 0) return PERIODS_ON_SCREEN * Math.max(...run.periods);
  /** Net voltages and part currents, kept apart: each is compared with the size of its kind. */
  const values = () => {
    const sample = run.sample();
    return {
      voltages: sample.nets.map((n) => n.voltage),
      currents: sample.parts.flatMap((p) =>
        p.readouts.filter((r) => r.key === "current").map((r) => r.value),
      ),
    };
  };
  const samples = [{ time: 0, ...values() }];
  for (const horizon of PROBE_HORIZONS) {
    if (!run.advanceTo(horizon).ok) break;
    samples.push({ time: horizon, ...values() });
    if (run.stats.accepted > PROBE_STEP_BUDGET) break;
  }
  const last = samples[samples.length - 1] as (typeof samples)[number];
  const size = (kind: "voltages" | "currents") =>
    Math.max(1e-15, ...samples.flatMap((s) => s[kind].map(Math.abs)));
  const voltageSize = size("voltages");
  const currentSize = size("currents");
  const settled = (s: (typeof samples)[number]) =>
    s.voltages.every((v, i) => Math.abs(v - (last.voltages[i] ?? 0)) <= 1e-3 * voltageSize) &&
    s.currents.every((c, i) => Math.abs(c - (last.currents[i] ?? 0)) <= 1e-3 * currentSize);
  // The earliest sample from which all later ones are settled.
  let span = last.time;
  for (let k = samples.length - 1; k >= 0; k--) {
    if (!settled(samples[k] as (typeof samples)[number])) break;
    span = (samples[k] as (typeof samples)[number]).time;
  }
  return span;
}

/** With a periodic source, Run shows about this many of its periods. */
export const PERIODS_ON_SCREEN = 5;

/** Seconds of screen time a run of `settlingSpan` is spread over. */
export const SCREEN_SECONDS = 5;

/**
 * Circuit seconds per real second for Run (ADR 014): the settling span over about 5 s on screen,
 * never faster than real time; real time (1) when nothing moves.
 */
export function timeScaleFor(span: number): number {
  if (!(span > 0)) return 1;
  return Math.min(1, Math.max(1e-9, span / SCREEN_SECONDS));
}
