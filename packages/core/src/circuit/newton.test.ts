import { describe, expect, it } from "vitest";
import { MAX_TOTAL_ITERATIONS, solveNewton, type NewtonSystem } from "./newton";

/**
 * One node with a current source c from ground into it and a non-linear element to ground whose
 * current is i(v). Solution: i(v) = c.
 */
function oneNode(c: number, i: (v: number) => number, g: (v: number) => number): NewtonSystem {
  return {
    nodeCount: 2,
    branchCount: 0,
    hasNonlinear: true,
    stampLinear(ctx) {
      ctx.current(0, 1, c);
    },
    stampNonlinear(ctx, guess) {
      const v = guess.voltage(1);
      ctx.conductance(1, 0, g(v));
      ctx.current(1, 0, i(v) - g(v) * v);
    },
  };
}

describe("solveNewton", () => {
  it("solves a linear circuit in one step", () => {
    const result = solveNewton({
      nodeCount: 2,
      branchCount: 0,
      hasNonlinear: false,
      stampLinear(ctx) {
        ctx.current(0, 1, 2e-3);
        ctx.conductance(1, 0, 1e-3);
      },
      stampNonlinear() {},
    });
    expect(result).toMatchObject({ ok: true, method: "linear", iterations: 1 });
    // Within the 1e-12 relative node shunt (ADR 013).
    if (result.ok) expect(result.x[0]).toBeCloseTo(2, 10);
  });

  it("converges quadratically on a smooth curve (cubic element)", () => {
    // i(v) = v³ + v, c = 10 → v = 2.
    const result = solveNewton(
      oneNode(
        10,
        (v) => v ** 3 + v,
        (v) => 3 * v * v + 1,
      ),
    );
    expect(result).toMatchObject({ ok: true, method: "newton" });
    if (!result.ok) return;
    expect(result.x[0]).toBeCloseTo(2, 10);
    expect(result.iterations).toBeLessThan(15);
  });

  it("falls back to source stepping when plain Newton diverges", () => {
    // i(v) = atan(v − 5) + atan(5): from v = 0 plain Newton overshoots and diverges; with the source
    // raised in small steps it follows the answer to v = 5.
    const c = Math.atan(5);
    const result = solveNewton(
      oneNode(
        c,
        (v) => Math.atan(v - 5) + Math.atan(5),
        (v) => 1 / (1 + (v - 5) ** 2),
      ),
    );
    expect(result).toMatchObject({ ok: true, method: "source-stepping" });
    if (result.ok) expect(result.x[0]).toBeCloseTo(5, 9);
  });

  it("gives up cleanly (no NaN, bounded work) when there is no answer", () => {
    // atan never reaches 2: no solution exists.
    const result = solveNewton(oneNode(2, Math.atan, (v) => 1 / (1 + v * v)));
    expect(result.ok).toBe(false);
    expect(result.iterations).toBeLessThanOrEqual(MAX_TOTAL_ITERATIONS);
  });
});
