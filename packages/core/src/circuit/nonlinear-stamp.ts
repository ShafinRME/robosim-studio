/**
 * Newton companion stamp of a multi-pin non-linear device (ADR 018): given the current flowing INTO
 * the device at each pin and its derivatives with respect to every pin voltage at the present guess,
 * stamps the linearisation I_k(V) ≈ I_k0 + Σ_m J_km·(V_m − V_m0) into the MNA system.
 * Shared by transistors and op-amps; diodes keep their own two-pin form (ADR 013).
 */
import type { MnaContext } from "./mna";

/**
 * @param nodes node of each pin
 * @param voltages pin voltages at the guess (same order)
 * @param currents current into the device at each pin at the guess (A)
 * @param jacobian jacobian[k][m] = ∂I_k/∂V_m (S)
 */
export function stampLinearized(
  ctx: MnaContext,
  nodes: readonly number[],
  voltages: readonly number[],
  currents: readonly number[],
  jacobian: readonly (readonly number[])[],
): void {
  for (let k = 0; k < nodes.length; k++) {
    const row = ctx.node(nodes[k] as number);
    const derivatives = jacobian[k] as readonly number[];
    let offset = currents[k] as number;
    for (let m = 0; m < nodes.length; m++) {
      const g = derivatives[m] as number;
      if (g === 0) continue;
      ctx.matrix(row, ctx.node(nodes[m] as number), g);
      offset -= g * (voltages[m] as number);
    }
    // KCL row k: Σ (currents leaving the node into devices) = injected; the constant part moves right.
    ctx.rhs(row, -offset);
  }
}
