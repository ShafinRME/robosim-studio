import { describe, expect, it } from "vitest";
import { speedBudget } from "../speed-budget";
import { componentFor, requireComponent } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import type { CircuitInput, CircuitPart, PinRef } from "./netlist";
import { createCircuitTransient, settlingSpan, timeScaleFor, type TransientRun } from "./transient";

/**
 * Day 18 "done when": RC, RL and RLC circuits match their analytic curves. Every curve is sampled
 * at many times and compared with the closed-form solution.
 */

type PartSpec = readonly [
  designator: string,
  type: string,
  props?: Record<string, number | string>,
];

function circuit(parts: readonly PartSpec[], nets: readonly (readonly string[])[]): CircuitInput {
  const circuitParts: CircuitPart[] = parts.map(([designator, type, props = {}]) => ({
    id: designator.toLowerCase(),
    type,
    designator,
    pins: requireComponent(type).pins.map((p) => p.id),
    props,
  }));
  circuitParts.push({ id: "gnd", type: "ground", designator: "GND1", pins: ["1"], props: {} });
  const ref = (text: string): PinRef => {
    if (text === "0") return { part: "gnd", pin: "1" };
    const [designator = "", pin = ""] = text.split(".");
    return { part: designator.toLowerCase(), pin };
  };
  const connections: [PinRef, PinRef][] = [];
  for (const net of nets) {
    const [first, ...rest] = net.map(ref);
    for (const other of rest) connections.push([first as PinRef, other]);
  }
  return { parts: circuitParts, connections, labels: [] };
}

function start(parts: readonly PartSpec[], nets: readonly (readonly string[])[]): TransientRun {
  const started = createCircuitTransient(circuit(parts, nets), componentFor);
  if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
  return started.run;
}

const readout = (run: TransientRun, designator: string, key: string) => {
  const value = run
    .sample()
    .parts.find((p) => p.designator === designator)
    ?.readouts.find((r) => r.key === key)?.value;
  if (value === undefined) throw new Error(`no ${key} for ${designator}`);
  return value;
};

/** Advances in `count` equal steps to `end`, checking `actual` against `expected` at each. */
function follow(
  run: TransientRun,
  end: number,
  count: number,
  actual: () => number,
  expected: (t: number) => number,
  tolerance: number,
) {
  let worst = 0;
  for (let k = 1; k <= count; k++) {
    const t = (end * k) / count;
    const advanced = run.advanceTo(t);
    if (!advanced.ok) throw new Error(advanced.issue.message);
    worst = Math.max(worst, Math.abs(actual() - expected(t)));
  }
  expect(worst).toBeLessThan(tolerance);
  return worst;
}

const V = "source.dc-voltage";
const R = "resistor";
const C = "capacitor";
const L = "inductor";
const TINY = 1e-6; // inductor series resistance for comparisons with ideal formulas (Ω)

