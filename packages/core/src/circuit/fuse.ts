/**
 * Fuse (ADR 020 §3): a small resistance that melts.
 *
 * Heat as a first-order thermal model of the fuse wire: τ·dθ/dt = (i/I_n)² − θ, so θ is the
 * square of the current it has been carrying, in units of its rated current. It melts at
 * θ = M = 1.5² — a fuse carries 1.5× its rating for good (IEC 60127 holds 1.5 I_n for an hour) and
 * blows above that. For a short pulse θ ≈ (i/I_n)²·t/τ, so its melting I²t is M·τ·I_n²; the time
 * constant comes from the datasheet's I²t: fast (F) 0.5 A²s and slow (T) 3 A²s per A² of rating
 * (a 1 A fast fuse blows in about 5 ms at 10 A and 0.2 s at 2 A).
 *
 * Run: θ and "blown" are state. The melting moment is predicted from the present current and
 * offered as a breakpoint, so the run lands on it and restarts its integration there; a blown fuse
 * is open (1 GΩ) until Run starts again. DC: a closed resistance; too much current warns.
 */
import type { Device, IntegrationMethod, Readout } from "./component";
import type { MnaContext, Solution } from "./mna";

export type FuseSpeed = "fast" | "slow";

/** θ at which the wire melts: (1.5 I_n)². */
export const FUSE_MELT = 2.25;
/** Melting I²t per A² of rating (s). */
export const FUSE_I2T: Readonly<Record<FuseSpeed, number>> = { fast: 0.5, slow: 3 };
/** Cold resistance × rated current (Ω·A): a 1 A fuse has 0.1 Ω. */
export const FUSE_RESISTANCE_AMPS = 0.1;
/** A blown fuse (S): 1 GΩ. */
const OPEN = 1e-9;

const HEAT = 0;
const BLOWN = 1;

export function createFuseDevice(
  nodes: readonly number[],
  stateOffset: number,
  rated: number,
  speed: FuseSpeed,
): Device {
  const [a = 0, b = 0] = nodes;
  const closed = rated / FUSE_RESISTANCE_AMPS;
  const tau = FUSE_I2T[speed] / FUSE_MELT;
  const heat = stateOffset + HEAT;
  const blown = stateOffset + BLOWN;
  /** Run: end time of the step being stamped (accept follows for the same step). */
  let stepEnd = 0;
  /** Run: when the wire melts at the present current; Infinity when it never does. */
  let meltAt = Number.POSITIVE_INFINITY;

  const conductance = (state?: Float64Array) => (state?.[blown] === 1 ? OPEN : closed);
  const currentOf = (solution: Solution, state?: Float64Array) =>
    (solution.voltage(a) - solution.voltage(b)) * conductance(state);

  return {
    stamp(ctx: MnaContext) {
      ctx.conductance(a, b, closed);
    },
    stampTransient(ctx, state, _dt, _method, time) {
      stepEnd = time;
      ctx.conductance(a, b, conductance(state));
    },
    nextBreakpoint(time) {
      return meltAt > time ? meltAt : Number.POSITIVE_INFINITY;
    },
    initialState(state) {
      state[heat] = 0;
      state[blown] = 0;
      meltAt = Number.POSITIVE_INFINITY;
    },
    accept(solution: Solution, state: Float64Array, dt: number, _method: IntegrationMethod) {
      if (state[blown] === 1) {
        meltAt = Number.POSITIVE_INFINITY;
        return;
      }
      const ratio = currentOf(solution, state) / rated;
      const target = ratio * ratio;
      // Exact for a current held over the step.
      const next = target + ((state[heat] as number) - target) * Math.exp(-dt / tau);
      if (next >= FUSE_MELT * (1 - 1e-9)) {
        state[heat] = FUSE_MELT;
        state[blown] = 1;
        meltAt = Number.POSITIVE_INFINITY;
        return;
      }
      state[heat] = next;
      meltAt =
        target > FUSE_MELT
          ? stepEnd + tau * Math.log((target - next) / (target - FUSE_MELT))
          : Number.POSITIVE_INFINITY;
    },
    pinCurrents(solution, state) {
      const i = currentOf(solution, state);
      return [i, -i];
    },
    report(solution: Solution, state?: Float64Array): readonly Readout[] {
      const i = currentOf(solution, state);
      const v = solution.voltage(a) - solution.voltage(b);
      // DC: the heat it settles at; Run: the heat it has now.
      const theta = state ? (state[heat] as number) : (i / rated) ** 2;
      return [
        { key: "current", label: "Current", quantity: "current", value: i },
        { key: "voltage", label: "Voltage across", quantity: "voltage", value: v },
        { key: "power", label: "Power", quantity: "power", value: v * i },
        { key: "load", label: "Load (of rating)", quantity: "percent", value: Math.abs(i) / rated },
        {
          key: "heat",
          label: "Heat (100 % melts)",
          quantity: "percent",
          value: Math.min(theta / FUSE_MELT, 1),
        },
        {
          key: "blown",
          label: "Blown (1 = yes)",
          quantity: "ratio",
          value: state?.[blown] === 1 ? 1 : 0,
        },
      ];
    },
  };
}
