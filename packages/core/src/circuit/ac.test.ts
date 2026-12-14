import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { bandwidth, bode, decadeFrequencies, solveCircuitAc } from "./ac";
import { circuit } from "./testing";

const rcLowPass = (r = 1000, c = 1e-6) =>
  circuit(
    [
      ["V1", "source.dc-voltage", { voltage: 0 }],
      ["R1", "resistor", { resistance: r }],
      ["C1", "capacitor", { capacitance: c }],
    ],
    [
      ["V1.+", "R1.1"],
      ["R1.2", "C1.1"],
      ["V1.-", "C1.2", "0"],
    ],
  );

/** The phasor of the net that `pin` is on, at every frequency. */
function at(result: ReturnType<typeof solveCircuitAc>, name: string) {
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const net = result.nets.find((n) => n.name === name);
  if (!net) throw new Error(`no net ${name}: ${result.nets.map((n) => n.name).join(", ")}`);
  return net;
}

describe("decadeFrequencies", () => {
  it("matches SPICE's dec spacing, both ends included", () => {
    const f = decadeFrequencies(10, 1000, 2);
    expect(f).toHaveLength(5);
    [10, 31.6227766017, 100, 316.227766017, 1000].forEach((v, i) => expect(f[i]).toBeCloseTo(v, 8));
    expect(decadeFrequencies(1, 1000, 10)).toHaveLength(31);
    expect(decadeFrequencies(1, 5, 10)).toHaveLength(7); // 10^(6/10) = 3.98 ≤ 5 < 10^(7/10)
  });
});

describe("bode", () => {
  it("gives dB and an unwrapped phase", () => {
    const { db, phase } = bode([1, 0, -1, 0, 1], [0, -1, -0.0001, 1, -0.0001]);
    expect(db[0]).toBeCloseTo(0, 12);
    expect(phase[0]).toBeCloseTo(0, 9);
    expect(phase[1]).toBeCloseTo(-90, 9);
    expect(phase[2]).toBeCloseTo(-180, 1);
    expect(phase[3]).toBeCloseTo(-270, 9); // not +90
    expect(phase[4]).toBeCloseTo(-360, 1);
    expect(bode([0], [0]).db[0]).toBe(-400);
  });
});