describe("transient: RC", () => {
  const rc = () =>
    start(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 1_000 }],
        ["C1", C, { capacitance: 1e-6 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "C1.1"],
        ["C1.2", "V1.-", "0"],
      ],
    );

  it("starts with the capacitor empty: all 5 V across R1, 5 mA", () => {
    const run = rc();
    expect(run.time).toBe(0);
    expect(Math.abs(readout(run, "C1", "voltage"))).toBeLessThan(1e-6);
    expect(readout(run, "R1", "current")).toBeCloseTo(5e-3, 6);
  });

  it("charges as 5·(1 − e^(−t/RC)) within 0.6 mV, 63.2 % at one time constant", () => {
    const run = rc();
    const tau = 1e-3;
    follow(
      run,
      5 * tau,
      50,
      () => readout(run, "C1", "voltage"),
      (t) => 5 * (1 - Math.exp(-t / tau)),
      6e-4, // 0.012 % of 5 V
    );
    const fresh = rc();
    fresh.advanceTo(tau);
    expect(readout(fresh, "C1", "voltage") / 5).toBeCloseTo(1 - Math.exp(-1), 4); // 0.6321
  });

  it("the capacitor current is C·dv/dt = (5 − v)/R", () => {
    const run = rc();
    for (const t of [0.2e-3, 1e-3, 3e-3]) {
      run.advanceTo(t);
      const expected = (5 * Math.exp(-t / 1e-3)) / 1_000;
      expect(Math.abs(readout(run, "C1", "current") - expected)).toBeLessThan(2e-6);
    }
  });

  it("discharges from its initial voltage as 5·e^(−t/RC)", () => {
    const run = start(
      [
        ["R1", R, { resistance: 10_000 }],
        ["C1", C, { capacitance: 100e-9, initialVoltage: 5 }],
      ],
      [
        ["R1.1", "C1.1"],
        ["R1.2", "C1.2", "0"],
      ],
    );
    expect(readout(run, "C1", "voltage")).toBeCloseTo(5, 6);
    follow(
      run,
      5e-3,
      50,
      () => readout(run, "C1", "voltage"),
      (t) => 5 * Math.exp(-t / 1e-3),
      8e-4,
    );
  });

  it("is efficient: 5 time constants in a few hundred steps", () => {
    const run = rc();
    run.advanceTo(5e-3);
    expect(run.stats.accepted).toBeLessThan(400);
    expect(run.stats.rejected).toBeLessThan(run.stats.accepted);
  });
});

describe("transient: RL", () => {
  it("the current builds up as V/R·(1 − e^(−tR/L)) within 0.02 % of its final value", () => {
    const run = start(
      [
        ["V1", V, { voltage: 10 }],
        ["R1", R, { resistance: 100 }],
        ["L1", L, { inductance: 10e-3, seriesResistance: TINY }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "L1.1"],
        ["L1.2", "V1.-", "0"],
      ],
    );
    const r = 100 + TINY;
    const final = 10 / r;
    const tau = 10e-3 / r; // 0.1 ms
    expect(Math.abs(readout(run, "L1", "current"))).toBeLessThan(1e-9); // starts at 0
    follow(
      run,
      5 * tau,
      50,
      () => readout(run, "L1", "current"),
      (t) => final * (1 - Math.exp(-t / tau)),
      2e-4 * final,
    );
  });

  it("an initial current dies away through a resistor", () => {
    const run = start(
      [
        ["R1", R, { resistance: 10 }],
        ["L1", L, { inductance: 1e-3, seriesResistance: TINY, initialCurrent: 0.5 }],
      ],
      [
        ["R1.1", "L1.1"],
        ["R1.2", "L1.2", "0"],
      ],
    );
    const tau = 1e-3 / (10 + TINY);
    follow(
      run,
      5 * tau,
      50,
      () => readout(run, "L1", "current"),
      (t) => 0.5 * Math.exp(-t / tau),
      1e-4,
    );
  });
});

