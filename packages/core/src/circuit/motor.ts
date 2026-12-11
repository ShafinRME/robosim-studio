/**
 * Permanent-magnet DC motor (ADR 019 §1).
 *
 * Electrical:  V = R·i + L·di/dt + k·ω
 * Mechanical:  J·dω/dt = k·i − T_c·sgn(ω) − T_load·sgn(ω) − b·ω
 *
 * The part is set up from datasheet values (rated voltage, no-load speed and current, stall current,
 * inductance, mechanical time constant): R = V/I_stall, k = (V − I₀·R)/ω₀, J = τ_m·k²/R. The no-load
 * friction torque k·I₀ is split half Coulomb (constant, so a motor needs a small voltage to start)
 * and half viscous (b·ω₀), as in measured small motors. The load torque always opposes the motion
 * (a brake or friction load); it never drives the shaft.
 *
 * DC (steady state): ω no longer changes, so the motor is a two-terminal piecewise-linear element in
 * its current i: stalled (|k·i| ≤ T) it is the winding resistance; turning, the back-EMF follows the
 * torque balance k·i = T + b·ω. Newton solves it like any non-linear part.
 *
 * Transient: the current is a branch unknown (as an inductor); the speed is a state integrated by
 * backward Euler: ω₁ = (J/h·ω₀ + k·i₁ − s·T)/(J/h + b) = α·i₁ + β, which is linear in i₁ and so is
 * folded into the branch equation of the step. Friction acts against the present motion (at rest,
 * against the drive of the last step) and can stop the shaft but never reverse it.
 */
import type { Device, IntegrationMethod, Readout } from "./component";
import type { Solution } from "./mna";
import { createWindingSnubber } from "./snubber";

/** Datasheet values of a DC motor (SI: V, rad/s, A, H, s). */
export interface MotorDatasheet {
  readonly ratedVoltage: number;
  readonly noLoadSpeed: number;
  readonly noLoadCurrent: number;
  readonly stallCurrent: number;
  readonly inductance: number;
  readonly mechanicalTimeConstant: number;
}

/** Physical parameters derived from the datasheet. */
export interface MotorModel {
  /** Winding resistance (Ω). */
  readonly r: number;
  /** Winding inductance (H). */
  readonly l: number;
  /** Back-EMF and torque constant (V·s/rad = N·m/A). */
  readonly k: number;
  /** Rotor inertia (kg·m²). */
  readonly j: number;
  /** Coulomb friction torque (N·m). */
  readonly tc: number;
  /** Viscous friction (N·m·s/rad). */
  readonly b: number;
}

/** The no-load current is kept below this share of the stall current (so k stays positive). */
export const MAX_NO_LOAD_SHARE = 0.9;

export function motorModel(sheet: MotorDatasheet): MotorModel {
  const r = sheet.ratedVoltage / sheet.stallCurrent;
  const i0 = Math.min(sheet.noLoadCurrent, MAX_NO_LOAD_SHARE * sheet.stallCurrent);
  const k = (sheet.ratedVoltage - i0 * r) / sheet.noLoadSpeed;
  const friction = k * i0;
  return {
    r,
    l: sheet.inductance,
    k,
    j: (sheet.mechanicalTimeConstant * k * k) / r,
    tc: friction / 2,
    b: friction / 2 / sheet.noLoadSpeed,
  };
}

/** Steady state at a constant voltage and load torque: current (A) and speed (rad/s). */
export function motorSteadyState(model: MotorModel, voltage: number, loadTorque = 0) {
  const { r, k, b } = model;
  const t = model.tc + loadTorque;
  if (Math.abs(voltage) * k <= r * t) return { current: voltage / r, speed: 0 };
  const s = Math.sign(voltage);
  const current = (voltage + (s * k * t) / b) / (r + (k * k) / b);
  return { current, speed: (voltage - r * current) / k };
}

/** Speed (rad/s) at a constant current in the steady state. */
function steadySpeed(model: MotorModel, current: number, loadTorque: number): number {
  const drive = model.k * Math.abs(current) - (model.tc + loadTorque);
  return drive <= 0 ? 0 : (Math.sign(current) * drive) / model.b;
}

/**
 * Pins: + (pin 1) and − (pin 2). Branches: the winding current (+ → −) and the winding snubber's
 * (ADR 019 §2). State: i, v_L, ω, then the snubber's two slots.
 */
export const MOTOR_STATE_SIZE = 5;
export const MOTOR_BRANCHES = 2;

