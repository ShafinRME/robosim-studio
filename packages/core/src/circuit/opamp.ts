/**
 * Op-amps (ADR 018 §3).
 *
 * Ideal: V_out = A·(V₊ − V₋) with A = 10⁶, referred to ground, no limits (one branch).
 *
 * Macro (an LM358-type single-supply op-amp): pins +, −, out, V+, V−.
 *   - Input: 10 MΩ between + and −.
 *   - Gain stage: an internal value x with A₀ = 10⁵ and one pole at GBW/A₀ (10 Hz):
 *     x + τ·dx/dt = A₀·(V₊ − V₋), τ = A₀/(2π·GBW), kept in the state array. In DC τ plays no part.
 *   - Output: V_out = f(x) + R_out·i (one branch, i = current sunk by the output), where f limits x
 *     smoothly to [V(V−) + 0.02 V, V(V+) − 1.5 V] with a 10 mV-wide softplus (no corner for Newton).
 *   - Supply: 10 kΩ between V+ and V− (≈ 0.5 mA at 5 V).
 * The output current returns through ground (ADR 018: supply routing is a later refinement).
 */
import type { Device, IntegrationMethod, Readout } from "./component";
import type { MnaContext, Solution } from "./mna";

export const IDEAL_OPAMP_GAIN = 1e6;

/** The ideal op-amp (pins +, −, out; one branch for the output). */
export function createIdealOpampDevice(
  nodes: readonly number[],
  branches: readonly number[],
): Device {
  const [minus = 0, plus = 0, out = 0] = nodes; // pin order of the part: −, +, out
  const [k = 0] = branches;
  return {
    stamp(ctx) {
      ctx.vcvs(k, out, 0, plus, minus, IDEAL_OPAMP_GAIN);
    },
    pinCurrents(solution) {
      // The output current flows from ground through the op-amp into the output pin.
      return [0, 0, solution.branchCurrent(k)];
    },
    report(solution): readonly Readout[] {
      const vd = solution.voltage(plus) - solution.voltage(minus);
      const vout = solution.voltage(out);
      return [
        { key: "vout", label: "Output voltage", quantity: "voltage", value: vout },
        { key: "vd", label: "V₊ − V₋", quantity: "voltage", value: vd },
        {
          key: "current",
          label: "Output current",
          quantity: "current",
          value: -solution.branchCurrent(k),
        },
      ];
    },
  };
}

export interface MacroOpampModel {
  /** Open-loop DC gain. */
  readonly a0: number;
  /** Gain–bandwidth product (Hz). */
  readonly gbw: number;
  /** Differential input resistance (Ω). */
  readonly rin: number;
  /** Open-loop output resistance (Ω). */
  readonly rout: number;
  /** How close the output gets to V+ and to V− (V). */
  readonly headroomHigh: number;
  readonly headroomLow: number;
  /** Supply resistance V+ → V− standing for the quiescent current (Ω). */
  readonly rsupply: number;
  /** Fastest change of the output (V/s). */
  readonly slewRate: number;
}

export const LM358_MODEL: MacroOpampModel = {
  a0: 1e5,
  gbw: 1e6,
  rin: 10e6,
  rout: 50,
  headroomHigh: 1.5,
  headroomLow: 0.02,
  rsupply: 10_000,
  slewRate: 0.3e6,
};

/** Width of the soft output limit (V). */
const SOFT_WIDTH = 0.01;

/** How far past an output limit the gain stage may run (V): ten soft widths, ≈ 0.3 µs to undo. */
const WINDUP = 10 * SOFT_WIDTH;

/** softplus with width w (overflow-safe) and its slope σ. */
function softplus(z: number): { value: number; slope: number } {
  const t = z / SOFT_WIDTH;
  if (t > 0) {
    const e = Math.exp(-t);
    return { value: z + SOFT_WIDTH * Math.log1p(e), slope: 1 / (1 + e) };
  }
  const e = Math.exp(t);
  return { value: SOFT_WIDTH * Math.log1p(e), slope: e / (1 + e) };
}

/** The limited output f(x) between `low` and `high`, and its slopes to x, high and low. */
export function softLimit(x: number, low: number, high: number) {
  const over = softplus(x - high);
  const under = softplus(low - x);
  return {
    value: x - over.value + under.value,
    dx: 1 - over.slope - under.slope,
    dHigh: over.slope,
    dLow: under.slope,
  };
}

