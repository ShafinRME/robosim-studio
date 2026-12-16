/**
 * Enhancement MOSFET (ADR 018 §2): Shichman–Hodges (SPICE level 1) with channel-length modulation,
 * plus the body diode of a discrete power MOSFET. Pins D, G, S; the gate draws no current.
 *
 * With V_ov = V_GS − V_th (N-channel frame):
 *   cut-off   V_ov ≤ 0:          I_D = 0
 *   triode    V_DS < V_ov:       I_D = K·(V_ov·V_DS − V_DS²/2)·(1 + λV_DS)
 *   saturated V_DS ≥ V_ov:       I_D = (K/2)·V_ov²·(1 + λV_DS)
 * When V_DS < 0 drain and source swap roles. A P-channel part is the same with every voltage and
 * current reversed (V_th given as a magnitude).
 */
import type { Device, Readout } from "./component";
import { JUNCTION_GMIN, junctionCurrent, type JunctionModel } from "./junction";
import type { MnaContext, Solution } from "./mna";
import { stampLinearized } from "./nonlinear-stamp";

export interface MosfetModel {
  /** +1 N-channel, −1 P-channel. */
  readonly polarity: 1 | -1;
  /** Threshold voltage magnitude (V). */
  readonly vth: number;
  /** Transconductance parameter K = µCox·W/L (A/V²). */
  readonly k: number;
  /** Channel-length modulation (1/V). */
  readonly lambda: number;
  /**
   * Drain–source breakdown voltage magnitude V_DSS (V): beyond it the body diode avalanches, as a
   * real MOSFET clamps an inductive spike when there is no flyback diode. None when omitted.
   */
  readonly vdss?: number;
}

/** Drain current (into the drain, device frame) and its slopes in normal mode (V_DS ≥ 0). */
function forward(ugs: number, uds: number, m: MosfetModel) {
  const vov = ugs - m.vth;
  if (vov <= 0) return { i: 0, gGs: 0, gDs: 0 };
  const clm = 1 + m.lambda * uds;
  if (uds < vov) {
    const core = vov * uds - (uds * uds) / 2;
    return {
      i: m.k * core * clm,
      gGs: m.k * uds * clm,
      gDs: m.k * (vov - uds) * clm + m.k * core * m.lambda,
    };
  }
  return {
    i: (m.k / 2) * vov * vov * clm,
    gGs: m.k * vov * clm,
    gDs: (m.k / 2) * vov * vov * m.lambda,
  };
}

/** Channel current into the drain (wired frame) and ∂/∂V_GS, ∂/∂V_DS. */
export function mosfetChannel(vgs: number, vds: number, m: MosfetModel) {
  const p = m.polarity;
  const ugs = p * vgs;
  const uds = p * vds;
  let i: number;
  let gGs: number;
  let gDs: number;
  if (uds >= 0) {
    ({ i, gGs, gDs } = forward(ugs, uds, m));
  } else {
    // Reverse: the drain acts as the source. I(ugs, uds) = −f(ugs − uds, −uds).
    const r = forward(ugs - uds, -uds, m);
    i = -r.i;
    gGs = -r.gGs;
    gDs = r.gGs + r.gDs;
  }
  // GMIN drain–source, as SPICE: the channel is never a perfect open circuit.
  return { i: p * i + JUNCTION_GMIN * vds, gGs, gDs: gDs + JUNCTION_GMIN };
}

export type MosfetRegion = "cut-off" | "triode" | "saturation";

export function mosfetRegion(vgs: number, vds: number, m: MosfetModel): MosfetRegion {
  let ugs = m.polarity * vgs;
  let uds = m.polarity * vds;
  if (uds < 0) {
    // Reverse mode: the drain acts as the source.
    ugs -= uds;
    uds = -uds;
  }
  const vov = ugs - m.vth;
  if (vov <= 0) return "cut-off";
  return uds < vov ? "triode" : "saturation";
}

/**
 * SPICE's FET gate-voltage limiting (DEVfetlim): how far V_GS (device frame) may move in one Newton
 * iteration, smaller near the threshold `vto` where the channel switches on.
 */
export function limitGateVoltage(next: number, previous: number, vto: number): number {
  const high = Math.abs(2 * (previous - vto)) + 2;
  const low = Math.abs(previous - vto) + 1;
  const fullyOn = vto + 3.5;
  const delta = next - previous;
  if (previous >= vto) {
    if (previous >= fullyOn) {
      if (delta <= 0) {
        if (next >= fullyOn) return -delta > low ? previous - low : next;
        return Math.max(next, vto + 2);
      }
      return delta >= high ? previous + high : next;
    }
    return delta <= 0 ? Math.max(next, vto - 0.5) : Math.min(next, vto + 4);
  }
  if (delta <= 0) return -delta > high ? previous - high : next;
  const edge = vto + 0.5;
  if (next <= edge) return delta > low ? previous + low : next;
  return edge;
}

