/**
 * Transient analysis (ADR 014): the circuit switched on at t = 0 and followed in time.
 *
 * Each time point is a Newton solve (ADR 013) with the reactive parts replaced by their companion
 * models (trapezoidal; backward Euler on the first step). The step size adapts to a local-truncation-
 * error estimate: the corrected solution is compared with a polynomial predictor through the last
 * accepted points. Pure and synchronous: tests run it directly, the simulation worker runs it as a
 * model. Never NaN: anything that stops the run becomes a plain-word issue.
 */
import {
  createDevice,
  liveKeys,
  openPins,
  type IntegrationMethod,
  type PropValue,
} from "./component";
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
import { MnaStampError, createSolution, createStampContext, type MnaContext } from "./mna";
import { NetlistError, buildNetlist, type CircuitInput, type Netlist } from "./netlist";
import { solveNewton } from "./newton";
import { formatQuantity } from "./quantities";
import type { SparseLuFactors, SparseMna, SparseSymbolic } from "./sparse";

/** Heard oscillations (ADR 034 §5): the mean they cross, the swing's average, silence after. */
const HEARD_MEAN_TAU = 0.02;
const HEARD_SWING_TAU = 0.03;
/** Two changes of a value within this time (s) are too fast to follow: below about 17 Hz an eye sees flicker. */
const SWITCHING_SPAN = 0.06;
/** Periods without a crossing after which a tone has stopped. */
const HEARD_SILENT_PERIODS = 4;
/** Two periods this close (relative) make a pitch. */
const HEARD_AGREEMENT = 0.1;
/** Slower than this is a click, not a tone (the low end of hearing). */
const MIN_HEARD_FREQUENCY = 20;

/** Relative error allowed per step (on every unknown). */
export const TRANSIENT_RELTOL = 1e-5;
/** Absolute error allowed per step: node voltages (V) and branch currents (A). */
export const TRANSIENT_VOLTAGE_ABSTOL = 1e-6;
export const TRANSIENT_CURRENT_ABSTOL = 1e-9;
/**
 * How closely a run follows the circuit (ADR 036 §1).
 * - `reference`: every checked value to 1e-5 of itself — the default, what the ngspice references
 *   are compared with.
 * - `interactive`: for a circuit with a running board, solved again at thousands of pin edges a
 *   second. An error is measured against the size the part's own values have had lately, not
 *   against the value itself: when a motor's 160 mA has died away, the ±50 µA its winding still
 *   rings with is no reason for hundreds of steps. Ringing of the trapezoidal rule, which larger
 *   steps would leave on a coil that is cut off, is damped by backward-Euler steps.
 */
export type TransientAccuracy = "reference" | "interactive";
/** Relative error per step of an `interactive` run, against the part's recent peak. */
export const INTERACTIVE_RELTOL = 3e-4;
/** How long (s) an `interactive` run remembers a peak: many PWM periods. */
const PEAK_TAU = 0.05;
/** Backward-Euler steps that damp the trapezoidal rule's ringing. */
const DAMPING_STEPS = 2;
/** Smaller swings (V) from step to step are left alone. */
const RINGING_VOLTAGE = 1e-3;

/** Smallest step (s) before the run gives up. */
export const MIN_TIME_STEP = 1e-15;
/**
 * After this many error-check rejections in a row (the step down by about 4⁸ ≈ 65 000), the run
 * restarts its integration at the present point: the history straddles a corner (ADR 019 §7).
 */
const CORNER_REJECTIONS = 8;
/**
 * Most solver steps (accepted + rejected) one `advanceTo` may take. Ordinary circuits need a few
 * hundred per screen update; a circuit that would need more (values so far apart that every step
 * is rejected) stops with a plain-word message instead of freezing Run.
 */