describe("AC analysis (ADR 024 §5)", () => {
  it("RC low-pass: |H| = 1/√(1 + (ωRC)²), phase −atan(ωRC)", () => {
    const result = solveCircuitAc(rcLowPass(), componentFor, {
      input: "v1",
      start: 1,
      stop: 1e5,
      pointsPerDecade: 10,
    });
    const out = at(result, "N_C1_1");
    if (!result.ok) return;
    const { db, phase } = bode(out.re, out.im);
    result.frequencies.forEach((f, i) => {
      const wrc = 2 * Math.PI * f * 1e-3;
      expect(db[i]).toBeCloseTo(-10 * Math.log10(1 + wrc * wrc), 9);
      expect(phase[i]).toBeCloseTo((-Math.atan(wrc) * 180) / Math.PI, 9);
    });
    // −3 dB at the corner 1/(2πRC) = 159.15 Hz.
    const corner = solveCircuitAc(rcLowPass(), componentFor, {
      input: "v1",
      start: 1000 / (2 * Math.PI),
      stop: 1000,
      pointsPerDecade: 1,
    });
    const c = at(corner, "N_C1_1");
    expect(bode(c.re, c.im).db[0]).toBeCloseTo(-3.0103, 4);
  });

  it("the input net is exactly 1 V at 0°", () => {
    const result = solveCircuitAc(rcLowPass(), componentFor, {
      input: "v1",
      start: 10,
      stop: 100,
      pointsPerDecade: 1,
    });
    const input = at(result, "N_R1_1");
    expect(input.re).toEqual([1, 1]);
    expect(input.im).toEqual([0, 0]);
  });

  it("RL with the winding: Rs, L and the snubber's series R–C", () => {
    const l = 0.01;
    const rs = 0.1;
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 1 }],
        ["R1", "resistor", { resistance: 100 }],
        ["L1", "inductor", { inductance: l, seriesResistance: rs }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "L1.1"],
        ["V1.-", "L1.2", "0"],
      ],
    );
    const result = solveCircuitAc(input, componentFor, {
      input: "v1",
      start: 10,
      stop: 1e6,
      pointsPerDecade: 5,
    });
    const out = at(result, "N_L1_1");
    if (!result.ok) return;
    result.frequencies.forEach((f, i) => {
      const w = 2 * Math.PI * f;
      // Z = (Rs + jωL) ∥ (R + 1/(jωC)), C = L/R², R = 10 kΩ.
      const zl = { re: rs, im: w * l };
      const zs = { re: 10_000, im: -1 / (w * (l / 1e8)) };
      const sum = { re: zl.re + zs.re, im: zl.im + zs.im };
      const prod = { re: zl.re * zs.re - zl.im * zs.im, im: zl.re * zs.im + zl.im * zs.re };
      const den = sum.re ** 2 + sum.im ** 2;
      const z = {
        re: (prod.re * sum.re + prod.im * sum.im) / den,
        im: (prod.im * sum.re - prod.re * sum.im) / den,
      };
      // H = Z / (100 + Z)
      const d = { re: 100 + z.re, im: z.im };
      const dd = d.re ** 2 + d.im ** 2;
      const h = { re: (z.re * d.re + z.im * d.im) / dd, im: (z.im * d.re - z.re * d.im) / dd };
      expect(out.re[i]).toBeCloseTo(h.re, 9);
      expect(out.im[i]).toBeCloseTo(h.im, 9);
    });
  });

  it("a diode is its small-signal resistance n·Vt / I at the operating point", () => {
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["D1", "diode.1n4148"],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.a"],
        ["V1.-", "D1.k", "0"],
      ],
    );
    const result = solveCircuitAc(input, componentFor, {
      input: "v1",
      start: 100,
      stop: 100,
      pointsPerDecade: 1,
    });
    const out = at(result, "N_D1_a");
    // About 4.3 mA through the diode: rd of a few ohms, so the gain is a few thousandths.
    expect(out.re[0]).toBeGreaterThan(0.002);
    expect(out.re[0]).toBeLessThan(0.02);
    expect(Math.abs(out.im[0] ?? 1)).toBeLessThan(1e-12);
  });

  it("a current source drives in amps: 1 A into 1 kΩ is 1 kV", () => {
    const input = circuit(
      [
        ["I1", "source.dc-current", { current: 0.001 }],
        ["R1", "resistor", { resistance: 1000 }],
      ],
      [
        ["I1.out", "R1.1"],
        ["I1.in", "R1.2", "0"],
      ],
    );
    const result = solveCircuitAc(input, componentFor, {
      input: "i1",
      start: 1,
      stop: 10,
      pointsPerDecade: 1,
    });
    expect(at(result, "N_I1_out").re[0]).toBeCloseTo(1000, 9);
  });

  it("other sources are AC ground: a second supply does not drive", () => {
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 1 }],
        ["V2", "source.dc-voltage", { voltage: 9 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["R2", "resistor", { resistance: 1000 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "R2.1"],
        ["R2.2", "V2.+"],
        ["V1.-", "V2.-", "0"],
      ],
    );
    const result = solveCircuitAc(input, componentFor, {
      input: "v1",
      start: 1,
      stop: 10,
      pointsPerDecade: 1,
    });
    expect(at(result, "N_R1_2").re[0]).toBeCloseTo(0.5, 12);
  });

  it("explains a bad setup in plain words", () => {
    const input = rcLowPass();
    const run = (o: Partial<Parameters<typeof solveCircuitAc>[2]>) =>
      solveCircuitAc(input, componentFor, {
        input: "v1",
        start: 10,
        stop: 1000,
        pointsPerDecade: 10,
        ...o,
      });
    const message = (r: ReturnType<typeof solveCircuitAc>) =>
      r.ok ? "" : (r.issues[0]?.message ?? "");
    expect(message(run({ input: "r1" }))).toBe("R1 cannot drive an AC analysis.");
    expect(message(run({ input: "nope" }))).toBe("Choose the source that drives the AC analysis.");
    expect(message(run({ start: 1000, stop: 10 }))).toMatch(/start frequency at or below/);
    expect(message(run({ pointsPerDecade: 0 }))).toMatch(/1 to 100 points/);
    expect(message(run({ start: 1e-3, stop: 1e12, pointsPerDecade: 100 }))).toMatch(
      /would need 1501 points/,
    );
    const first = run({ input: "r1" });
    expect(first.ok ? "" : first.issues[0]?.code).toBe("analysis-setup");
  });
});

describe("bandwidth", () => {
  it("finds the −3 dB corner of an RC low-pass at 1/(2πRC)", () => {
    const result = solveCircuitAc(rcLowPass(), componentFor, {
      input: "v1",
      start: 1,
      stop: 1e5,
      pointsPerDecade: 50,
    });
    const out = at(result, "N_C1_1");
    if (!result.ok) return;
    const bw = bandwidth(result.frequencies, bode(out.re, out.im).db);
    expect(bw?.peakDb).toBeCloseTo(0, 3);
    expect(bw?.lower).toBeUndefined();
    // Linear interpolation in dB between points 2 % apart: within 0.1 %.
    expect(Math.abs((bw?.upper ?? 0) / (1000 / (2 * Math.PI)) - 1)).toBeLessThan(1e-3);
  });

  it("gives both corners of a band-pass", () => {
    const f = [1, 10, 100, 1000, 10000];
    const bw = bandwidth(f, [-20, -5, 0, -5, -20]);
    expect(bw?.peakFrequency).toBe(100);
    expect(bw?.lower).toBeGreaterThan(10);
    expect(bw?.lower).toBeLessThan(100);
    expect(bw?.upper).toBeGreaterThan(100);
    expect(bw?.upper).toBeLessThan(1000);
    expect(bandwidth([], [])).toBeNull();
  });
});