describe("transient: RLC and LC", () => {
  const series = (r: number) =>
    start(
      [
        ["V1", V, { voltage: 1 }],
        ["R1", R, { resistance: r }],
        ["L1", L, { inductance: 1e-3, seriesResistance: TINY }],
        ["C1", C, { capacitance: 1e-6 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "L1.1"],
        ["L1.2", "C1.1"],
        ["C1.2", "V1.-", "0"],
      ],
    );
  const LL = 1e-3;
  const CC = 1e-6;
  const w0 = 1 / Math.sqrt(LL * CC); // 31 623 rad/s

  it("under-damped (R = 10 Ω): rings at ωd and settles to 1 V, as the analytic step response", () => {
    const r = 10 + TINY;
    const alpha = r / (2 * LL);
    const wd = Math.sqrt(w0 * w0 - alpha * alpha);
    const vc = (t: number) =>
      1 - Math.exp(-alpha * t) * (Math.cos(wd * t) + (alpha / wd) * Math.sin(wd * t));
    const run = series(10);
    follow(run, 1e-3, 200, () => readout(run, "C1", "voltage"), vc, 1e-3);
    // The first peak overshoots by e^(−απ/ωd) ≈ 60 %.
    const peak = series(10);
    peak.advanceTo(Math.PI / wd);
    expect(readout(peak, "C1", "voltage")).toBeCloseTo(vc(Math.PI / wd), 3);
    expect(readout(peak, "C1", "voltage")).toBeGreaterThan(1.5);
  });

  it("critically damped (R = 2√(L/C)): no overshoot, 1 − (1 + αt)·e^(−αt)", () => {
    const rCrit = 2 * Math.sqrt(LL / CC); // 63.25 Ω
    const alpha = rCrit / (2 * LL);
    const run = series(rCrit - TINY);
    let highest = 0;
    follow(
      run,
      0.5e-3,
      100,
      () => {
        const v = readout(run, "C1", "voltage");
        highest = Math.max(highest, v);
        return v;
      },
      (t) => 1 - (1 + alpha * t) * Math.exp(-alpha * t),
      2e-4,
    );
    expect(highest).toBeLessThan(1.0001);
  });

  it("an LC tank keeps its energy (trapezoidal): 20 periods later the swing is still ±1 V at f₀", () => {
    const run = start(
      [
        ["L1", L, { inductance: LL, seriesResistance: TINY }],
        ["C1", C, { capacitance: CC, initialVoltage: 1 }],
      ],
      [
        ["L1.1", "C1.1"],
        ["L1.2", "C1.2", "0"],
      ],
    );
    const period = (2 * Math.PI) / w0; // 199 µs
    run.advanceTo(20 * period);
    expect(readout(run, "C1", "voltage")).toBeCloseTo(1, 2); // back at the top, amplitude kept
    run.advanceTo(20.5 * period);
    expect(readout(run, "C1", "voltage")).toBeCloseTo(-1, 2); // half a period later, the bottom
  });
});

describe("transient: general behaviour", () => {
  it("settles to the DC operating point (a capacitor across an LED)", () => {
    const parts: PartSpec[] = [
      ["V1", V, { voltage: 5 }],
      ["R1", R, { resistance: 220 }],
      ["LED1", "led"],
      ["C1", C, { capacitance: 10e-6 }],
    ];
    const nets = [
      ["V1.+", "R1.1"],
      ["R1.2", "LED1.a", "C1.1"],
      ["LED1.k", "C1.2", "V1.-", "0"],
    ];
    const run = start(parts, nets);
    run.advanceTo(0.1); // ≫ the RC time constant
    const dc = solveCircuitDc(circuit(parts, nets), componentFor);
    if (!dc.ok) throw new Error("DC failed");
    const dcLed =
      dc.parts.find((p) => p.designator === "LED1")?.readouts.find((r) => r.key === "current")
        ?.value ?? 0;
    expect(Math.abs(readout(run, "LED1", "current") - dcLed) / dcLed).toBeLessThan(1e-3);
    expect(Math.abs(readout(run, "C1", "current"))).toBeLessThan(1e-7);
  });

  it("an LED fades in through an RC: dark at first, ~14 mA at the end", () => {
    const run = start(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 220 }],
        ["LED1", "led"],
        ["C1", C, { capacitance: 100e-6 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "C1.1", "LED1.a"],
        ["LED1.k", "C1.2", "V1.-", "0"],
      ],
    );
    expect(readout(run, "LED1", "brightness")).toBeLessThan(0.01);
    run.advanceTo(5e-3);
    const early = readout(run, "LED1", "brightness");
    run.advanceTo(0.2);
    expect(readout(run, "LED1", "brightness")).toBeGreaterThan(early);
    expect(readout(run, "LED1", "current")).toBeCloseTo(0.01399, 4);
  });

  it("refuses to go back in time and reports problems in plain words", () => {
    const run = start(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "V1.-", "0"],
      ],
    );
    run.advanceTo(1e-3);
    expect(() => run.advanceTo(0.5e-3)).toThrow(RangeError);
    const broken = createCircuitTransient(
      {
        parts: [{ id: "v", type: V, designator: "V1", pins: ["+", "-"], props: {} }],
        connections: [],
        labels: [],
      },
      componentFor,
    );
    expect(broken.ok).toBe(false);
    expect(broken.issues.map((i) => i.code)).toContain("no-ground");
  });
});

