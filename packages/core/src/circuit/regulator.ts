/**
 * Linear voltage regulators (ADR 020 §2): a behavioural three-pin model (IN, GND, OUT).
 *
 * Pass current IN → OUT:  I = sp(softmin(m, I_lim)),  m = softmin(I_reg, I_head)
 *   I_reg  = g·(V(GND) + V_set − V(OUT))      regulation: error amplifier, output conductance g
 *   I_head = (V(IN) − V_do − V(OUT))/r_do     dropout: the pass element needs V_do, then r_do
 *   sp     = softplus 10 mA wide: never negative (a linear regulator only sources), no corner.
 * V_set = rated output + the softplus offset at the no-load current, so unloaded the output is
 * exactly the rated voltage. Ground current: I_q·tanh(V(IN, GND)/0.5 V) from IN, plus an internal
 * feedback resistor OUT → GND taking 1 mA at the rated output.
 */
import type { Device, Readout } from "./component";
import type { MnaContext, Solution } from "./mna";
import { stampLinearized } from "./nonlinear-stamp";

export interface RegulatorModel {
  /** Rated output voltage, OUT − GND (V). */
  readonly output: number;
  /** Least IN − OUT the pass element needs (V), and its resistance beyond that (Ω). */
  readonly dropout: number;
  readonly dropoutResistance: number;
  /** Most current the output gives (A): the internal current limit. */
  readonly currentLimit: number;
  /** Quiescent current IN → GND (A), not counting the feedback divider. */
  readonly quiescent: number;
}

export const REGULATOR_7805: RegulatorModel = {
  output: 5,
  dropout: 1.7,
  dropoutResistance: 0.3,
  currentLimit: 2.2,
  quiescent: 0.004,
};

export const REGULATOR_AMS1117_33: RegulatorModel = {
  output: 3.3,
  dropout: 0.95,
  dropoutResistance: 0.19,
  currentLimit: 1.1,
  quiescent: 0.004,
};

/** Output conductance of the regulation loop (S): 10 mΩ, 10 mV less at 1 A. */
export const REGULATOR_CONDUCTANCE = 100;
/**
 * Width of the soft corners, in current (A): 0.1 mV of output in regulation, 3 mV or less of
 * headroom in dropout. Both demands are currents, so neither corner is widened by a scale.
 */
const WIDTH = 0.01;
/** Current of the internal feedback divider at the rated output (A). */
const FEEDBACK_CURRENT = 0.001;
/** Input voltage over which the quiescent current turns on (V). */
const QUIESCENT_KNEE = 0.5;

/** softplus of width WIDTH (overflow-safe) and its slope. */
function softplus(z: number): { value: number; slope: number } {
  const t = z / WIDTH;
  if (t > 0) {
    const e = Math.exp(-t);
    return { value: z + WIDTH * Math.log1p(e), slope: 1 / (1 + e) };
  }
  const e = Math.exp(t);
  return { value: WIDTH * Math.log1p(e), slope: e / (1 + e) };
}

/** The pass current and its derivatives to V(IN), V(GND), V(OUT). */
export function passCurrent(model: RegulatorModel, vin: number, vgnd: number, vout: number) {
  const g = REGULATOR_CONDUCTANCE;
  const gDo = 1 / model.dropoutResistance;
  // Unloaded, sp(m) = I_fb: shift the set point by that m so the output is exactly rated.
  const offset = (WIDTH * Math.log(Math.expm1(FEEDBACK_CURRENT / WIDTH))) / g;
  // The two currents the pass element is asked for (A): by the error amplifier, and the most the
  // input allows (dropout).
  const demand = g * (vgnd + model.output + offset - vout);
  const allowed = gDo * (vin - model.dropout - vout);
  // softmin(a, b) = a − sp(a − b), then never negative.
  const corner = softplus(demand - allowed);
  const m = demand - corner.value;
  const dmDemand = 1 - corner.slope;
  const dmAllowed = corner.slope;
  // The internal current limit: softmin(m, I_lim), as sharp as the other corners.
  const limit = softplus(m - model.currentLimit);
  const positive = softplus(m - limit.value);
  const current = positive.value;
  const dI_dm = positive.slope * (1 - limit.slope);
  return {
    current,
    dIn: dI_dm * dmAllowed * gDo,
    dGnd: dI_dm * dmDemand * g,
    dOut: -dI_dm * (dmDemand * g + dmAllowed * gDo),
  };
}

/** Largest and smallest change of OUT − GND between Newton iterations (V). */
const MAX_STEP = 2;
const MIN_STEP = 0.02;
/** Above this OUT − GND (V) the step limit grows with the voltage. */
const FAR = 50;