export function createMotorDevice(
  model: MotorModel,
  loadTorque: number,
  nodes: readonly number[],
  branches: readonly number[],
  stateOffset: number,
): Device {
  const [a = 0, c = 0] = nodes;
  const [kb = 0, ks = 0] = branches;
  const snubber = createWindingSnubber(a, c, ks, stateOffset + 3, model.l);
  const { r, l, k, j, b } = model;
  const torque = model.tc + loadTorque;
  const I = stateOffset;
  const VL = stateOffset + 1;
  const W = stateOffset + 2;
  let dc = true;

  /** ω₁ = α·i₁ + β for a step of h from the state; `sense` = direction friction acts against. */
  const step = (state: Float64Array, h: number) => {
    const w0 = state[W] as number;
    const i0 = state[I] as number;
    const d = j / h + b;
    let sense = Math.sign(w0);
    if (sense === 0) {
      // At rest: it starts only if the drive beats the friction and load (static friction).
      if (Math.abs(k * i0) <= torque) return { alpha: 0, beta: 0, sense: 0 };
      sense = Math.sign(i0);
    }
    return { alpha: k / d, beta: ((j / h) * w0 - sense * torque) / d, sense };
  };

  const speedOf = (solution: Solution, state?: Float64Array) =>
    state ? (state[W] as number) : steadySpeed(model, solution.branchCurrent(kb), loadTorque);

  return {
    // Speed settles with τ = J·R/k² (the electrical braking); five of them is within 1 %.
    settlingTime: (5 * j * r) / (k * k),
    stamp(ctx) {
      dc = true;
      ctx.voltageSource(kb, a, c, 0); // V(+) − V(−) = v(i): the rest in stampNonlinear
      snubber.stamp(ctx);
    },
    stampNonlinear(ctx, guess) {
      if (!dc) return;
      // v(i) = R·i + k·ω(i), linearised at the guess: V(+) − V(−) − slope·i = v₀ − slope·i₀.
      const i = guess.branchCurrent(kb);
      const turning = k * Math.abs(i) > torque;
      const slope = turning ? r + (k * k) / b : r;
      const v = r * i + k * steadySpeed(model, i, loadTorque);
      const row = ctx.branch(kb);
      ctx.matrix(row, row, -slope);
      ctx.rhs(row, v - slope * i);
    },
    initialState(state) {
      state[I] = 0;
      state[VL] = 0;
      state[W] = 0; // a motor starts at rest
      snubber.initialState(state);
    },
    stampTransient(ctx, state, dt, method) {
      dc = false;
      snubber.stampTransient(ctx, state, dt, method);
      const iPrev = state[I] as number;
      const vPrev = state[VL] as number;
      const { alpha, beta } = step(state, dt);
      // BE:   V − (R + L/h + kα)·i  = −(L/h)·i₀ + kβ
      // Trap: V − (R + 2L/h + kα)·i = −(2L/h)·i₀ − v_L₀ + kβ
      const z = method === "be" ? l / dt : (2 * l) / dt;
      const history = method === "be" ? -z * iPrev : -z * iPrev - vPrev;
      ctx.voltageSource(kb, a, c, history + k * beta);
      ctx.matrix(ctx.branch(kb), ctx.branch(kb), -(r + z + k * alpha));
    },
    accept(solution: Solution, state: Float64Array, dt: number, method: IntegrationMethod) {
      snubber.accept(solution, state, dt, method);
      const current = solution.branchCurrent(kb);
      const { alpha, beta, sense } = step(state, dt);
      let w1 = alpha * current + beta;
      // Friction stops the shaft; it never turns it the other way (at rest α = β = 0).
      if (Math.sign(w1) === -sense) w1 = 0;
      state[I] = current;
      state[W] = w1;
      state[VL] = solution.voltage(a) - solution.voltage(c) - r * current - k * w1;
    },
    pinCurrents(solution) {
      // Into + and out of −: the winding and the snubber together.
      const total = solution.branchCurrent(kb) + snubber.current(solution);
      return [total, -total];
    },
    report(solution, state): readonly Readout[] {
      const voltage = solution.voltage(a) - solution.voltage(c);
      const current = solution.branchCurrent(kb);
      const speed = speedOf(solution, state);
      return [
        { key: "speed", label: "Speed", quantity: "speed", value: speed },
        { key: "current", label: "Current", quantity: "current", value: current },
        { key: "voltage", label: "Voltage", quantity: "voltage", value: voltage },
        { key: "backEmf", label: "Back-EMF", quantity: "voltage", value: k * speed },
        { key: "torque", label: "Motor torque", quantity: "torque", value: k * current },
        { key: "loadTorque", label: "Load torque", quantity: "torque", value: loadTorque },
        { key: "power", label: "Power", quantity: "power", value: voltage * current },
      ];
    },
  };
}
