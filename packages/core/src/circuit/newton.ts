/**
 * Newton–Raphson for the DC operating point (ADR 013 §1).
 *
 * Each iteration stamps the linear part of the circuit, then the non-linear devices linearised at
 * the present guess, and solves the sparse system (the ordering is computed once and reused).
 * Step size is limited by the junction model itself (its slope never exceeds 1/Rs, ADR 013 §2).
 * When plain Newton does not settle, SPICE's fallbacks run: Gmin stepping, then source stepping.
 * Pure and synchronous; throws only what stamping throws (`MnaStampError`).
 */
import { SingularMatrixError } from "./lu";
import { createSolution, type MnaContext, type Solution } from "./mna";
import {
  analyzeSparse,
  createSparseMna,
  factorSparse,
  WEAK_DIAGONAL_PREFERENCE,
  solveChecked,
  type SparseMatrix,
  type SparseLuFactors,
  type SparseMna,
  type SparseSymbolic,
} from "./sparse";

/** Iterations per Newton attempt (SPICE's ITL1). */
export const MAX_NEWTON_ITERATIONS = 100;
/** All attempts together (plain, Gmin stepping, source stepping): keeps a solve well under 2 s. */
export const MAX_TOTAL_ITERATIONS = 3_000;
/** Convergence: |Δx| ≤ RELTOL·max(|x_new|, |x_old|) + ABSTOL for every unknown. */
export const NEWTON_RELTOL = 1e-6;
export const NEWTON_ABSTOL = 1e-9;
/** Gmin stepping: from this conductance (S) down by 10× to 1e-12, then without. */
const GMIN_START = 1e-2;
const GMIN_END = 1e-12;

/**
 * When a matrix is singular, every node gets a shunt to ground of this × its largest conductance
 * and the solve is tried again (a relative form of SPICE's rshunt). A node joined to others by 1 mΩ but to ground only by 1 pS of leakage (ratio 1e15) is
 * otherwise lost to rounding; the shunt changes results by ~1e-12 (relative). A node with no
 * entries at all stays undetermined, so real mistakes are still reported.
 */
export const NODE_SHUNT_RATIO = 1e-12;

/** Adds the node shunts to the diagonal of the first `nodeUnknowns` columns, in place. */
function addNodeShunts(matrix: SparseMatrix, nodeUnknowns: number): void {
  const rowMax = new Float64Array(matrix.size);
  for (let p = 0; p < matrix.values.length; p++) {
    const row = matrix.rowIndex[p] as number;
    rowMax[row] = Math.max(rowMax[row] as number, Math.abs(matrix.values[p] as number));
  }
  for (let j = 0; j < nodeUnknowns; j++) {
    for (let p = matrix.columnStart[j] as number; p < (matrix.columnStart[j + 1] as number); p++) {
      if (matrix.rowIndex[p] !== j) continue;
      matrix.values[p] = (matrix.values[p] as number) + NODE_SHUNT_RATIO * (rowMax[j] as number);
      break;
    }
  }
}

/** What the solver needs from the circuit. */
export interface NewtonSystem {
  readonly nodeCount: number;
  readonly branchCount: number;
  /** Linear, guess-independent stamps (resistors, sources, ties). Its right-hand side is scaled
   *  during source stepping, so it must contain the independent sources and nothing else. */
  stampLinear(ctx: MnaContext): void;
  /** Non-linear devices linearised at `guess`. Never scaled. */
  stampNonlinear(ctx: MnaContext, guess: Solution): void;
  readonly hasNonlinear: boolean;
  /** Where Newton starts (the previous time point in a transient); zeros when absent. */
  readonly initialGuess?: ArrayLike<number>;
  /**
   * Kept between calls for the same circuit (a transient run): the ordering, the MNA system (its
   * compressed structure built once) and the last factors, refactored in place (ADR 034 §3).
   */
  readonly cache?: { symbolic?: SparseSymbolic; mna?: SparseMna; lu?: SparseLuFactors };
}

export type NewtonResult =
  | {
      readonly ok: true;
      readonly x: Float64Array;
      /** False when the final linear solve could not be made accurate (`low-accuracy`). */
      readonly accurate: boolean;
      readonly iterations: number;
      /** Which method found the answer (for tests and diagnostics). */
      readonly method: "linear" | "newton" | "gmin-stepping" | "source-stepping";
    }
  | {
      readonly ok: false;
      /** The last singular matrix met, if that is why it failed. */
      readonly singular?: SingularMatrixError;
      readonly iterations: number;
    };

