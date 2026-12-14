/**
 * AC small-signal analysis (ADR 024 §5), as SPICE's `.ac`: the circuit is linearised at its DC
 * operating point and solved at each frequency with one source driven at an amplitude of 1.
 *
 * No part needs AC code of its own. Every device already stamps (a) its Newton linearisation, which
 * at the operating point is exactly its small-signal conductance, and (b) its backward-Euler
 * companion for a step `dt`, whose matrix entries are `G + C/dt`: affine in `h = 1/dt`. Stamping each
 * device at three values of `h` and fitting every matrix entry gives `G` and `C` separately, entry
 * by entry (so a 1 pF capacitor beside a 1 mΩ resistor loses no precision); the third `h` checks
 * the fit, so a part whose stamp is not affine is reported, never silently mis-modelled.
 * Then `(G + jωC)·x = b` is solved as the real system `[G −ωC; ωC G]`.
 */
import type { Device } from "./component";
import { createDevice } from "./component";
import { solveOperatingPoint, type OperatingPoint } from "./dc";
import { solverIssues, sortIssues, type CircuitIssue, type DefinitionLookup } from "./issues";
import { SingularMatrixError } from "./lu";
import { MnaStampError, createSolution, createStampContext } from "./mna";
import { NetlistError, buildNetlist, type CircuitInput, type Netlist } from "./netlist";
import { analyzeSparse, factorSparse, solveChecked, sparseFromEntries } from "./sparse";

/** Most frequencies in one analysis (10 decades × 100 points per decade). */
export const MAX_AC_POINTS = 1_001;
/** Lowest and highest frequency (Hz) the analysis accepts. */
export const MIN_AC_FREQUENCY = 1e-3;
export const MAX_AC_FREQUENCY = 1e12;
/** Points per decade allowed. */
export const MAX_POINTS_PER_DECADE = 100;

export interface AcOptions {
  /** Part id of the source that drives the circuit (its `acInput` property set to 1). */
  readonly input: string;
  /** Hz. */
  readonly start: number;
  readonly stop: number;
  readonly pointsPerDecade: number;
}

/** The phasor of one net at every frequency (V, for an input of 1 V or 1 A). */
export interface AcNet {
  readonly node: number;
  readonly name: string;
  readonly re: readonly number[];
  readonly im: readonly number[];
}

export type AcResult =
  | {
      readonly ok: true;
      readonly frequencies: readonly number[];
      readonly nets: readonly AcNet[];
      readonly issues: readonly CircuitIssue[];
    }
  | { readonly ok: false; readonly issues: readonly CircuitIssue[] };

/** SPICE's `dec` frequencies: `start·10^(k/n)` up to `stop` (ngspice's count and spacing). */
export function decadeFrequencies(start: number, stop: number, pointsPerDecade: number): number[] {
  const count = Math.floor(Math.log10(stop / start) * pointsPerDecade + 1e-9) + 1;
  return Array.from({ length: count }, (_, k) => start * 10 ** (k / pointsPerDecade));
}

/** Gain in dB and phase in degrees, the phase unwrapped so it never jumps by 360°. */
export function bode(
  re: readonly number[],
  im: readonly number[],
): { db: number[]; phase: number[] } {
  const db: number[] = [];
  const phase: number[] = [];
  let previous: number | undefined;
  for (let i = 0; i < re.length; i++) {
    const r = re[i] ?? 0;
    const m = im[i] ?? 0;
    const magnitude = Math.hypot(r, m);
    // A net held at exactly 0 (ground through a short): floor at −400 dB rather than −∞.
    db.push(magnitude > 0 ? Math.max(-400, 20 * Math.log10(magnitude)) : -400);
    let degrees = (Math.atan2(m, r) * 180) / Math.PI;
    if (previous !== undefined) {
      while (degrees - previous > 180) degrees -= 360;
      while (degrees - previous < -180) degrees += 360;
    }
    phase.push(degrees + 0);
    previous = degrees;
  }
  return { db, phase };
}

