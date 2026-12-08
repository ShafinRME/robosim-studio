/**
 * Bipolar junction transistor (ADR 018 §1): the Ebers–Moll transport model with the Early effect —
 * SPICE's Gummel–Poon model with only IS, BF, BR and VAF. Pins C, B, E.
 *
 *   I_CC = IS·(e^{V_BE/V_T} − 1)      I_EC = IS·(e^{V_BC/V_T} − 1)
 *   I_T  = (I_CC − I_EC)·(1 − V_BC/VAF)
 *   I_B  = I_CC/BF + I_EC/BR          I_C = I_T − I_EC/BR          I_E = −(I_C + I_B)
 *
 * A PNP is the NPN with every junction voltage and current reversed. Exponentials are limited above
 * 10 A of junction current (`limexp`), so Newton never meets an overflow; GMIN sits across both
 * junctions, as in SPICE.
 */
import type { Device, Readout } from "./component";
import { JUNCTION_GMIN, THERMAL_VOLTAGE } from "./junction";
import type { MnaContext, Solution } from "./mna";
import { stampLinearized } from "./nonlinear-stamp";

/** Junction current (A) above which exponentials continue as a straight line. */
export const LIMEXP_CURRENT = 10;

/** e^x up to `limit`, then the tangent line (Verilog-A limexp): value and derivative. */
export function limexp(x: number, limit: number): { value: number; slope: number } {
  if (x <= limit) {
    const value = Math.exp(x);
    return { value, slope: value };
  }
  const edge = Math.exp(limit);
  return { value: edge * (1 + x - limit), slope: edge };
}

export interface BjtModel {
  /** +1 for NPN, −1 for PNP. */
  readonly polarity: 1 | -1;
  /** Transport saturation current (A). */
  readonly is: number;
  /** Forward current gain (β, hFE). */
  readonly bf: number;
  /** Reverse current gain. */
  readonly br: number;
  /** Forward Early voltage (V); Infinity for none. */
  readonly vaf: number;
}

/** Terminal currents into the device (C, B, E) and their derivatives (S) at V_BE, V_BC. */
export interface BjtOperatingPoint {
  readonly ic: number;
  readonly ib: number;
  readonly ie: number;
  /** ∂I/∂V_BE and ∂I/∂V_BC of I_C and I_B (I_E follows from KCL). */
  readonly dIcDvbe: number;
  readonly dIcDvbc: number;
  readonly dIbDvbe: number;
  readonly dIbDvbc: number;
}

/** Smallest Early factor (1 − V_BC/VAF) used: a forward-biased collector never flips the current. */
const MIN_EARLY = 0.05;

/** Currents and slopes of `model` at V_BE, V_BC (pin voltages as wired, PNP included). */
export function bjtOperatingPoint(vbe: number, vbc: number, model: BjtModel): BjtOperatingPoint {
  const p = model.polarity;
  // Work in the NPN frame: forward voltages positive.
  const ube = p * vbe;
  const ubc = p * vbc;
  const vt = THERMAL_VOLTAGE;
  const limit = Math.log(LIMEXP_CURRENT / model.is);
  const be = limexp(ube / vt, limit);
  const bc = limexp(ubc / vt, limit);
  const icc = model.is * (be.value - 1);
  const iec = model.is * (bc.value - 1);
  const dIcc = (model.is * be.slope) / vt;
  const dIec = (model.is * bc.slope) / vt;

  const rawEarly = Number.isFinite(model.vaf) ? 1 - ubc / model.vaf : 1;
  const early = Math.max(rawEarly, MIN_EARLY);
  const dEarly = Number.isFinite(model.vaf) && rawEarly > MIN_EARLY ? -1 / model.vaf : 0;
  const it = (icc - iec) * early;
  const dItDube = dIcc * early;
  const dItDubc = -dIec * early + (icc - iec) * dEarly;

  const ib = icc / model.bf + iec / model.br + JUNCTION_GMIN * (ube + ubc);
  const ic = it - iec / model.br - JUNCTION_GMIN * ubc;
  // Back to the wired frame: currents × p; derivatives × p·p = 1.
  return {
    ic: p * ic,
    ib: p * ib,
    ie: -p * (ic + ib),
    dIcDvbe: dItDube,
    dIcDvbc: dItDubc - dIec / model.br - JUNCTION_GMIN,
    dIbDvbe: dIcc / model.bf + JUNCTION_GMIN,
    dIbDvbc: dIec / model.br + JUNCTION_GMIN,
  };
}

export type BjtRegion = "cut-off" | "active" | "saturation" | "reverse";

/** A junction counts as forward-biased above this (V), as in datasheets' V_BE(on). */
const ON_VOLTAGE = 0.5;

/** Operating region from the junction voltages (NPN frame by polarity). */
export function bjtRegion(vbe: number, vbc: number, polarity: 1 | -1): BjtRegion {
  const be = polarity * vbe >= ON_VOLTAGE;
  const bc = polarity * vbc >= ON_VOLTAGE;
  if (be && bc) return "saturation";
  if (be) return "active";
  if (bc) return "reverse";
  return "cut-off";
}

/** The device of a three-pin transistor (pins in the order C, B, E). */
export function createBjtDevice(nodes: readonly number[], model: BjtModel): Device {
  const [c = 0, b = 0, e = 0] = nodes;
  const pins = [c, b, e];
  const at = (solution: Solution) => {
    const vc = solution.voltage(c);
    const vb = solution.voltage(b);
    const ve = solution.voltage(e);
    return { vc, vb, ve, op: bjtOperatingPoint(vb - ve, vb - vc, model) };
  };
  return {
    stamp() {
      // Nothing linear: the whole transistor is in the Newton companion.
    },
    stampNonlinear(ctx: MnaContext, guess: Solution) {
      const { vc, vb, ve, op } = at(guess);
      // V_BE = V_B − V_E, V_BC = V_B − V_C: ∂/∂V_C = −∂/∂V_BC, ∂/∂V_B = both, ∂/∂V_E = −∂/∂V_BE.
      const row = (dVbe: number, dVbc: number) => [-dVbc, dVbe + dVbc, -dVbe];
      const icRow = row(op.dIcDvbe, op.dIcDvbc);
      const ibRow = row(op.dIbDvbe, op.dIbDvbc);
      const ieRow = icRow.map((g, m) => -(g + (ibRow[m] as number)));
      stampLinearized(ctx, pins, [vc, vb, ve], [op.ic, op.ib, op.ie], [icRow, ibRow, ieRow]);
    },
    pinCurrents(solution) {
      const { op } = at(solution);
      return [op.ic, op.ib, op.ie];
    },
    report(solution): readonly Readout[] {
      const { vc, vb, ve, op } = at(solution);
      const vce = vc - ve;
      const vbe = vb - ve;
      const readouts: Readout[] = [
        { key: "current", label: "Collector current", quantity: "current", value: op.ic },
        { key: "ib", label: "Base current", quantity: "current", value: op.ib },
        { key: "vbe", label: "V_BE", quantity: "voltage", value: vbe },
        { key: "vce", label: "V_CE", quantity: "voltage", value: vce },
        { key: "power", label: "Power", quantity: "power", value: vce * op.ic + vbe * op.ib },
      ];
      if (Math.abs(op.ib) > 1e-12) {
        readouts.push({ key: "beta", label: "I_C / I_B", quantity: "ratio", value: op.ic / op.ib });
      }
      return readouts;
    },
  };
}
