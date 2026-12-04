import { describe, expect, it } from "vitest";
import { LIMEXP_CURRENT, bjtOperatingPoint, bjtRegion, limexp, type BjtModel } from "./bjt";
import { THERMAL_VOLTAGE } from "./junction";

const NPN: BjtModel = { polarity: 1, is: 6.734e-15, bf: 200, br: 0.7371, vaf: 74.03 };
const PNP: BjtModel = { ...NPN, polarity: -1 };

describe("limexp", () => {
  it("is e^x below the limit and its tangent line above, continuous with a continuous slope", () => {
    expect(limexp(3, 10).value).toBeCloseTo(Math.exp(3), 10);
    const below = limexp(10 - 1e-9, 10);
    const above = limexp(10 + 1e-9, 10);
    expect(above.value / below.value).toBeCloseTo(1, 6);
    expect(above.slope / below.slope).toBeCloseTo(1, 6);
    expect(limexp(1000, 10).value).toBe(Math.exp(10) * 991); // finite where e^1000 overflows
  });
});

describe("Ebers–Moll transistor (ADR 018 §1)", () => {
  it("active region: I_C = IS·e^{V_BE/V_T}·(1 − V_BC/VAF), I_B = I_C/β", () => {
    const vbe = 0.65;
    const vbc = 0.65 - 5; // V_CE = 5 V
    const op = bjtOperatingPoint(vbe, vbc, NPN);
    const icc = NPN.is * Math.expm1(vbe / THERMAL_VOLTAGE);
    expect(op.ic).toBeCloseTo(icc * (1 + 4.35 / NPN.vaf), 9);
    expect(op.ib).toBeCloseTo(icc / NPN.bf, 9);
    expect(op.ic + op.ib + op.ie).toBeCloseTo(0, 15); // KCL
    expect(op.ic / op.ib).toBeGreaterThan(200); // the Early effect adds a little gain
  });

  it("the base–emitter voltage for 1 mA is about 0.65 V (2N3904 datasheet: 0.65 V at 10 mA·0.1)", () => {
    const vbe = THERMAL_VOLTAGE * Math.log(1e-3 / NPN.is + 1);
    expect(vbe).toBeGreaterThan(0.6);
    expect(vbe).toBeLessThan(0.7);
  });

  it("a PNP is the NPN mirrored: all voltages and currents reversed", () => {
    const n = bjtOperatingPoint(0.66, -3, NPN);
    const p = bjtOperatingPoint(-0.66, 3, PNP);
    expect(p.ic).toBeCloseTo(-n.ic, 15);
    expect(p.ib).toBeCloseTo(-n.ib, 15);
    expect(p.dIcDvbe).toBeCloseTo(n.dIcDvbe, 12);
  });

  it("every derivative matches a numerical one (Newton needs them right)", () => {
    for (const model of [NPN, PNP]) {
      for (const [vbe, vbc] of [
        [0.6, -4],
        [0.7, 0.6],
        [-0.2, -10],
        [0.3, 0.68],
      ] as const) {
        const ube = model.polarity * vbe;
        const ubc = model.polarity * vbc;
        const op = bjtOperatingPoint(ube, ubc, model);
        const h = 1e-7;
        const dBe = (key: "ic" | "ib") =>
          (bjtOperatingPoint(ube + h, ubc, model)[key] -
            bjtOperatingPoint(ube - h, ubc, model)[key]) /
          (2 * h);
        const dBc = (key: "ic" | "ib") =>
          (bjtOperatingPoint(ube, ubc + h, model)[key] -
            bjtOperatingPoint(ube, ubc - h, model)[key]) /
          (2 * h);
        // A central difference carries rounding noise of about ε·|I|/h: allow for it.
        const noise = 1e-8 * (Math.abs(op.ic) + Math.abs(op.ib));
        const close = (a: number, b: number) =>
          expect(Math.abs(a - b)).toBeLessThan(
            1e-6 * Math.max(Math.abs(a), Math.abs(b)) + noise + 1e-13,
          );
        close(op.dIcDvbe, dBe("ic"));
        close(op.dIcDvbc, dBc("ic"));
        close(op.dIbDvbe, dBe("ib"));
        close(op.dIbDvbc, dBc("ib"));
      }
    }
  });

  it("currents stay finite far beyond any real bias (limited exponentials)", () => {
    const op = bjtOperatingPoint(50, 49, NPN);
    expect(Number.isFinite(op.ic) && Number.isFinite(op.dIcDvbe)).toBe(true);
    // Below the limit nothing changes: 10 A needs V_BE ≈ 0.88 V.
    const atLimit = THERMAL_VOLTAGE * Math.log(LIMEXP_CURRENT / NPN.is);
    expect(atLimit).toBeGreaterThan(0.85);
  });

  it("names the operating region", () => {
    expect(bjtRegion(0.2, -5, 1)).toBe("cut-off");
    expect(bjtRegion(0.68, -4, 1)).toBe("active");
    expect(bjtRegion(0.75, 0.6, 1)).toBe("saturation");
    expect(bjtRegion(-0.7, 4, -1)).toBe("active");
  });
});