export const MAX_STEPS_PER_ADVANCE = 50_000;
/** A periodic source's jump is over this share of its period after its edge (ADR 036 §2). */
const EDGE_WIDTH = 4e-12;
/** Devices kept per part, and solutions kept per run, for a board's pins that go to and fro (ADR 046 §4). */
const KEPT_DEVICES = 16;
const KEPT_SOLUTIONS = 32;
/** Two solutions this close (V, A; relative and absolute) are the same state of the circuit. */
const SAME_RELATIVE = 1e-9;
const SAME_ABSOLUTE = 1e-12;
/** Backward-Euler steps after t = 0, an edge or a live change, before the trapezoidal rule. */
const STARTUP_STEPS = 3;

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
  /**
   * Voltage (V, against ground) at each pin of a part, in its definition's pin order, at the
   * present time — cheap, for reading a part's pins often (a board's inputs, ADR 029). Undefined
   * for a part not in the run.
   */
  pinVoltages(part: string): readonly number[] | undefined;
  /** The next edge of a source after the present time (s); Infinity when there is none. */
  nextEdge(): number;
  /**
   * True while nothing in the circuit changes by itself before `nextEdge`: no stored energy, no
   * smooth signal (the edge fast path, ADR 030). Its values then hold until there or `setProps`.
   */
  readonly steady: boolean;
  /**
   * How far ahead (s) the values are expected to go on smoothly: the step the last one's error
   * would allow. 0 right after an edge or a live change.
   */
  readonly smoothFor: number;
  /** Periods (s) of the periodic sources in the circuit (function generators, ADR 016). */
  readonly periods: readonly number[];
  /** Settling times (s) of parts that settle slowly by themselves (motors, ADR 019 §8). */
  readonly settlingTimes: readonly number[];
  /**
   * Records the readouts of these parts at every accepted step from now on (an oscilloscope's
   * channels, ADR 016), starting with the present time. Replaces the previous list.
   */
  trace(partIds: readonly string[]): void;
  /** What was recorded since the last call (oldest first), then forgets it. */
  takeTrace(): TraceChunk;
  /**
   * New values for live properties (ADR 017: a switch flipped, a pot turned) at the present time,
   * without starting again. The run re-solves at once (so a paused run shows the change) and then
   * continues like after a source edge. Refused, with nothing changed, if any change is not a live
   * property of a part in the run or has an invalid value.
   */
  /**
   * How fast people watch the run (ADR 034 §4): circuit seconds per real second. The averages a
   * person or a meter sees (`DcPart.averages`) run over real time, so in slow motion (a circuit
   * that settles in 1 ms shown over seconds) a meter follows the circuit. Default 1 (real time).
   */
  watchAt(scale: number): void;
  setProps(changes: readonly LiveChange[]): { ok: true } | { ok: false; reason: string };
}

/** One live value for one part (ADR 017). Plain data (crosses the worker boundary). */
export interface LiveChange {
  readonly part: string;
  readonly key: string;
  readonly value: PropValue;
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
  const hidden = new Set(netlist.nets.map((n) => n.node).filter((node) => find(node) !== ground));
  // An island with no connection to ground at all (not even through a capacitor) has no reference
  // voltage: tie one node of each to 0 V. One tie per island, so no current flows through it and a
  // charged capacitor on its own keeps its charge. Its values stay hidden, as in DC.
  const islands = new Set<number>();
  for (const node of [...hidden].sort((a, b) => a - b)) {
    const root = find(node);
    if (islands.has(root)) continue;
    islands.add(root);
    ties.push(node);
  }
  return { hidden, ties };
}