type Entry = [row: number, col: number, value: number];

/** The matrix entries one device writes, in order (ground rows and columns dropped). */
function record(size: number, stamp: (put: Parameters<typeof createStampContext>[2]) => void) {
  const entries: Entry[] = [];
  stamp((row, col, value) => {
    if (row < size && col < size) entries.push([row, col, value]);
  });
  return entries;
}

/** Inverse time steps for the fit: h = H0·t (1/s). Three to fit, the fourth to check the fit. */
const H0 = 1e6;
const T = [0.5, 1, 2, 4] as const;

/**
 * The linearised circuit at the operating point, entry by entry: `g` (conductances), `c`
 * (capacitances: × jω) and `d` (inverse capacitances inside a branch equation, a series R–C: × 1/jω).
 * A backward-Euler entry is `g + c·h + d/h`. Throws `MnaStampError` naming a part whose stamp is not.
 */
function linearise(op: OperatingPoint): { g: Entry[]; c: Entry[]; d: Entry[]; size: number } {
  const { circuit, x, floating, ties, shunt, tie } = op;
  const { devices, nodeCount, branchOwner, stateSize } = circuit;
  const branchCount = branchOwner.length;
  const size = nodeCount - 1 + branchCount;
  const solution = createSolution(x, nodeCount, branchCount);
  const state = new Float64Array(stateSize);
  for (const { device } of devices) device.initialState?.(state);

  const stampAt = (device: Device, h: number) =>
    record(size, (put) => {
      const ctx = createStampContext(nodeCount, branchCount, put, () => {});
      if (device.stampTransient) device.stampTransient(ctx, state, 1 / h, "be", 0);
      else device.stamp(ctx);
      device.stampNonlinear?.(ctx, solution);
    });

  const g: Entry[] = [];
  const c: Entry[] = [];
  const d: Entry[] = [];
  for (const { device, designator } of devices) {
    const runs = T.map((t) => stampAt(device, H0 * t));
    const first = runs[0] as Entry[];
    const fail = () => new MnaStampError(`${designator} cannot be linearised for the AC analysis`);
    for (const run of runs) {
      if (
        run.length !== first.length ||
        run.some((e, i) => e[0] !== first[i]?.[0] || e[1] !== first[i]?.[1])
      ) {
        throw fail();
      }
    }
    for (let i = 0; i < first.length; i++) {
      const [row, col] = first[i] as Entry;
      const [v1, v2, v3, v4] = runs.map((run) => (run[i] as Entry)[2]) as [
        number,
        number,
        number,
        number,
      ];
      // v = a + B·t + D/t at t = ½, 1, 2 (exact solution of the 3 × 3 system).
      const B = (2 * (2 * v3 - 3 * v2 + v1)) / 3;
      const D = (2 * (2 * v1 - 3 * v2 + v3)) / 3;
      let a = v2 - B - D;
      let b = B;
      let e = D;
      // Rounding left over from a pure c·h or d/h entry is not a value of its own.
      const scale = Math.max(Math.abs(v1), Math.abs(v2), Math.abs(v3));
      const small = 1e-11 * scale;
      if (Math.abs(a) <= small) a = 0;
      if (Math.abs(b) * 4 <= small) b = 0;
      if (Math.abs(e) * 2 <= small) e = 0;
      const predicted = a + b * 4 + e / 4;
      if (Math.abs(v4 - predicted) > 1e-8 * Math.max(Math.abs(v4), scale, 1e-300)) throw fail();
      if (a !== 0) g.push([row, col, a]);
      if (b !== 0) c.push([row, col, b / H0]);
      if (e !== 0) d.push([row, col, e * H0]);
    }
  }
  // The same ties to ground the operating point used (floating nodes, meter COM, GSHUNT).
  const extra = record(size, (put) => {
    const ctx = createStampContext(nodeCount, branchCount, put, () => {});
    for (const node of floating) ctx.conductance(node, 0, tie);
    for (const node of ties) ctx.conductance(node, 0, 1);
    if (shunt > 0) for (let node = 1; node < nodeCount; node++) ctx.conductance(node, 0, shunt);
  });
  g.push(...extra);
  return { g, c, d, size };
}

