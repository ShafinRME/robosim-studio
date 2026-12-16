/**
 * PN-junction model (ADR 013 §2): diode, Zener and LED share it.
 *
 * Shockley's law with a series resistance, solved exactly with the Lambert W function:
 *   I + Is = Is·exp((V − I·Rs) / nVt)  ⇒  I = (nVt / Rs)·W((Is·Rs / nVt)·e^((V + Is·Rs) / nVt)) − Is
 * W is evaluated in log form, so no exponential ever overflows: far in forward bias the current
 * grows like (V − knee) / Rs, as a real diode's bulk resistance makes it, and is always finite.
 * The slope dI/dV = (1/Rs)·W / (1 + W) is never above 1/Rs, which keeps Newton steps well-behaved.
 * Reverse breakdown (Zener) is a second branch of the same form. GMIN (1e-12 S) sits across the
 * junction, as in SPICE.
 */
import type { Device, Readout } from "./component";
import type { MnaContext, Solution } from "./mna";

/** Boltzmann constant × 300.15 K / electron charge (27 °C, SPICE's default temperature). */
export const THERMAL_VOLTAGE = (1.380649e-23 * 300.15) / 1.602176634e-19;
/** Conductance across every junction (S), as SPICE's GMIN. */
export const JUNCTION_GMIN = 1e-12;

/**
 * W(e^t) for any real t (the principal branch at e^t): solves w + ln w = t in log form, so t may be
 * far beyond what exp() can hold (t = 10 000 is fine).
 */
export function lambertWOfExp(t: number): number {
  if (!Number.isFinite(t)) throw new RangeError("argument must be finite");
  if (t < -700) return Math.exp(t); // W(z) ≈ z for tiny z (may underflow to 0)
  // Newton on g(u) = e^u + u − t (u = ln w): convex and increasing, so it converges from anywhere.
  let u = t > 1 ? Math.log(t) : t - 0.5;
  for (let k = 0; k < 60; k++) {
    const eu = Math.exp(u);
    const step = (eu + u - t) / (eu + 1);
    u -= step;
    if (Math.abs(step) <= 1e-15 * (1 + Math.abs(u))) break;
  }
  return Math.exp(u);
}

/** Exponential branch with series resistance: current and slope at voltage `v`. */
export interface ExponentialBranch {
  /** Saturation current (A). */
  readonly is: number;
  /** Emission coefficient (ideality factor). */
  readonly n: number;
  /** Series resistance (Ω), > 0. */
  readonly rs: number;
}

/** I(v) and dI/dv of I + Is = Is·exp((v − I·Rs)/nVt) (forward branch). */
export function forwardCurrent(v: number, b: ExponentialBranch): { i: number; g: number } {
  const a = b.n * THERMAL_VOLTAGE;
  const w = lambertWOfExp(Math.log((b.is * b.rs) / a) + (v + b.is * b.rs) / a);
  return { i: (a / b.rs) * w - b.is, g: w / (1 + w) / b.rs };
}

/** I(u) and dI/du of I = Is·exp((u − I·Rs)/nVt) (breakdown branch, no "−1"). */
function breakdownCurrent(u: number, b: ExponentialBranch): { i: number; g: number } {
  const a = b.n * THERMAL_VOLTAGE;
  const w = lambertWOfExp(Math.log((b.is * b.rs) / a) + u / a);
  return { i: (a / b.rs) * w, g: w / (1 + w) / b.rs };
}

export interface JunctionModel {
  readonly forward: ExponentialBranch;
  /** Reverse breakdown: the current reaches `breakdown.is` at −`voltage` (minus its own drop). */
  readonly breakdown?: ExponentialBranch & { readonly voltage: number };
}

/** Total junction current (anode → cathode) and slope at `v` = V(anode) − V(cathode). */
export function junctionCurrent(v: number, model: JunctionModel): { i: number; g: number } {
  const forward = forwardCurrent(v, model.forward);
  let i = forward.i + JUNCTION_GMIN * v;
  let g = forward.g + JUNCTION_GMIN;
  if (model.breakdown) {
    const reverse = breakdownCurrent(-v - model.breakdown.voltage, model.breakdown);
    i -= reverse.i;
    g += reverse.g;
  }
  return { i, g };
}

/**
 * The device of a two-pin junction part (pins: anode, cathode). `extra` adds part-specific
 * readouts (LED brightness) from the current.
 */
export function createJunctionDevice(
  nodes: readonly number[],
  model: JunctionModel,
  extra: (current: number) => readonly Readout[] = () => [],
): Device {
  const [anode = 0, cathode = 0] = nodes;
  const voltageAt = (solution: Solution) => solution.voltage(anode) - solution.voltage(cathode);
  return {
    stamp() {
      // Nothing linear: everything is in the Newton companion below.
    },
    stampNonlinear(ctx: MnaContext, guess: Solution) {
      const v0 = voltageAt(guess);
      const { i, g } = junctionCurrent(v0, model);
      // Companion model: I(v) ≈ i + g·(v − v0) = g·v + (i − g·v0).
      ctx.conductance(anode, cathode, g);
      ctx.current(anode, cathode, i - g * v0);
    },
    report(solution) {
      const voltage = voltageAt(solution);
      const { i } = junctionCurrent(voltage, model);
      return [
        { key: "voltage", label: "Voltage", quantity: "voltage", value: voltage },
        { key: "current", label: "Current", quantity: "current", value: i },
        { key: "power", label: "Power", quantity: "power", value: voltage * i },
        ...extra(i),
      ];
    },
  };
}
