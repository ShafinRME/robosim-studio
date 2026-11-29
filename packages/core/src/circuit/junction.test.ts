import { describe, expect, it } from "vitest";
import {
  JUNCTION_GMIN,
  THERMAL_VOLTAGE,
  forwardCurrent,
  junctionCurrent,
  lambertWOfExp,
} from "./junction";

describe("lambertWOfExp", () => {
  it("matches known values", () => {
    expect(lambertWOfExp(1)).toBeCloseTo(1, 14); // W(e) = 1
    expect(lambertWOfExp(0)).toBeCloseTo(0.5671432904097838, 14); // the omega constant
    expect(lambertWOfExp(-50) / Math.exp(-50)).toBeCloseTo(1, 12); // W(z) ≈ z for tiny z
  });

  it("stays exact and finite far beyond what exp() can hold", () => {
    for (const t of [10, 100, 1_000, 1e6]) {
      const w = lambertWOfExp(t);
      expect(Number.isFinite(w)).toBe(true);
      expect(Math.abs(w + Math.log(w) - t) / t).toBeLessThan(1e-14); // w·e^w = e^t
    }
    expect(lambertWOfExp(-1e4)).toBe(0);
    expect(() => lambertWOfExp(Number.NaN)).toThrow(RangeError);
  });
});

describe("junction model", () => {
  const diode = { is: 2.52e-9, n: 1.752, rs: 0.568 };
  const a = diode.n * THERMAL_VOLTAGE;

  it("uses the thermal voltage at 27 °C", () => {
    expect(THERMAL_VOLTAGE).toBeCloseTo(0.025865, 6);
  });

  it("solves Shockley's law with series resistance exactly", () => {
    for (const v of [0.3, 0.6, 0.7, 1, 5, 100]) {
      const { i } = forwardCurrent(v, diode);
      // I + Is = Is·exp((V − I·Rs)/nVt), compared in log form (no overflow).
      const lhs = Math.log(i + diode.is);
      const rhs = Math.log(diode.is) + (v - i * diode.rs) / a;
      expect(Math.abs(lhs - rhs), `v = ${v}`).toBeLessThan(1e-9);
    }
    expect(forwardCurrent(0, diode).i).toBeCloseTo(0, 20);
    expect(forwardCurrent(-5, diode).i / -diode.is).toBeCloseTo(1, 12); // −Is in reverse
  });

  it("has the right slope (vs a finite difference) and never more than 1/Rs", () => {
    for (const v of [0.2, 0.6, 0.8, 3]) {
      const h = 1e-7;
      const numeric = (forwardCurrent(v + h, diode).i - forwardCurrent(v - h, diode).i) / (2 * h);
      const { g } = forwardCurrent(v, diode);
      expect(Math.abs(g - numeric) / numeric).toBeLessThan(1e-5);
      expect(g).toBeLessThanOrEqual(1 / diode.rs);
    }
  });

  it("is finite and about (V − knee)/Rs far in forward bias (bulk resistance)", () => {
    const { i } = forwardCurrent(1_000, diode);
    expect(Number.isFinite(i)).toBe(true);
    expect(i).toBeGreaterThan((1_000 - 2) / diode.rs);
    expect(i).toBeLessThan(1_000 / diode.rs);
  });

  it("blocks in reverse (−Is plus GMIN leakage) and breaks down at BV", () => {
    const model = { forward: diode, breakdown: { is: 5e-3, n: 1, rs: 7, voltage: 5.1 - 5e-3 * 7 } };
    const reverse = junctionCurrent(-2, model);
    expect(reverse.i).toBeCloseTo(-diode.is - 2 * JUNCTION_GMIN, 15);
    // At the test current the Zener drop is exactly 5.1 V.
    const atTest = junctionCurrent(-5.1, model);
    expect(atTest.i).toBeCloseTo(-5e-3, 6);
    // Beyond it: |I| = Ibv·exp((−V − BV − |I|·Rz)/Vt), the Zener impedance adds I·Rz.
    for (const v of [-5.17, -6, -12]) {
      const current = -junctionCurrent(v, model).i;
      const rhs = Math.log(5e-3) + (-v - model.breakdown.voltage - current * 7) / THERMAL_VOLTAGE;
      expect(Math.abs(Math.log(current) - rhs), `v = ${v}`).toBeLessThan(1e-6);
    }
    expect(-junctionCurrent(-5.17, model).i).toBeCloseTo(0.0118, 4);
  });
});