/** The right-hand side of the input source alone, set to 1 (V or A). */
function excitation(
  netlist: Netlist,
  lookup: DefinitionLookup,
  op: OperatingPoint,
  inputId: string,
  key: string,
): Float64Array {
  const { nodeCount, branchOwner } = op.circuit;
  const size = nodeCount - 1 + branchOwner.length;
  const component = netlist.components.find((c) => c.id === inputId);
  const definition = component && lookup(component.type);
  if (!component || !definition) throw new MnaStampError("no input source");
  let stateOffset = 0;
  for (const other of netlist.components) {
    if (other.id === inputId) break;
    stateOffset += lookup(other.type)?.stateSize ?? 0;
  }
  const created = createDevice(
    definition,
    { ...component, props: { ...component.props, [key]: 1 } },
    branchOwner.indexOf(inputId),
    stateOffset,
  );
  if (!created.ok) throw new MnaStampError("input source has invalid values");
  const b = new Float64Array(size);
  const ctx = createStampContext(
    nodeCount,
    branchOwner.length,
    () => {},
    (row, value) => {
      b[row] = (b[row] as number) + value;
    },
  );
  created.device.stamp(ctx);
  return b;
}

const setup = solverIssues.analysisSetup;

/** AC analysis straight from the drawing (`connectivityOf(project).input`). */
export function solveCircuitAc(
  input: CircuitInput,
  lookup: DefinitionLookup,
  options: AcOptions,
): AcResult {
  const { start, stop, pointsPerDecade } = options;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(stop) ||
    start < MIN_AC_FREQUENCY ||
    stop > MAX_AC_FREQUENCY ||
    stop < start
  ) {
    return {
      ok: false,
      issues: [
        setup(
          "The AC analysis needs a start frequency at or below its stop frequency.",
          "Use frequencies between 1 mHz and 1 THz, for example 10 Hz to 100 kHz.",
        ),
      ],
    };
  }
  if (
    !Number.isInteger(pointsPerDecade) ||
    pointsPerDecade < 1 ||
    pointsPerDecade > MAX_POINTS_PER_DECADE
  ) {
    return {
      ok: false,
      issues: [
        setup(
          "The AC analysis needs 1 to 100 points per decade.",
          "20 points per decade draws a smooth curve.",
        ),
      ],
    };
  }
  const frequencies = decadeFrequencies(start, stop, pointsPerDecade);
  if (frequencies.length > MAX_AC_POINTS) {
    return {
      ok: false,
      issues: [
        setup(
          `The AC analysis would need ${frequencies.length} points (at most ${MAX_AC_POINTS}).`,
          "Use fewer points per decade or a narrower frequency range.",
        ),
      ],
    };
  }

  const part = input.parts.find((p) => p.id === options.input);
  const key = part ? lookup(part.type)?.acInput : undefined;
  if (!part || !key) {
    return {
      ok: false,
      issues: [
        setup(
          part
            ? `${part.designator} cannot drive an AC analysis.`
            : "Choose the source that drives the AC analysis.",
          "Pick a DC voltage source or a DC current source as the input.",
          part ? [part.id] : [],
        ),
      ],
    };
  }

  let netlist: Netlist;
  try {
    netlist = buildNetlist(input);
  } catch (error) {
    if (error instanceof NetlistError) {
      return { ok: false, issues: [solverIssues.modelError(error.message)] };
    }
    throw error;
  }
  const solved = solveOperatingPoint(netlist, lookup);
  if (!solved.ok) return { ok: false, issues: solved.issues };
  const { op } = solved;

  let g: Entry[];
  let c: Entry[];
  let d: Entry[];
  let size: number;
  let b: Float64Array;
  try {
    ({ g, c, d, size } = linearise(op));
    b = excitation(netlist, lookup, op, part.id, key);
  } catch (error) {
    if (error instanceof MnaStampError) {
      return { ok: false, issues: [solverIssues.modelError(error.message)] };
    }
    throw error;
  }

  // (G + jωC + D/jω)·x = b, i.e. [G −X; X G]·[re; im] = [b; 0] with X = ωC − D/ω.
  const rhs = new Float64Array(2 * size);
  rhs.set(b);
  const re: number[][] = Array.from({ length: size }, () => []);
  const im: number[][] = Array.from({ length: size }, () => []);
  let accurate = true;
  for (const f of frequencies) {
    const omega = 2 * Math.PI * f;
    const entries: Entry[] = [];
    for (const [row, col, v] of g) entries.push([row, col, v], [row + size, col + size, v]);
    for (const [row, col, v] of c) {
      entries.push([row, col + size, -omega * v], [row + size, col, omega * v]);
    }
    for (const [row, col, v] of d) {
      entries.push([row, col + size, v / omega], [row + size, col, -v / omega]);
    }
    const matrix = sparseFromEntries(2 * size, entries);
    let x: Float64Array;
    try {
      const solvedAt = solveChecked(matrix, factorSparse(matrix, analyzeSparse(matrix)), rhs);
      x = solvedAt.x;
      if (!solvedAt.accurate) accurate = false;
    } catch (error) {
      if (error instanceof SingularMatrixError) {
        return { ok: false, issues: [solverIssues.singularMatrix()] };
      }
      throw error;
    }
    for (let u = 0; u < size; u++) {
      (re[u] as number[]).push((x[u] as number) + 0);
      (im[u] as number[]).push((x[u + size] as number) + 0);
    }
  }

  const nets: AcNet[] = netlist.nets
    .filter((net) => net.node > 0 && !op.floating.has(net.node))
    .map((net) => ({
      node: net.node,
      name: net.name,
      re: re[net.node - 1] ?? [],
      im: im[net.node - 1] ?? [],
    }));
  const found = accurate ? [] : [solverIssues.lowAccuracy()];
  return {
    ok: true,
    frequencies,
    nets,
    issues: sortIssues([...op.circuit.checked, ...found]),
  };
}