/** SPICE's drain–source limiting (DEVlimvds): V_DS (device frame) grows at most ×3 + 2 V a step. */
export function limitDrainVoltage(next: number, previous: number): number {
  if (previous >= 3.5) {
    if (next > previous) return Math.min(next, 3 * previous + 2);
    return next < 3.5 ? Math.max(next, 2) : next;
  }
  return next > previous ? Math.min(next, 4) : Math.max(next, -0.5);
}

/** Body diode of discrete parts: about 0.8 V at 100 mA (no avalanche). */
export const BODY_DIODE: JunctionModel = { forward: { is: 1e-14, n: 1, rs: 0.1 } };

/** Avalanche: 1 mA at V_DSS (the datasheet's test current), then about 1 Ω more per ampere. */
const AVALANCHE_CURRENT = 1e-3;
const AVALANCHE_RESISTANCE = 1;

/** The body diode of a MOSFET, with its avalanche at V_DSS when one is given. */
export function bodyDiode(vdss?: number): JunctionModel {
  if (vdss === undefined) return BODY_DIODE;
  return {
    ...BODY_DIODE,
    breakdown: {
      is: AVALANCHE_CURRENT,
      n: 1,
      rs: AVALANCHE_RESISTANCE,
      voltage: vdss - AVALANCHE_CURRENT * AVALANCHE_RESISTANCE,
    },
  };
}

/** The device of a three-pin MOSFET (pins in the order D, G, S). */
export function createMosfetDevice(nodes: readonly number[], model: MosfetModel): Device {
  const [d = 0, g = 0, s = 0] = nodes;
  const pins = [d, g, s];
  const p = model.polarity;
  const body = bodyDiode(model.vdss);
  /** The device-frame V_GS and V_DS this device was last linearised at (Newton limiting). */
  let last: { ugs: number; uds: number } | null = null;
  const at = (solution: Solution) =>
    currentsAt(solution.voltage(d), solution.voltage(g), solution.voltage(s));
  const currentsAt = (vd: number, vg: number, vs: number) => {
    const channel = mosfetChannel(vg - vs, vd - vs, model);
    // Body diode: source → drain for N-channel, drain → source for P-channel.
    const vDiode = model.polarity * (vs - vd);
    const diode = junctionCurrent(vDiode, body);
    // Current into the drain: the channel minus what the diode delivers to it.
    const id = channel.i - model.polarity * diode.i;
    return { vd, vg, vs, channel, diode, id };
  };
  return {
    stamp() {
      // Nothing linear: the whole MOSFET is in the Newton companion.
    },
    stampNonlinear(ctx: MnaContext, guess: Solution) {
      // Linearise at a limited point (as SPICE): an inductor or a current source on the drain
      // would otherwise throw V_DS hundreds of volts between iterations and Newton would cycle
      // between cut-off, saturation and triode without settling.
      const vs0 = guess.voltage(s);
      let ugs = p * (guess.voltage(g) - vs0);
      let uds = p * (guess.voltage(d) - vs0);
      if (last) {
        if (last.uds >= 0) {
          ugs = limitGateVoltage(ugs, last.ugs, model.vth);
          uds = limitDrainVoltage(uds, last.uds);
        } else {
          // Reverse mode: the drain acts as the source, so V_GD and −V_DS are limited.
          const ugd = limitGateVoltage(ugs - uds, last.ugs - last.uds, model.vth);
          uds = -limitDrainVoltage(-uds, -last.uds);
          ugs = ugd + uds;
        }
      }
      const rawGs = p * (guess.voltage(g) - vs0);
      const rawDs = p * (guess.voltage(d) - vs0);
      if (ugs !== rawGs || uds !== rawDs) ctx.notConverged?.();
      last = { ugs, uds };
      const { vd, vg, vs, channel, diode, id } = currentsAt(vs0 + p * uds, vs0 + p * ugs, vs0);
      // ∂I_D/∂V_D, ∂V_G, ∂V_S: channel (V_GS = V_G − V_S, V_DS = V_D − V_S) plus the diode,
      // whose voltage is p·(V_S − V_D) and whose current enters the drain as −p·i.
      const dD = channel.gDs + diode.g;
      const dG = channel.gGs;
      const dS = -(channel.gGs + channel.gDs) - diode.g;
      const drain = [dD, dG, dS];
      const gate = [0, 0, 0];
      const source = drain.map((x) => -x);
      stampLinearized(ctx, pins, [vd, vg, vs], [id, 0, -id], [drain, gate, source]);
    },
    pinCurrents(solution) {
      const { id } = at(solution);
      return [id, 0, -id];
    },
    report(solution): readonly Readout[] {
      const { vd, vg, vs, id } = at(solution);
      return [
        { key: "current", label: "Drain current", quantity: "current", value: id },
        { key: "vgs", label: "V_GS", quantity: "voltage", value: vg - vs },
        { key: "vds", label: "V_DS", quantity: "voltage", value: vd - vs },
        { key: "power", label: "Power", quantity: "power", value: (vd - vs) * id },
      ];
    },
  };
}
