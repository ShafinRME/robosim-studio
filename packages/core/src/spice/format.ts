/** SPICE text helpers (ADR 024 §3). */
import type { SpiceCard, SpiceContext } from "../circuit/component";
import { THERMAL_VOLTAGE, type JunctionModel } from "../circuit/junction";

/** A number as SPICE reads it: plain, up to 12 significant digits, no units. */
export function spiceNumber(x: number): string {
  if (!Number.isFinite(x)) throw new Error(`Not a finite number: ${x}`);
  if (x === 0) return "0";
  const text = Number(x.toPrecision(12)).toString();
  return text.replace("e+", "e");
}

/**
 * How far (in units of n·V_T) the breakdown branch's offset is moved, so that SPICE's "−1" term
 * (I = Is·(e^x − 1)) becomes negligible: Is·e^−30 ≈ 1e−13·Is.
 */
const BREAKDOWN_SHIFT = 30;

/**
 * The SPICE elements of a two-pin junction (diode, LED, Zener, body diode) between `anode` and
 * `cathode`, exactly as our model (ADR 013):
 * - forward: a SPICE diode, I + Is = Is·e^{(v − I·Rs)/nV_T}, the same equation;
 * - breakdown (when the model has one): its own branch from cathode to anode, a reverse diode with
 *   its own series resistance behind a voltage offset. A single SPICE diode with BV/IBV cannot hold
 *   a second series resistance, and its breakdown has a "−1" term ours does not.
 * `suffix` tells several junctions of one part apart ("_body").
 */
export function junctionSpice(
  ctx: Pick<SpiceContext, "element" | "internal">,
  anode: string,
  cathode: string,
  model: JunctionModel,
  suffix = "",
): SpiceCard {
  const f = model.forward;
  const element = ctx.element("D", suffix);
  const forwardModel = `D_${element.toUpperCase()}`;
  const lines = [`${element} ${anode} ${cathode} ${forwardModel}`];
  const models = [
    `.model ${forwardModel} D(IS=${spiceNumber(f.is)} N=${spiceNumber(f.n)} RS=${spiceNumber(f.rs)})`,
  ];
  const b = model.breakdown;
  if (b) {
    // Ours: I = Is·e^{(v_ka − V − I·Rs)/nV_T}. SPICE: I = Is'·(e^{(v_ka − V_off − I·Rs)/nV_T} − 1),
    // equal (to ~1e−13·Is) with V_off = V − k·nV_T and Is' = Is·e^{−k}.
    const a = b.n * THERMAL_VOLTAGE;
    const mid = ctx.internal(`bv${suffix}`);
    const reverse = ctx.element("D", `${suffix}_bv`);
    const reverseModel = `D_${reverse.toUpperCase()}`;
    lines.push(
      `${ctx.element("V", `${suffix}_bv`)} ${cathode} ${mid} DC ${spiceNumber(b.voltage - BREAKDOWN_SHIFT * a)}`,
      `${reverse} ${mid} ${anode} ${reverseModel}`,
    );
    models.push(
      `.model ${reverseModel} D(IS=${spiceNumber(b.is * Math.exp(-BREAKDOWN_SHIFT))} N=${spiceNumber(b.n)} RS=${spiceNumber(b.rs)})`,
    );
  }
  return { lines, models };
}