/**
 * Limits a voltage the regulator is linearised at (OUT − GND, IN − GND) (as SPICE limits a junction): far from
 * the set point its current is flat — zero above it, the current limit below — and plain Newton
 * throws the output between the two. Each change is at most `step`; the step halves whenever the
 * direction turns back and grows again while it keeps going, so the iterations close in.
 */
export function createOutputLimiter() {
  let last: number | null = null;
  let lastDelta = 0;
  let step = MAX_STEP;
  return (next: number): number => {
    if (last === null) {
      last = next;
      return next;
    }
    const delta = next - last;
    if (delta * lastDelta < 0) step = Math.max(step / 2, MIN_STEP);
    else step = Math.min(step * 1.5, MAX_STEP);
    // Far from any regulator's range (an output pulled to hundreds of volts) the step grows with
    // the voltage, so a huge one is reached in a few iterations.
    const allowed = Math.max(step, (Math.abs(last) - FAR) / 2);
    const limited = Math.abs(delta) > allowed ? last + Math.sign(delta) * allowed : next;
    lastDelta = limited - last;
    last = limited;
    return limited;
  };
}

function quiescentOf(model: RegulatorModel, vin: number, vgnd: number) {
  const t = Math.tanh((vin - vgnd) / QUIESCENT_KNEE);
  return { current: model.quiescent * t, slope: (model.quiescent * (1 - t * t)) / QUIESCENT_KNEE };
}

/** Regulator device; pins in the part's order IN, GND, OUT. */
export function createRegulatorDevice(model: RegulatorModel, nodes: readonly number[]): Device {
  const [nin = 0, ngnd = 0, nout = 0] = nodes;
  const gFeedback = FEEDBACK_CURRENT / model.output;
  const limitOutput = createOutputLimiter();
  const limitInput = createOutputLimiter();
  const stampFixed = (ctx: MnaContext) => {
    ctx.conductance(nout, ngnd, gFeedback);
  };
  const currents = (solution: Solution) => {
    const vin = solution.voltage(nin);
    const vgnd = solution.voltage(ngnd);
    const vout = solution.voltage(nout);
    const pass = passCurrent(model, vin, vgnd, vout).current;
    const q = quiescentOf(model, vin, vgnd).current;
    const feedback = (vout - vgnd) * gFeedback;
    return { vin, vgnd, vout, pass, q, feedback };
  };
  return {
    stamp: stampFixed,
    stampTransient: stampFixed,
    stampNonlinear(ctx, guess) {
      // Both controlling voltages are limited: a regulator fed by another one sees that one's
      // output, which may be thrown just as far.
      const vgnd = guess.voltage(ngnd);
      const rawOut = guess.voltage(nout) - vgnd;
      const rawIn = guess.voltage(nin) - vgnd;
      const limitedOut = limitOutput(rawOut);
      const limitedIn = limitInput(rawIn);
      if (limitedOut !== rawOut || limitedIn !== rawIn) ctx.notConverged?.();
      const vout = vgnd + limitedOut;
      const vin = vgnd + limitedIn;
      const p = passCurrent(model, vin, vgnd, vout);
      const q = quiescentOf(model, vin, vgnd);
      // Into IN: pass + quiescent; into GND: −quiescent; into OUT: −pass.
      stampLinearized(
        ctx,
        [nin, ngnd, nout],
        [vin, vgnd, vout],
        [p.current + q.current, -q.current, -p.current],
        [
          [p.dIn + q.slope, p.dGnd - q.slope, p.dOut],
          [-q.slope, q.slope, 0],
          [-p.dIn, -p.dGnd, -p.dOut],
        ],
      );
    },
    pinCurrents(solution) {
      const c = currents(solution);
      return [c.pass + c.q, -c.q - c.feedback, c.feedback - c.pass];
    },
    report(solution): readonly Readout[] {
      const c = currents(solution);
      const output = c.pass - c.feedback;
      return [
        { key: "voltage", label: "Input (IN − GND)", quantity: "voltage", value: c.vin - c.vgnd },
        { key: "vout", label: "Output (OUT − GND)", quantity: "voltage", value: c.vout - c.vgnd },
        { key: "current", label: "Output current", quantity: "current", value: output },
        {
          key: "ground",
          label: "Ground current",
          quantity: "current",
          value: c.q + c.feedback,
        },
        {
          key: "headroom",
          label: "IN − OUT",
          quantity: "voltage",
          value: c.vin - c.vout,
        },
        {
          key: "power",
          label: "Heat (power lost)",
          quantity: "power",
          value:
            (c.vin - c.vout) * c.pass + (c.vin - c.vgnd) * c.q + (c.vout - c.vgnd) * c.feedback,
        },
      ];
    },
  };
}