/** Starts a transient run of a netlist at t = 0 from the parts' initial conditions. */
export function createTransient(
  netlist: Netlist,
  lookup: DefinitionLookup,
  accuracy: TransientAccuracy = "reference",
): TransientStart {
  const interactive = accuracy === "interactive";
  // Unwired pins are told to their parts, when the part's reference pin is the circuit's 0 V
  // (ground, or tied to it as the only reference): a board then stamps them apart (ADR 034 §3).
  const tied = new Set(isolatedNodes(netlist, referenceTies(netlist, lookup)).ties);
  const open = new Map(
    [...openPins(netlist.components)].filter(([id]) => {
      const component = netlist.components.find((c) => c.id === id);
      const reference = component && lookup(component.type)?.referencePin;
      if (!component || reference === undefined) return false;
      const node = component.pins[reference]?.node ?? -1;
      return node === 0 || tied.has(node);
    }),
  );
  const placed = placeDevices(netlist, lookup, open);
  if (!placed.ok) return { ok: false, issues: placed.issues };
  const circuit: PlacedCircuit = placed.circuit;
  const { branchOwner, nodeCount } = circuit;
  // Mutable copy: a live change swaps a part's device in place (ADR 017).
  const devices: Placed[] = [...circuit.devices];
  const branchCount = branchOwner.length;
  const size = nodeCount - 1 + branchCount;
  let nonlinear = devices.filter((d) => d.device.stampNonlinear);
  const names = [...new Set(nonlinear.map((d) => d.designator))].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
  const { hidden, ties } = isolatedNodes(netlist, referenceTies(netlist, lookup));
  const cache: { symbolic?: SparseSymbolic; mna?: SparseMna; lu?: SparseLuFactors } = {};

  const state = new Float64Array(circuit.stateSize);
  for (const { device } of devices) device.initialState?.(state);

  /**
   * Edge fast path (ADR 030): when no part stores energy or depends on time (resistors, diodes,
   * LEDs, switches, a board's pins — no capacitor, coil, motor or signal source), the solution at
   * any time is the one the present inputs give. It only changes at a live change, which solves
   * it at once; advancing time then needs no solve at all. A board's pin edge costs one Newton
   * solve instead of a run of ever longer time steps. A square or PWM source keeps to this too
   * (ADR 036 §3): between its edges it is constant, and each edge is one more solve.
   */
  const isMemoryless = () =>
    circuit.stateSize === 0 &&
    devices.every(
      ({ device }) =>
        !device.accept && (device.holds || (!device.stampTransient && !device.nextBreakpoint)),
    );
  let memoryless = isMemoryless();
  /** False when the last live change could not be solved: the next advance solves properly. */
  let settled = true;
  /** Memoryless, and exactly on a source's edge: the solution is still the one before the jump. */
  let jumpDue = true;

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
            nonlinear.map((d) => d.type),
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
  /** The step the last accepted one's error would allow (`smoothFor`), at most 8× as long. */
  let smooth = 0;
  /**
   * Backward-Euler steps still to take before the trapezoidal rule (as SPICE after a breakpoint):
   * a jump excites the fast modes of coils and their snubbers, which the trapezoidal rule leaves
   * ringing from step to step, while backward Euler damps them.
   */
  let startup = STARTUP_STEPS;
  /** Error-check rejections in a row, and where the run last restarted at a corner. */
  let rejectedInRow = 0;
  /**
   * The run restarted at a live change (a board's pin edge, a slider): its first step is sized like
   * after a source's edge, 1e-3 of the way to the next stop (ADR 034 §3). At t = 0 it is 1e-6.
   */
  let afterLiveChange = false;
  let cornerAt = Number.NaN;
  const stats = { accepted: 0, rejected: 0 };

  // Edges of the sources (ADR 016): never stepped over; after one the run restarts like at t = 0.
  let edged = devices.filter((d) => d.device.nextBreakpoint).map((d) => d.device);
  const nextEdge = (after: number) => {
    let edge = Number.POSITIVE_INFINITY;
    for (const device of edged) edge = Math.min(edge, device.nextBreakpoint?.(after) ?? edge);
    return edge;
  };
  const positive = (t: number | undefined): t is number =>
    typeof t === "number" && t > 0 && Number.isFinite(t);
  const periods = devices.map((d) => d.device.period).filter(positive);
  const settlingTimes = devices.map((d) => d.device.settlingTime).filter(positive);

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

  /**
   * What a person or a meter sees (ADR 034 §4): an exponential average of each part's `averaged`
   * readouts, the value held from one solution to the next (exact for a pin's square wave, half a
   * step behind on smooth curves: nothing anyone could see).
   */
  const averaging = devices.flatMap((placed, at) => {
    const definition = lookup(placed.type);
    const spec: Record<string, number> = { ...definition?.averaged };
    const heardKey = definition?.heard;
    // A heard readout is measured against its own mean (ADR 034 §5).
    if (heardKey && !(heardKey in spec)) spec[heardKey] = HEARD_MEAN_TAU;
    const keys = Object.keys(spec);
    if (keys.length === 0) return [];
    return [
      {
        at,
        keys,
        taus: Float64Array.from(keys, (key) => spec[key] as number),
        held: new Float64Array(keys.length).fill(Number.NaN),
        mean: new Float64Array(keys.length).fill(Number.NaN),
        /** When each value changed last, and the time before that. */
        changed: new Float64Array(keys.length).fill(Number.NEGATIVE_INFINITY),
        changedBefore: new Float64Array(keys.length).fill(Number.NEGATIVE_INFINITY),
        heard: heardKey ? keys.indexOf(heardKey) : -1,
        /** Time of the last upward crossing of the mean, the period between them, the swing. */
        crossedAt: Number.NaN,
        period: Number.NaN,
        lastPeriod: Number.NaN,
        swing: 0,
      },
    ];
  });
  let averagedTo = time;
  /** Circuit seconds per real second (`watchAt`): the averages' time constants scale with it. */
  let watchScale = 1;
  /** The averages run on to `to` with the values held since the last solution. */
  const averageTo = (to: number) => {
    const span = to - averagedTo;
    averagedTo = to;
    if (!(span > 0)) return;
    for (const entry of averaging) {
      const { taus, held, mean, heard } = entry;
      if (heard >= 0 && Number.isFinite(held[heard] as number)) {
        // The swing: twice the mean distance from the mean (a square wave's peak to peak at 50 %).
        const distance = 2 * Math.abs((held[heard] as number) - (mean[heard] as number));
        const keep = Math.exp(-span / (HEARD_SWING_TAU * watchScale));
        if (Number.isFinite(distance)) entry.swing = distance + (entry.swing - distance) * keep;
      }
      for (let i = 0; i < taus.length; i++) {
        const value = held[i] as number;
        if (!Number.isFinite(value)) continue;
        const keep = Math.exp(-span / ((taus[i] as number) * watchScale));
        mean[i] = Number.isFinite(mean[i] as number)
          ? value + ((mean[i] as number) - value) * keep
          : value;
      }
    }
  };
  /** What the averaged parts show at the present solution, in the order of `averaging`. */
  const readAveraged = (): Float64Array[] => {
    const solution = createSolution(x, nodeCount, branchCount);
    return averaging.map(({ at, keys }) => {
      const readouts = new Map(
        (devices[at] as Placed).device.report(solution, state).map((r) => [r.key, r.value]),
      );
      return Float64Array.from(keys, (key) => {
        const value = readouts.get(key);
        return value !== undefined && Number.isFinite(value) ? value : Number.NaN;
      });
    });
  };
  /** The values from the present solution become the ones held from now on. */
  const holdValues = (shown: readonly Float64Array[] = readAveraged()) => {
    for (const [n, entry] of averaging.entries()) {
      const { held, mean, heard } = entry;
      const before = heard >= 0 ? (held[heard] as number) : Number.NaN;
      const now = shown[n] as Float64Array;
      for (let i = 0; i < held.length; i++) {
        if (Object.is(held[i], now[i])) continue;
        entry.changedBefore[i] = entry.changed[i] as number;
        entry.changed[i] = time;
      }
      held.set(now);
      for (let i = 0; i < held.length; i++) {
        if (!Number.isFinite(mean[i] as number)) mean[i] = held[i] as number;
      }
      if (heard >= 0) {
        const level = mean[heard] as number;
        const after = held[heard] as number;
        // An upward crossing of the mean: one period since the last one.
        if (before <= level && after > level) {
          const period = time - entry.crossedAt;
          // After a silence a new tone starts: the gap is not one of its periods.
          if (period > HEARD_SILENT_PERIODS * entry.period) entry.period = Number.NaN;
          // A pitch counts once two periods in a row agree: a note's first cycle is irregular (the
          // timer was already running), and no ear hears a pitch in one cycle.
          const agree = Math.abs(period - entry.lastPeriod) <= HEARD_AGREEMENT * period;
          if (period > 0 && agree) entry.period = (period + entry.lastPeriod) / 2;
          entry.lastPeriod = period;
          entry.crossedAt = time;
        }
      }
    }
  };
  holdValues();

  /**
   * `interactive` runs: the largest recent size of every unknown (fading with PEAK_TAU). The
   * branch currents of one part share theirs: a winding's snubber is measured against the winding.
   */
  const peaks = new Float64Array(size);
  const firstBranchOf = branchOwner.map((owner) => nodeCount - 1 + branchOwner.indexOf(owner));
  const peakSlot = (i: number) =>
    i < nodeCount - 1 ? i : (firstBranchOf[i - (nodeCount - 1)] as number);
  const updatePeaks = (h: number) => {
    const keep = Math.exp(-h / PEAK_TAU);
    for (let i = 0; i < size; i++) peaks[i] = (peaks[i] as number) * keep;
    for (let i = 0; i < size; i++) {
      const slot = peakSlot(i);
      peaks[slot] = Math.max(peaks[slot] as number, Math.abs(x[i] as number));
    }
  };

  const tolerance = (i: number, a: number, b: number) => {
    const absolute = i < nodeCount - 1 ? TRANSIENT_VOLTAGE_ABSTOL : TRANSIENT_CURRENT_ABSTOL;
    const own = Math.max(Math.abs(a), Math.abs(b));
    if (!interactive) return TRANSIENT_RELTOL * own + absolute;
    return INTERACTIVE_RELTOL * Math.max(own, peaks[peakSlot(i)] as number) + absolute;
  };

  /**
   * The trapezoidal rule rings on a mode much faster than the step (a coil just cut off): a value
   * swings to and fro from step to step instead of settling. True when a node voltage turned back
   * twice in a row by more than a visible amount.
   */
  const ringing = (candidate: Float64Array) => {
    if (history.length < 3) return false;
    const [a, b, c] = history.slice(-3) as [Float64Array, Float64Array, Float64Array];
    for (let i = 0; i < nodeCount - 1; i++) {
      if (hidden.has(i + 1)) continue;
      const d1 = (b[i] as number) - (a[i] as number);
      const d2 = (c[i] as number) - (b[i] as number);
      const d3 = (candidate[i] as number) - (c[i] as number);
      if (d1 * d2 >= 0 || d2 * d3 >= 0) continue;
      if (Math.min(Math.abs(d1), Math.abs(d2), Math.abs(d3)) > RINGING_VOLTAGE) return true;
    }
    return false;
  };

  /**
   * The unknowns whose time-step error is checked (ADR 034 §6), as SPICE checks the states of
   * the parts that store energy, not every node: a capacitor's node voltages, the branch current
   * of a coil or motor, the nodes a time-varying source drives (so its wave is drawn finely). A
   * node no such part sets — a MOSFET's drain while the flyback diode is off, held only by
   * leakage — follows the stored states exactly at every step; checking it made the trapezoidal
   * rule's ringing there cut every PWM period into hundreds of steps. With no such part, all are.
   */
  const checked = (() => {
    const marked = new Uint8Array(size);
    let any = false;
    const scratch = Float64Array.from(state);
    for (const placed of devices) {
      const { device } = placed;
      const stores = (lookup(placed.type)?.stateSize ?? 0) > 0;
      if (!stores && !device.stampTransient) continue;
      const touched = new Set<number>();
      const ctx = createStampContext(
        nodeCount,
        branchCount,
        (row, col) => {
          touched.add(row);
          touched.add(col);
        },
        (row) => touched.add(row),
      );
      try {
        if (device.stampTransient) device.stampTransient(ctx, scratch, 1e-6, "be", 0);
        else device.stamp(ctx);
      } catch {
        return null; // cannot tell: check everything
      }
      const branches = [...touched].filter((i) => i >= nodeCount - 1);
      const nodes = [...touched].filter((i) => i < nodeCount - 1);
      // A coil's state is its current (a branch); a capacitor's, its voltage; a source's, its nodes.
      for (const i of stores && branches.length > 0 ? branches : nodes) {
        marked[i] = 1;
        any = true;
      }
    }
    return any ? marked : null;
  })();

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
      // Islands with no ground are hidden from the results: their round-off must not cut the step.
      if (i < nodeCount - 1 && hidden.has(i + 1)) continue;
      if (checked && !checked[i]) continue;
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
      nonlinear.map((d) => d.type),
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

  // Where each part sits (ADR 017): its netlist component, first branch and state slot, so a live
  // change creates the new device in exactly the old one's place.
  const slots = new Map<string, { index: number; firstBranch: number; stateOffset: number }>();
  {
    let branch = 0;
    let offset = 0;
    netlist.components.forEach((component, index) => {
      const definition = lookup(component.type);
      slots.set(component.id, { index, firstBranch: branch, stateOffset: offset });
      branch += definition?.branches ?? 0;
      offset += definition?.stateSize ?? 0;
    });
  }
  const components = [...netlist.components];

  /** The memoryless circuit just after the edge it stands on; false if it cannot be solved. */
  const jump = () => {
    const after = Math.max(16 * MIN_TIME_STEP, time * 1e-11, EDGE_WIDTH * Math.max(0, ...periods));
    const solved = solveStep(x, IC_STEP, "be", time + after);
    if (!solved) return false;
    accept(solved, IC_STEP, "be");
    x = solved;
    history[history.length - 1] = solved;
    stats.accepted++;
    holdValues();
    record(); // at the same time as the value before it: a vertical edge
    jumpDue = false;
    return true;
  };

  /** Like after an edge: backward Euler, a tiny first step, no history across the jump. */
  const restartIntegration = () => {
    times.splice(0, times.length - 1);
    history.splice(0, history.length - 1);
    startup = STARTUP_STEPS;
    next = Number.POSITIVE_INFINITY;
    afterLiveChange = true;
  };

  /**
   * A board's pins go to and fro thousands of times a second (PWM), and each time the same part with the
   * same drive was built again. What the program drives decides the whole device, so it is kept.
   */
  const keptDevices = new Map<string, { base: string; byDrive: Map<string, Placed["device"]> }>();
  const keptDevice = (
    definition: NonNullable<ReturnType<DefinitionLookup>>,
    component: (typeof components)[number],
    changed: readonly LiveChange[],
    create: () => ReturnType<typeof createDevice>,
  ): ReturnType<typeof createDevice> => {
    const driven = new Set(definition.properties.filter((p) => p.driven).map((p) => p.key));
    if (definition.stateSize > 0 || !changed.every(({ key }) => driven.has(key))) return create();
    const drive: string[] = [];
    const rest: unknown[] = [];
    for (const [key, value] of Object.entries(component.props)) {
      if (driven.has(key)) drive.push(`${key}=${String(value)}`);
      else rest.push([key, value]);
    }
    const base = JSON.stringify(rest);
    let kept = keptDevices.get(component.id);
    if (!kept || kept.base !== base || kept.byDrive.size >= KEPT_DEVICES) {
      kept = { base, byDrive: new Map() };
      keptDevices.set(component.id, kept);
    }
    const name = drive.sort().join();
    const known = kept.byDrive.get(name);
    if (known) return { ok: true, device: known };
    const created = create();
    if (created.ok && !created.device.nextBreakpoint) kept.byDrive.set(name, created.device);
    return created;
  };

  /**
   * In a circuit without memory (`memoryless`) the same change from the same state always gives the same
   * solution, so a PWM edge that came before is looked up, not solved. The state before counts, too: two
   * transistors holding each other have two solutions, and which one they keep depends on it.
   */
  type Known = {
    readonly devices: readonly Placed["device"][];
    readonly x: Float64Array;
    readonly shown: readonly Float64Array[];
    /** The states a change led to from here. */
    readonly after: Known[];
  };
  let known: Known[] = [];
  let here: Known | null = null;
  const sameDevices = (state: Known) =>
    state.devices.every((device, i) => device === (devices[i] as Placed).device);
  const sameSolution = (a: Float64Array, b: Float64Array) =>
    a.every((value, i) => {
      const other = b[i] as number;
      const size = Math.max(Math.abs(value), Math.abs(other));
      return Math.abs(value - other) <= SAME_RELATIVE * size + SAME_ABSOLUTE;
    });
  /** Remembers the present solution as where `before` leads to. */
  const remember = (before: Known | null): Known => {
    let state = known.find((k) => sameDevices(k) && sameSolution(k.x, x));
    if (!state) {
      if (known.length >= KEPT_SOLUTIONS) {
        known = [];
        before = null;
      }
      state = { devices: devices.map((d) => d.device), x, shown: readAveraged(), after: [] };
      known.push(state);
    }
    if (before && !before.after.includes(state)) before.after.push(state);
    return state;
  };

  const setProps: TransientRun["setProps"] = (changes) => {
    const replaced = new Map<number, { component: (typeof components)[number]; device: Placed }>();
    for (const change of changes) {
      const slot = slots.get(change.part);
      const at = slot ? devices.findIndex((d) => d.id === change.part) : -1;
      if (!slot || at < 0) return { ok: false, reason: `no part "${change.part}" in the circuit` };
      const definition = lookup((components[slot.index] as (typeof components)[number]).type);
      if (!definition || !liveKeys(definition).has(change.key)) {
        return { ok: false, reason: `"${change.key}" is not a live property` };
      }
      const base =
        replaced.get(at)?.component ?? (components[slot.index] as (typeof components)[number]);
      const component = { ...base, props: { ...base.props, [change.key]: change.value } };
      const created = keptDevice(definition, component, changes, () =>
        createDevice(
          definition,
          component,
          slot.firstBranch,
          slot.stateOffset,
          open.get(component.id),
          time,
        ),
      );
      if (!created.ok) return { ok: false, reason: `invalid value for "${change.key}"` };
      replaced.set(at, {
        component,
        device: { ...(devices[at] as Placed), device: created.device },
      });
    }
    if (replaced.size === 0) return { ok: true };
    for (const [at, { component, device }] of replaced) {
      devices[at] = device;
      const slot = slots.get(device.id);
      if (slot) components[slot.index] = component;
    }
    nonlinear = devices.filter((d) => d.device.stampNonlinear);
    edged = devices.filter((d) => d.device.nextBreakpoint).map((d) => d.device);
    const wanted = new Set(traced.map((t) => t.id));
    traced = devices.filter((d) => wanted.has(d.id)).map((d) => ({ id: d.id, device: d.device }));
    // Re-solve at the present time with a vanishing step, as at t = 0: the values jump to the new
    // ones at once (capacitor voltages and inductor currents carry on).
    memoryless = isMemoryless();
    const lookedUp = memoryless && edged.length === 0;
    const before = lookedUp && settled ? here : null;
    here = null;
    const again = before?.after.find(sameDevices);
    if (again) {
      x = again.x;
      history[history.length - 1] = x;
      here = again;
      restartIntegration();
      averageTo(time);
      holdValues(again.shown);
      record();
      return { ok: true };
    }
    settled = false;
    try {
      const solved = solveStep(x, IC_STEP, "be", time);
      if (solved) {
        accept(solved, IC_STEP, "be");
        x = solved;
        history[history.length - 1] = solved;
        settled = true;
      }
    } catch (error) {
      if (!(error instanceof MnaStampError)) throw error;
    }
    restartIntegration();
    averageTo(time);
    if (lookedUp && settled) here = remember(before);
    holdValues(here?.shown);
    // The jump at this very time, so a trace shows a vertical edge (the fast path takes no steps).
    if (memoryless && settled) record();
    return { ok: true };
  };

  const run: TransientRun = {
    get time() {
      return time;
    },
    stats,
    nextEdge: () => nextEdge(time),
    get steady() {
      return memoryless && settled;
    },
    get smoothFor() {
      return Number.isFinite(next) ? smooth : 0;
    },
    advanceTo(target) {
      if (!Number.isFinite(target) || target < time) throw new RangeError("time must not go back");
      // Already there: nothing to do (and no zero-length first step proposed for later calls).
      if (target === time) return { ok: true };
      if (memoryless && settled) {
        // Nothing changes until the next live change or edge: the present solution holds.
        try {
          for (let edges = 0; time < target; edges++) {
            if (edges > MAX_STEPS_PER_ADVANCE) return { ok: false, issue: stuck(time, true) };
            if (jumpDue && edged.length > 0 && !jump()) return { ok: false, issue: stuck(time) };
            const edge = edged.length > 0 ? nextEdge(time) : Number.POSITIVE_INFINITY;
            time = Math.min(edge, target);
            // On the edge, or so close before it that the source counts it as past (a frame time and
            // an edge that differ by rounding only): its jump comes next.
            jumpDue = edged.length > 0 && nextEdge(time) !== edge;
            averageTo(time);
            stats.accepted++;
            record();
          }
        } catch (error) {
          if (!(error instanceof MnaStampError)) throw error;
          return { ok: false, issue: solverIssues.modelError(error.message) };
        }
        return { ok: true };
      }
      const span = target - time;
      // The first two steps cannot be checked yet (the predictor needs points): start very small —
      // but well above the smallest step the time allows (time × 1e-12): a short span late in a
      // run (a pin change at t = 40 s, 5 µs before the next sync, ADR 029) gave a first step below
      // it, and the run stopped with "no convergence".
      if (!Number.isFinite(next)) {
        const share = afterLiveChange ? 1e-3 : 1e-6;
        next = Math.max(
          span * share,
          16 * Math.max(MIN_TIME_STEP, time * 1e-12),
          EDGE_WIDTH * Math.max(0, ...periods),
        );
        afterLiveChange = false;
      }
      let work = 0;
      try {
        while (time < target) {
          if (++work > MAX_STEPS_PER_ADVANCE) return { ok: false, issue: stuck(time, true) };
          const remaining = target - time;
          // Rounding left a sliver below the smallest step (a target a hair past an edge the run
          // just landed on): nothing can change in it, so the run is simply there.
          if (remaining < Math.max(MIN_TIME_STEP, time * 1e-12)) {
            time = target;
            averageTo(time);
            break;
          }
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
          const method: IntegrationMethod = startup > 0 ? "be" : "trap";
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
            if (++rejectedInRow >= CORNER_REJECTIONS && history.length > 1 && cornerAt !== time) {
              // A corner inside the last accepted step (a part switching: a MOSFET reaching its
              // avalanche, a stalled motor's current turning round): the predictor extrapolates
              // the old slope and sees an "error" that hardly shrinks with the step. Start again
              // here, as after an edge — once per point, so a real error is still reported.
              cornerAt = time;
              rejectedInRow = 0;
              times.splice(0, times.length - 1);
              history.splice(0, history.length - 1);
              startup = STARTUP_STEPS;
              next = h;
              continue;
            }
            next = h * Math.max(0.25, 0.9 * ratio ** (-1 / (order + 1)));
            continue;
          }
          rejectedInRow = 0;
          if (interactive && method === "trap" && ringing(candidate)) {
            // Not kept: the same step again with backward Euler, which settles the fast mode.
            stats.rejected++;
            startup = DAMPING_STEPS;
            continue;
          }
          accept(candidate, h, method);
          x = candidate;
          if (interactive) updatePeaks(h);
          time = at;
          averageTo(time);
          holdValues();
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
            startup = STARTUP_STEPS;
            const following = nextEdge(time) - time;
            next = Number.isFinite(following) ? following * 1e-3 : Math.max(h, 1e-12);
            continue;
          }
          if (startup === STARTUP_STEPS) {
            // The first step after t = 0, an edge or a live change carries the jump (a source's
            // new level, a switched gate): the point before it must not feed the predictor, or the
            // error check sees the jump in every later step and shrinks it to nothing.
            times.splice(0, times.length - 1);
            history.splice(0, history.length - 1);
          }
          if (startup > 0) startup--;
          smooth = startup > 0 ? h : h * Math.min(8, 0.9 * ratio ** (-1 / (order + 1)));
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
    pinVoltages(part) {
      const slot = slots.get(part);
      const component = slot && components[slot.index];
      if (!component) return undefined;
      return component.pins.map((pin) => (pin.node === 0 ? 0 : (x[pin.node - 1] ?? 0)));
    },
    sample() {
      const solution = createSolution(x, nodeCount, branchCount);
      const { nets, parts } = readResults(netlist, devices as Placed[], solution, hidden, state);
      if (averaging.length === 0) return { time, nets, parts };
      const tones = new Map(
        averaging.flatMap((entry) => {
          if (entry.heard < 0) return [];
          const { period, crossedAt, swing } = entry;
          // Silent when it stopped crossing, or below 20 Hz (a click, not a tone).
          const quiet = HEARD_SILENT_PERIODS * period;
          if (!(period > 0) || period > 1 / MIN_HEARD_FREQUENCY || time - crossedAt > quiet) {
            return [];
          }
          return [[(devices[entry.at] as Placed).id, { frequency: 1 / period, swing }] as const];
        }),
      );
      const averages = new Map(
        averaging.map(({ at, keys, mean }) => {
          const values: Record<string, number> = {};
          keys.forEach((key, i) => {
            if (Number.isFinite(mean[i] as number)) values[key] = mean[i] as number;
          });
          return [(devices[at] as Placed).id, values] as const;
        }),
      );
      const switching = new Map(
        averaging.map(({ at, keys, changedBefore }) => [
          (devices[at] as Placed).id,
          keys.filter((_, i) => time - (changedBefore[i] as number) < SWITCHING_SPAN * watchScale),
        ]),
      );
      return {
        time,
        nets,
        parts: parts.map((found) => {
          const values = averages.get(found.id);
          if (!values || found.floating) return found;
          const fast = switching.get(found.id) ?? [];
          const part = fast.length > 0 ? { ...found, switching: fast } : found;
          const tone = tones.get(part.id);
          if (!tone) return { ...part, averages: values };
          return {
            ...part,
            averages: values,
            tone,
            readouts: [
              ...part.readouts,
              {
                key: "pitch",
                label: "Sounds at",
                quantity: "frequency" as const,
                value: tone.frequency,
              },
            ],
          };
        }),
      };
    },
    periods,
    settlingTimes,
    trace(partIds) {
      const wanted = new Set(partIds);
      traced = devices.filter((d) => wanted.has(d.id)).map((d) => ({ id: d.id, device: d.device }));
      traceTimes = [];
      traceValues = new Map();
      record();
    },
    setProps,
    watchAt(scale) {
      if (Number.isFinite(scale) && scale > 0) watchScale = scale;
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
  accuracy: TransientAccuracy = "reference",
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
  return createTransient(netlist, lookup, accuracy);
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
  // A periodic source never settles: about five periods of the slowest one (ADR 016), or as long
  // as the slowest part needs to settle (a PWM-driven motor gets up to speed, ADR 019 §8).
  if (run.periods.length > 0)
    return Math.max(PERIODS_ON_SCREEN * Math.max(...run.periods), ...run.settlingTimes);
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