describe("reactive parts at DC", () => {
  it("a capacitor is open and an inductor is its series resistance", () => {
    const dc = solveCircuitDc(
      circuit(
        [
          ["V1", V, { voltage: 5 }],
          ["R1", R, { resistance: 1_000 }],
          ["C1", C],
          ["L1", L, { seriesResistance: 0.1 }],
        ],
        [
          ["V1.+", "R1.1"],
          ["R1.2", "C1.1", "L1.1"],
          ["C1.2", "L1.2", "V1.-", "0"],
        ],
      ),
      componentFor,
    );
    if (!dc.ok) throw new Error(dc.issues.map((i) => i.message).join("; "));
    const get = (d: string, k: string) =>
      dc.parts.find((p) => p.designator === d)?.readouts.find((r) => r.key === k)?.value;
    expect(get("C1", "current")).toBe(0);
    expect(get("L1", "current")).toBeCloseTo(5 / 1_000.1, 9);
    expect(get("L1", "voltage")).toBeCloseTo((5 / 1_000.1) * 0.1, 9);
  });

  it("an inductor straight across a supply is a short-circuit warning, not a crash", () => {
    const dc = solveCircuitDc(
      circuit(
        [
          ["V1", V, { voltage: 5 }],
          ["L1", L],
        ],
        [
          ["V1.+", "L1.1"],
          ["L1.2", "V1.-", "0"],
        ],
      ),
      componentFor,
    );
    expect(dc.ok).toBe(true);
    expect(dc.issues.map((i) => i.message)).toEqual([
      "V1 is short-circuited through L1: 50 A would flow.",
      "L1 is beyond its rating: 50 A of 1 A.",
    ]);
  });
});

describe("results are clean", () => {
  it("a resistor in series with a capacitor shows exactly 0 V and 0 A at DC (no solver noise)", () => {
    const dc = solveCircuitDc(
      circuit(
        [
          ["V1", V, { voltage: 5 }],
          ["R1", R, { resistance: 1_000 }],
          ["C1", C],
        ],
        [
          ["V1.+", "R1.1"],
          ["R1.2", "C1.1"],
          ["C1.2", "V1.-", "0"],
        ],
      ),
      componentFor,
    );
    if (!dc.ok) throw new Error("DC failed");
    const r1 = dc.parts.find((p) => p.designator === "R1")?.readouts.map((r) => r.value);
    expect(r1).toEqual([0, 0, 0]);
    expect(dc.nets.map((n) => n.voltage).sort()).toEqual([0, 5, 5]);
  });
});

describe("time scale for Run", () => {
  const rcInput = (c: number) =>
    circuit(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 1_000 }],
        ["C1", C, { capacitance: c }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "C1.1"],
        ["C1.2", "V1.-", "0"],
      ],
    );

  it("an RC of 1 ms settles within 10 ms: 2 ms of circuit time per second on screen", () => {
    const span = settlingSpan(() => createCircuitTransient(rcInput(1e-6), componentFor));
    expect(span).toBe(1e-2);
    expect(timeScaleFor(span)).toBeCloseTo(2e-3, 12);
  });

  it("a slower RC (τ = 1 s) is shown in real time, never faster", () => {
    const span = settlingSpan(() => createCircuitTransient(rcInput(1e-3), componentFor));
    expect(span).toBe(10);
    expect(timeScaleFor(span)).toBe(1);
  });

  it("a circuit without capacitors or inductors runs at real time; a broken one too", () => {
    const resistive = circuit(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "V1.-", "0"],
      ],
    );
    expect(settlingSpan(() => createCircuitTransient(resistive, componentFor))).toBe(0);
    expect(timeScaleFor(0)).toBe(1);
  });

  it("an LC tank (never settles) gets the span reached within the step budget", () => {
    const tank = circuit(
      [
        ["L1", L, { inductance: 1e-3, seriesResistance: TINY }],
        ["C1", C, { capacitance: 1e-6, initialVoltage: 1 }],
      ],
      [
        ["L1.1", "C1.1"],
        ["L1.2", "C1.2", "0"],
      ],
    );
    const span = settlingSpan(() => createCircuitTransient(tank, componentFor));
    expect(span).toBeGreaterThanOrEqual(1e-3);
    expect(span).toBeLessThanOrEqual(1e-1);
  });
});