/** The peak of a gain curve and where it is 3 dB below that peak, on each side (log-interpolated). */
export interface Bandwidth {
  readonly peakDb: number;
  readonly peakFrequency: number;
  /** Below the peak: the highest frequency at −3 dB (absent when the gain never drops there). */
  readonly lower?: number;
  /** Above the peak: the lowest frequency at −3 dB. */
  readonly upper?: number;
}

/** −3 dB is half the power: 10·log10(2). */
const HALF_POWER_DB = 10 * Math.log10(2);

export function bandwidth(frequencies: readonly number[], db: readonly number[]): Bandwidth | null {
  if (frequencies.length === 0 || frequencies.length !== db.length) return null;
  let peak = 0;
  for (let i = 1; i < db.length; i++) if ((db[i] as number) > (db[peak] as number)) peak = i;
  const peakDb = db[peak] as number;
  const level = peakDb - HALF_POWER_DB;
  /** The crossing between points i and j (log frequency, linear dB). */
  const cross = (i: number, j: number) => {
    const fi = Math.log10(frequencies[i] as number);
    const fj = Math.log10(frequencies[j] as number);
    const di = db[i] as number;
    const dj = db[j] as number;
    return 10 ** (fi + ((level - di) / (dj - di)) * (fj - fi));
  };
  let lower: number | undefined;
  for (let i = peak; i > 0; i--) {
    if ((db[i - 1] as number) < level) {
      lower = cross(i - 1, i);
      break;
    }
  }
  let upper: number | undefined;
  for (let i = peak; i < db.length - 1; i++) {
    if ((db[i + 1] as number) < level) {
      upper = cross(i, i + 1);
      break;
    }
  }
  return {
    peakDb,
    peakFrequency: frequencies[peak] as number,
    ...(lower !== undefined ? { lower } : {}),
    ...(upper !== undefined ? { upper } : {}),
  };
}
