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

/** Body diode of discrete parts: about 0.8 V at 100 mA. */
export const BODY_DIODE: JunctionModel = { forward: { is: 1e-14, n: 1, rs: 0.1 } };

/** The device of a three-pin MOSFET (pins in the order D, G, S). */
export function createMosfetDevice(nodes: readonly number[], model: MosfetModel): Device {
  const [d = 0, g = 0, s = 0] = nodes;
  const pins = [d, g, s];
  const at = (solution: Solution) => {
    const vd = solution.voltage(d);
    const vg = solution.voltage(g);
    const vs = solution.voltage(s);
    const channel = mosfetChannel(vg - vs, vd - vs, model);
    // Body diode: source → drain for N-channel, drain → source for P-channel.
    const vDiode = model.polarity * (vs - vd);
    const diode = junctionCurrent(vDiode, BODY_DIODE);
    // Current into the drain: the channel minus what the diode delivers to it.
    const id = channel.i - model.polarity * diode.i;
    return { vd, vg, vs, channel, diode, id };
  };
  return {
    stamp() {
      // Nothing linear: the whole MOSFET is in the Newton companion.
    },
    stampNonlinear(ctx: MnaContext, guess: Solution) {
      const { vd, vg, vs, channel, diode, id } = at(guess);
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