/** Solves the circuit: one linear solve, or Newton with fallbacks. Throws only `MnaStampError`. */
export function solveNewton(system: NewtonSystem): NewtonResult {
  const size = system.nodeCount - 1 + system.branchCount;
  let symbolic: SparseSymbolic | undefined = system.cache?.symbolic;
  let total = 0;
  let mna = system.cache?.mna;
  if (!mna || mna.size !== size) {
    mna = createSparseMna(system.nodeCount, system.branchCount);
    if (system.cache) system.cache.mna = mna;
  }
  const reused = mna;
  /** A singular matrix at the very first step (the circuit itself, not a wild guess). */
  let singular: SingularMatrixError | undefined;

  /** One linearised solve at `guess` (Gmin to ground on every node, sources × `scale`). */
  const step = (guess: Float64Array, gmin: number, scale: number) => {
    const mna = reused;
    mna.clear();
    system.stampLinear(mna.context);
    if (scale !== 1)
      for (let i = 0; i < mna.rhs.length; i++) mna.rhs[i] = (mna.rhs[i] as number) * scale;
    if (gmin > 0)
      for (let node = 1; node < system.nodeCount; node++) mna.context.conductance(node, 0, gmin);
    if (system.hasNonlinear) {
      system.stampNonlinear(
        mna.context,
        createSolution(guess, system.nodeCount, system.branchCount),
      );
    }
    const matrix = mna.matrix();
    if (!symbolic || symbolic.size !== matrix.size) {
      symbolic = analyzeSparse(matrix);
      if (system.cache) system.cache.symbolic = symbolic;
    }
    const limited = mna.limited;
    try {
      // The pivots of the last solve, while they stay safe; else a fresh factorisation.
      let lu = system.cache?.lu;
      if (!lu || !lu.refactor(matrix)) {
        if (system.cache) system.cache.lu = undefined;
        lu = factorSparse(matrix, symbolic);
        if (system.cache) system.cache.lu = lu;
      }
      return { ...solveChecked(matrix, lu, mna.rhs), limited };
    } catch (error) {
      if (!(error instanceof SingularMatrixError)) throw error;
      // Only now the node shunts: ordinary circuits never get them (no leakage, no noise).
      addNodeShunts(matrix, system.nodeCount - 1);
      try {
        return { ...solveChecked(matrix, factorSparse(matrix, symbolic), mna.rhs), limited };
      } catch (again) {
        if (!(again instanceof SingularMatrixError)) throw again;
        return {
          ...solveChecked(
            matrix,
            factorSparse(matrix, symbolic, WEAK_DIAGONAL_PREFERENCE),
            mna.rhs,
          ),
          limited,
        };
      }
    }
  };

  if (!system.hasNonlinear) {
    try {
      const { x, accurate } = step(new Float64Array(size), 0, 1);
      return { ok: true, x, accurate, iterations: 1, method: "linear" };
    } catch (error) {
      if (error instanceof SingularMatrixError)
        return { ok: false, singular: error, iterations: 1 };
      throw error;
    }
  }

  /** Newton from `start`; null when it does not settle. */
  const attempt = (start: Float64Array, gmin: number, scale: number) => {
    let x = Float64Array.from(start);
    for (let k = 0; k < MAX_NEWTON_ITERATIONS && total < MAX_TOTAL_ITERATIONS; k++) {
      total++;
      let next: { x: Float64Array; accurate: boolean; limited: boolean };
      try {
        next = step(x, gmin, scale);
      } catch (error) {
        if (error instanceof SingularMatrixError) {
          if (total === 1) singular = error;
          return null;
        }
        throw error;
      }
      // No global step limit: the junction model's slope is bounded (≤ 1/Rs), which keeps each
      // step sane; a node-voltage limit made high-voltage circuits need thousands of iterations.
      let converged = true;
      const updated = new Float64Array(size);
      for (let i = 0; i < size; i++) {
        const old = x[i] as number;
        const value = next.x[i] as number;
        if (!Number.isFinite(value)) return null;
        if (
          Math.abs(value - old) >
          NEWTON_RELTOL * Math.max(Math.abs(value), Math.abs(old)) + NEWTON_ABSTOL
        ) {
          converged = false;
        }
        updated[i] = value;
      }
      x = updated;
      if (converged && k > 0 && !next.limited) return { x, accurate: next.accurate };
    }
    return null;
  };

  const zero = new Float64Array(size);
  const start = system.initialGuess ? Float64Array.from(system.initialGuess) : zero;
  const plain = attempt(start, 0, 1);
  if (plain) return { ok: true, ...plain, iterations: total, method: "newton" };

  // Gmin stepping: a conductance on every node makes the circuit easy, then it is taken away.
  let x: Float64Array | null = zero;
  for (let gmin = GMIN_START; gmin >= GMIN_END * 0.999 && x; gmin /= 10) {
    x = attempt(x, gmin, 1)?.x ?? null;
  }
  const afterGmin = x ? attempt(x, 0, 1) : null;
  if (afterGmin) return { ok: true, ...afterGmin, iterations: total, method: "gmin-stepping" };

  // Source stepping: all supplies from 0 to 100 %, smaller steps when a step fails.
  let solved = attempt(zero, 0, 0);
  let scale = 0;
  let increment = 0.1;
  while (solved && scale < 1 && total < MAX_TOTAL_ITERATIONS) {
    const target = Math.min(1, scale + increment);
    const next = attempt(solved.x, 0, target);
    if (next) {
      solved = next;
      scale = target;
      increment = Math.min(increment * 2, 0.5);
    } else {
      increment /= 4;
      if (increment < 1e-4) break;
    }
  }
  if (solved && scale === 1)
    return { ok: true, ...solved, iterations: total, method: "source-stepping" };
  return singular ? { ok: false, singular, iterations: total } : { ok: false, iterations: total };
}