describe("time scale follows the circuit (1-2-5 steps)", () => {
  it("twice the time constant: twice the circuit time per second (2 ms/s → 4 ms/s)", () => {
    const rc = (r: number) =>
      circuit(
        [
          ["V1", V, { voltage: 5 }],
          ["R1", R, { resistance: r }],
          ["C1", C, { capacitance: 1e-6 }],
        ],
        [
          ["V1.+", "R1.1"],
          ["R1.2", "C1.1"],
          ["C1.2", "V1.-", "0"],
        ],
      );
    const scale = (r: number) =>
      timeScaleFor(settlingSpan(() => createCircuitTransient(rc(r), componentFor)));
    expect(scale(1_000)).toBeCloseTo(2e-3, 12);
    expect(scale(2_000)).toBeCloseTo(4e-3, 12);
  });
});

describe("transient: never freezes", () => {
  it("stops with a plain-word message when a circuit needs too many tiny steps (fuzz seed 456)", () => {
    // A capacitor with one plate open, its other side held to ground only by a scope input, a
    // 1 MV source and a Zener: values so far apart that the step control cannot make progress.
    const input = {
      parts: [
        {
          id: "m",
          type: "instrument.multimeter",
          designator: "XMM1",
          pins: ["+", "com"],
          props: { mode: "current", shuntResistance: 10 },
        },
        {
          id: "c",
          type: "capacitor",
          designator: "C1",
          pins: ["1", "2"],
          props: { capacitance: 7.3e-6, initialVoltage: 2.7e-4 },
        },
        { id: "z", type: "diode.zener", designator: "D1", pins: ["a", "k"], props: {} },
        {
          id: "v",
          type: "source.dc-voltage",
          designator: "V1",
          pins: ["+", "-"],
          props: { voltage: 1e6 },
        },
        {
          id: "s",
          type: "instrument.oscilloscope",
          designator: "XSC1",
          pins: ["a", "b", "c", "d", "com"],
          props: {},
        },
        { id: "g", type: "ground", designator: "GND1", pins: ["1"], props: {} },
      ],
      connections: [
        [
          { part: "m", pin: "+" },
          { part: "c", pin: "2" },
        ],
        [
          { part: "v", pin: "-" },
          { part: "z", pin: "k" },
        ],
        [
          { part: "v", pin: "-" },
          { part: "c", pin: "2" },
        ],
        [
          { part: "s", pin: "c" },
          { part: "g", pin: "1" },
        ],
        [
          { part: "v", pin: "-" },
          { part: "s", pin: "d" },
        ],
        [
          { part: "s", pin: "com" },
          { part: "s", pin: "b" },
        ],
      ],
      labels: [],
    } as CircuitInput;
    const started = createCircuitTransient(input, componentFor);
    if (!started.ok) return; // refusing to start is also a plain-word answer
    const begin = Date.now();
    const advanced = started.run.advanceTo(1e-3);
    expect(Date.now() - begin).toBeLessThan(speedBudget(15_000));
    if (!advanced.ok) {
      expect(advanced.issue.message).toMatch(/^The simulation could not continue at t = /);
    }
  });
});