/** The macro op-amp (pins −, +, out, V+, V−; one branch: the output current). */
export function createMacroOpampDevice(
  nodes: readonly number[],
  branches: readonly number[],
  stateOffset: number,
  model: MacroOpampModel = LM358_MODEL,
): Device {
  const [minus = 0, plus = 0, out = 0, vp = 0, vn = 0] = nodes; // −, +, out, V+, V−
  const [ko = 0] = branches;
  const tau = model.a0 / (2 * Math.PI * model.gbw);
  /**
   * The gain stage is not an unknown of its own: with backward Euler over the step being solved,
   * x = x_prev + Δ, Δ = (A₀·v_d − x_prev)/(1 + r), r = τ/h (r = 0 in DC) — an explicit function of
   * the input voltage, so the output equation uses v_d directly. (A separate unknown appeared in one
   * row only at a rail and could be lost to pivoting next to near-floating supply pins.)
   * Slew rate: Δ passes through S·tanh(Δ/S), S = SR·h — unchanged for small steps, never faster
   * than SR. Anti-windup: the state keeps the limited output, so a comparator leaves a rail at once.
   */
  let ratio = 0;
  let previous = 0;
  let slewStep = Number.POSITIVE_INFINITY;
  const gainOf = (vd: number) => {
    const linear = (model.a0 * vd - previous) / (1 + ratio);
    const slope = model.a0 / (1 + ratio);
    if (!Number.isFinite(slewStep)) return { x: previous + linear, slope };
    const t = Math.tanh(linear / slewStep);
    return { x: previous + slewStep * t, slope: (1 - t * t) * slope };
  };
  const setStep = (state: Float64Array, dt: number) => {
    ratio = tau / dt;
    slewStep = model.slewRate * dt;
    previous = state[stateOffset] as number;
  };

  /** Input, supply and the output branch: V_out − R_out·j − f(x(v_d), V+, V−) = 0. */
  const stampFixed = (ctx: MnaContext) => {
    ctx.conductance(plus, minus, 1 / model.rin);
    ctx.conductance(vp, vn, 1 / model.rsupply);
    const j = ctx.branch(ko);
    // j is the current sunk by the output: KCL row of out gets +j.
    ctx.matrix(ctx.node(out), j, 1);
    ctx.matrix(j, ctx.node(out), 1);
    ctx.matrix(j, j, -model.rout);
  };

  const output = (solution: Solution) => {
    const vd = solution.voltage(plus) - solution.voltage(minus);
    const high = solution.voltage(vp) - model.headroomHigh;
    const low = solution.voltage(vn) + model.headroomLow;
    const gain = gainOf(vd);
    return { vd, gain, f: softLimit(gain.x, low, high) };
  };

  return {
    stamp(ctx) {
      ratio = 0; // DC: the pole has settled
      slewStep = Number.POSITIVE_INFINITY;
      stampFixed(ctx);
    },
    stampTransient(ctx, state, dt) {
      setStep(state, dt);
      stampFixed(ctx);
    },
    stampNonlinear(ctx, guess) {
      const { vd, gain, f } = output(guess);
      const j = ctx.branch(ko);
      // ∂f/∂v_d = f_x·∂x/∂v_d; then −f linearised in V₊, V₋, V+ and V−.
      const gd = f.dx * gain.slope;
      ctx.matrix(j, ctx.node(plus), -gd);
      ctx.matrix(j, ctx.node(minus), gd);
      ctx.matrix(j, ctx.node(vp), -f.dHigh);
      ctx.matrix(j, ctx.node(vn), -f.dLow);
      ctx.rhs(j, f.value - gd * vd - f.dHigh * guess.voltage(vp) - f.dLow * guess.voltage(vn));
    },
    initialState(state) {
      state[stateOffset] = 0;
    },
    accept(solution: Solution, state: Float64Array, dt: number, _method: IntegrationMethod) {
      setStep(state, dt);
      // Anti-windup: x stays within WINDUP of the output limits. A hard clamp, so a value at the
      // clamp stays put, and outside the soft corner, so f(x) does not change where it acts.
      const { gain } = output(solution);
      const high = solution.voltage(vp) - model.headroomHigh + WINDUP;
      const low = solution.voltage(vn) + model.headroomLow - WINDUP;
      state[stateOffset] = high > low ? Math.min(Math.max(gain.x, low), high) : gain.x;
    },
    pinCurrents(solution) {
      const vd = solution.voltage(plus) - solution.voltage(minus);
      const iin = vd / model.rin;
      const supply = (solution.voltage(vp) - solution.voltage(vn)) / model.rsupply;
      // Into each pin, in the part's order −, +, out, V+, V−.
      return [-iin, iin, solution.branchCurrent(ko), supply, -supply];
    },
    report(solution): readonly Readout[] {
      const vd = solution.voltage(plus) - solution.voltage(minus);
      const vout = solution.voltage(out);
      return [
        { key: "vout", label: "Output voltage", quantity: "voltage", value: vout },
        { key: "vd", label: "V₊ − V₋", quantity: "voltage", value: vd },
        {
          key: "current",
          label: "Output current",
          quantity: "current",
          value: -solution.branchCurrent(ko),
        },
        {
          key: "supply",
          label: "Supply (V+ − V−)",
          quantity: "voltage",
          value: solution.voltage(vp) - solution.voltage(vn),
        },
      ];
    },
  };
}
