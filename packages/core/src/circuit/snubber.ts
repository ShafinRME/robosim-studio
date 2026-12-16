/**
 * Winding snubber (ADR 019 §2). A real coil is never a pure inductance: its turns have capacitance
 * between them and its magnetic core has losses. Without them, cutting a coil's current (a switch
 * opening, a transistor turning off) asks for an infinite voltage, and an ideal simulator stops
 * there. Every coil (inductor, motor winding, relay coil) therefore carries a series R–C across its
 * terminals: no current at DC (so datasheet values stay exact), and a large but finite spike when
 * its current is cut — the very spike a flyback diode is there to stop.
 *
 * Sized to the coil: R = 10 kΩ and C = L/R², so the loop L–R–C is always damped the same way
 * (ζ = 0.5) and dies away within a few L/R: 1 nF on a 0.1 H relay coil (a real winding's order),
 * 5 pF on a 0.5 mH motor. A coil current I cut gives a spike of about I·10 kΩ.
 *
 * The branch current is the snubber's current (+ → − through R and C); two state slots: the
 * capacitor voltage and the current at the last accepted time.
 */
import type { IntegrationMethod } from "./component";
import type { MnaContext, Solution } from "./mna";

/** The snubber's resistance and characteristic impedance √(L/C) (Ω). */
export const SNUBBER_RESISTANCE = 10_000;

export interface WindingSnubber {
  stamp(ctx: MnaContext): void;
  stampTransient(ctx: MnaContext, state: Float64Array, dt: number, method: IntegrationMethod): void;
  initialState(state: Float64Array): void;
  accept(solution: Solution, state: Float64Array, dt: number, method: IntegrationMethod): void;
  /** Current through the snubber (A), + → −; 0 at DC. */
  current(solution: Solution): number;
}

export function createWindingSnubber(
  a: number,
  b: number,
  k: number,
  stateOffset: number,
  inductance: number,
): WindingSnubber {
  const capacitance = inductance / SNUBBER_RESISTANCE ** 2;
  const VC = stateOffset;
  const IS = stateOffset + 1;
  const incidence = (ctx: MnaContext) => {
    const column = ctx.branch(k);
    ctx.matrix(ctx.node(a), column, 1);
    ctx.matrix(ctx.node(b), column, -1);
  };
  const resistanceOf = (dt: number, method: IntegrationMethod) =>
    method === "be" ? dt / capacitance : dt / (2 * capacitance);
  return {
    stamp(ctx) {
      // DC: the capacitor blocks, so the branch current is zero.
      incidence(ctx);
      ctx.matrix(ctx.branch(k), ctx.branch(k), 1);
    },
    stampTransient(ctx, state, dt, method) {
      // V(a) − V(b) = R·i + v_C, with v_C = v_C0 + (h/C)·i (BE) or v_C0 + (h/2C)·(i + i₀) (trap).
      incidence(ctx);
      const row = ctx.branch(k);
      const z = resistanceOf(dt, method);
      ctx.matrix(row, ctx.node(a), 1);
      ctx.matrix(row, ctx.node(b), -1);
      ctx.matrix(row, row, -(SNUBBER_RESISTANCE + z));
      const vPrev = state[VC] as number;
      ctx.rhs(row, method === "be" ? vPrev : vPrev + z * (state[IS] as number));
    },
    initialState(state) {
      state[VC] = 0;
      state[IS] = 0;
    },
    accept(solution, state, dt, method) {
      const current = solution.branchCurrent(k);
      const z = resistanceOf(dt, method);
      const vPrev = state[VC] as number;
      state[VC] =
        method === "be" ? vPrev + z * current : vPrev + z * (current + (state[IS] as number));
      state[IS] = current;
    },
    current(solution) {
      return solution.branchCurrent(k);
    },
  };
}