describe("transient: advancing to the present time", () => {
  it("is a no-op that does not spoil the next step (found by the Day 22 examples)", () => {
    const run = start(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 1_000 }],
        ["C1", C, { capacitance: 1e-6 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "C1.1"],
        ["C1.2", "V1.-", "0"],
      ],
    );
    expect(run.advanceTo(0).ok).toBe(true);
    expect(run.time).toBe(0);
    expect(run.advanceTo(1e-3).ok).toBe(true);
    expect(readout(run, "C1", "voltage")).toBeCloseTo(5 * (1 - Math.exp(-1)), 3);
    expect(run.advanceTo(1e-3).ok).toBe(true);
    expect(run.advanceTo(2e-3).ok).toBe(true);
  });
});

describe("transient: parts not connected to ground", () => {
  it("a charged capacitor left unwired does not stop Run; the wired part still works", () => {
    const run = start(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 1_000 }],
        ["C1", C, { capacitance: 1e-6 }],
        ["C2", C, { capacitance: 1e-6, initialVoltage: -10_000 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "C1.1"],
        ["C1.2", "V1.-", "0"],
      ],
    );
    expect(run.advanceTo(1e-3).ok).toBe(true);
    expect(readout(run, "C1", "voltage")).toBeCloseTo(5 * (1 - Math.exp(-1)), 3);
    expect(run.stats.rejected).toBeLessThan(10);
  });
});

describe("transient: a live change late in a run", () => {
  it("takes a short span right after a live change at t = 40 s (ADR 029: an Arduino pin edge)", async () => {
    const { circuit } = await import("./testing");
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["SW1", "switch.spst", { closed: false }],
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
        // Stores energy, so the run takes real time steps (not the edge fast path).
        ["C1", "capacitor", { capacitance: 1e-9 }],
      ],
      [
        ["V1.+", "SW1.1"],
        ["SW1.2", "R1.1"],
        ["R1.2", "D1.a", "C1.1"],
        ["D1.k", "V1.-", "C1.2", "0"],
      ],
    );
    const started = createCircuitTransient(input, componentFor);
    if (!started.ok) throw new Error("circuit did not start");
    const { run } = started;
    for (const at of [12.00025925, 40.000514875]) {
      expect(run.advanceTo(at)).toEqual({ ok: true });
      expect(run.setProps([{ part: "sw1", key: "closed", value: at > 20 }])).toEqual({ ok: true });
      // Before the fix the first step after the change was span × 1e-6 = 5.75 ps, below the
      // smallest step the time allows (40 s × 1e-12): "no convergence".
      expect(run.advanceTo(at + 5.75e-6)).toEqual({ ok: true });
      expect(run.advanceTo(at + 62.5e-9 + 5.75e-6)).toEqual({ ok: true });
    }
  });
});

describe("transient: edge fast path (no stored energy)", () => {
  const ledCircuit = async (extra: boolean) => {
    const { circuit } = await import("./testing");
    return circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["SW1", "switch.spst", { closed: false }],
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
        ...(extra ? ([["C1", "capacitor", { capacitance: 1e-6 }]] as const) : []),
      ],
      [
        ["V1.+", "SW1.1"],
        ["SW1.2", "R1.1"],
        ["R1.2", "D1.a", ...(extra ? ["C1.1"] : [])],
        ["D1.k", "V1.-", "0", ...(extra ? ["C1.2"] : [])],
      ],
    );
  };
  const led = (run: TransientRun) =>
    run
      .sample()
      .parts.find((p) => p.id === "d1")
      ?.readouts.find((r) => r.key === "current")?.value ?? NaN;

  it("solves a resistive circuit once per change: one step per advance, exact values", async () => {
    const started = createCircuitTransient(await ledCircuit(false), componentFor);
    if (!started.ok) throw new Error("circuit did not start");
    const { run } = started;
    expect(run.advanceTo(1)).toEqual({ ok: true });
    expect(run.stats.accepted).toBe(1);
    expect(led(run)).toBeLessThan(1e-6); // an open switch leaks a few nA
    expect(run.setProps([{ part: "sw1", key: "closed", value: true }])).toEqual({ ok: true });
    expect(led(run)).toBeGreaterThan(0.013); // the new value at once, at t = 1 s
    expect(run.advanceTo(1.000001)).toEqual({ ok: true });
    expect(run.advanceTo(2)).toEqual({ ok: true });
    expect(run.stats.accepted).toBe(3);
    expect(run.time).toBe(2);
    // Same value as the DC operating point.
    const dc = solveCircuitDc(
      {
        ...(await ledCircuit(false)),
        parts: (await ledCircuit(false)).parts.map((p) =>
          p.id === "sw1" ? { ...p, props: { closed: true } } : p,
        ),
      },
      componentFor,
    );
    if (!dc.ok) throw new Error("dc");
    const dcLed = dc.parts.find((p) => p.id === "d1")!.readouts.find((r) => r.key === "current")!;
    expect(led(run)).toBeCloseTo(dcLed.value, 9);
  });

  it("traces a change as a vertical edge (two points at the same time)", async () => {
    const started = createCircuitTransient(await ledCircuit(false), componentFor);
    if (!started.ok) throw new Error("circuit did not start");
    const { run } = started;
    run.trace(["d1"]);
    run.advanceTo(0.5);
    run.setProps([{ part: "sw1", key: "closed", value: true }]);
    run.advanceTo(1);
    const chunk = run.takeTrace();
    expect(chunk.times).toEqual([0, 0.5, 0.5, 1]);
    const current = chunk.parts[0]!.values.current!;
    expect(current[1]).toBeLessThan(1e-6);
    expect(current[2]).toBeGreaterThan(0.013);
  });

  it("a circuit that stores energy still takes real time steps", async () => {
    const started = createCircuitTransient(await ledCircuit(true), componentFor);
    if (!started.ok) throw new Error("circuit did not start");
    const { run } = started;
    run.setProps([{ part: "sw1", key: "closed", value: true }]);
    expect(run.advanceTo(1e-3)).toEqual({ ok: true });
    expect(run.stats.accepted).toBeGreaterThan(5);
  });
});

describe("averages a person sees (ADR 034 §4)", () => {
  /** 5 V → 1 kΩ → 1 µF (τ = 1 ms), a multimeter across the capacitor. */
  const rcWithMeter = () =>
    circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["C1", "capacitor", { capacitance: 1e-6 }],
        ["M1", "instrument.multimeter", { mode: "voltage" }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "C1.1"],
        ["C1.2", "0"],
        ["V1.-", "0"],
        ["M1.+", "C1.1"],
        ["M1.com", "0"],
      ],
    );
  const meter = (run: TransientRun) => {
    const m1 = run.sample().parts.find((p) => p.id === "m1")!;
    return {
      now: m1.readouts.find((r) => r.key === "voltage")!.value,
      seen: m1.averages!.voltage!,
    };
  };

  it("in real time a meter averages over 100 ms: it lags a 1 ms charge", () => {
    const started = createCircuitTransient(rcWithMeter(), componentFor);
    if (!started.ok) throw new Error("did not start");
    expect(started.run.advanceTo(2e-3)).toEqual({ ok: true });
    const { now, seen } = meter(started.run);
    expect(now).toBeCloseTo(5 * (1 - Math.exp(-2)), 2);
    expect(seen).toBeLessThan(0.2 * now);
  });

  it("watched in slow motion, the meter follows the circuit", () => {
    const started = createCircuitTransient(rcWithMeter(), componentFor);
    if (!started.ok) throw new Error("did not start");
    started.run.watchAt(0.002); // 2 ms of circuit time per second
    expect(started.run.advanceTo(2e-3)).toEqual({ ok: true });
    const { now, seen } = meter(started.run);
    // 100 ms × 0.002 = 0.2 ms behind a ramp of 0.68 V/ms: ≈ 0.15 V (real time: ≈ 4 V behind).
    expect(Math.abs(seen - now)).toBeLessThan(0.3);
  });
});
