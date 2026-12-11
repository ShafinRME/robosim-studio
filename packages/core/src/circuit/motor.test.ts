import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import { motorModel, motorSteadyState } from "./motor";
import type { CircuitInput } from "./netlist";
import { testCircuit, type TestPart } from "./testing";
import { createCircuitTransient, type TransientRun } from "./transient";

/**
 * Day 23 "done when": the motor's speed follows its voltage. DC (steady state) and Run (start-up,
 * load, coasting) against the closed-form motor equations (ADR 019 §1).
 */

const RPM = (2 * Math.PI) / 60;
const DEFAULT = motorModel({
  ratedVoltage: 6,
  noLoadSpeed: 9000 * RPM,
  noLoadCurrent: 0.07,
  stallCurrent: 1.5,
  inductance: 0.5e-3,
  mechanicalTimeConstant: 0.02,
});

type PartSpec = TestPart;
const circuit = testCircuit;

/** A source of `voltage` straight across motor M1 (+ to V1+). */
const direct = (voltage: number, motor: Record<string, unknown> = {}) =>
  circuit(
    [
      ["V1", "source.dc-voltage", { voltage }],
      ["M1", "motor.dc", motor],
    ],
    [
      ["V1.+", "M1.+"],
      ["V1.-", "M1.-", "0"],
    ],
  );

function dcMotor(input: CircuitInput) {
  const dc = solveCircuitDc(input, componentFor);
  if (!dc.ok) throw new Error(dc.issues.map((i) => i.message).join("; "));
  const values = dc.parts.find((p) => p.designator === "M1")?.readouts ?? [];
  const get = (key: string) => values.find((r) => r.key === key)?.value ?? Number.NaN;
  return { speed: get("speed"), current: get("current"), torque: get("torque") };
}

function start(input: CircuitInput): TransientRun {
  const started = createCircuitTransient(input, componentFor);
  if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
  return started.run;
}

const read = (run: TransientRun, key: string) =>
  run
    .sample()
    .parts.find((p) => p.designator === "M1")
    ?.readouts.find((r) => r.key === key)?.value ?? Number.NaN;

describe("DC motor model from its datasheet", () => {
  it("derives resistance, back-EMF constant and inertia", () => {
    expect(DEFAULT.r).toBeCloseTo(4, 12);
    expect(DEFAULT.k).toBeCloseTo((6 - 0.07 * 4) / (9000 * RPM), 12);
    expect(DEFAULT.j).toBeCloseTo((0.02 * DEFAULT.k ** 2) / 4, 15);
    // The no-load friction k·I₀ is half Coulomb, half viscous at the no-load speed.
    expect(DEFAULT.tc + DEFAULT.b * 9000 * RPM).toBeCloseTo(DEFAULT.k * 0.07, 15);
  });

  it("reproduces the datasheet: 9000 rpm and 70 mA at 6 V, 1.5 A stalled", () => {
    const free = motorSteadyState(DEFAULT, 6);
    expect(free.speed / RPM).toBeCloseTo(9000, 6);
    expect(free.current).toBeCloseTo(0.07, 9);
    const stalled = motorSteadyState(DEFAULT, 6, 1);
    expect(stalled).toEqual({ current: 1.5, speed: 0 });
  });

  it("keeps a positive back-EMF constant for an impossible no-load current", () => {
    const odd = motorModel({
      ratedVoltage: 6,
      noLoadSpeed: 100,
      noLoadCurrent: 5,
      stallCurrent: 1,
      inductance: 1e-3,
      mechanicalTimeConstant: 0.01,
    });
    expect(odd.k).toBeGreaterThan(0);
    expect(odd.b).toBeGreaterThan(0);
  });
});

describe("DC motor at DC (live results)", () => {
  it("speed follows the voltage (Day 23 done-when)", () => {
    let previous = -1;
    for (const volts of [0.5, 1, 2, 3, 4.5, 6, 9, 12]) {
      const { speed, current } = dcMotor(direct(volts));
      const expected = motorSteadyState(DEFAULT, volts);
      expect(speed / expected.speed - 1).toBeLessThan(1e-6);
      expect(Math.abs(current - expected.current)).toBeLessThan(1e-9);
      expect(speed).toBeGreaterThan(previous);
      previous = speed;
    }
    expect(dcMotor(direct(6)).speed / RPM).toBeCloseTo(9000, 3);
  });

  it("does not turn below its starting voltage: it is just the winding resistance", () => {
    const { speed, current } = dcMotor(direct(0.1));
    expect(speed).toBe(0);
    expect(current).toBeCloseTo(0.1 / 4, 12);
  });

  it("turns backwards when the supply is reversed", () => {
    const { speed, current } = dcMotor(direct(-6));
    expect(speed / RPM).toBeCloseTo(-9000, 3);
    expect(current).toBeCloseTo(-0.07, 9);
  });

  it("a 100 % shaft load holds it still at its rated voltage", () => {
    const { speed, current } = dcMotor(direct(6, { load: 1 }));
    expect(speed).toBe(0);
    expect(current).toBeCloseTo(1.5, 9);
  });

  it("slows down and draws more current under load", () => {
    const load = (DEFAULT.k * 1.5) / 3; // a third of the 9.1 mN·m stall torque
    const { speed, current, torque } = dcMotor(direct(6, { load: 1 / 3 }));
    const expected = motorSteadyState(DEFAULT, 6, load);
    expect(speed).toBeCloseTo(expected.speed, 6);
    expect(current).toBeCloseTo(expected.current, 9);
    expect(speed / RPM).toBeLessThan(7000);
    expect(current).toBeGreaterThan(0.5);
    expect(torque).toBeCloseTo(DEFAULT.k * current, 12);
  });

  it("is limited by a series resistor like a real motor (the back-EMF lowers the current)", () => {
    const { current, speed } = dcMotor(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 6 }],
          ["R1", "resistor", { resistance: 10 }],
          ["M1", "motor.dc"],
        ],
        [
          ["V1.+", "R1.1"],
          ["R1.2", "M1.+"],
          ["V1.-", "M1.-", "0"],
        ],
      ),
    );
    // At the motor: V = 6 − 10·i, and the no-load current hardly changes.
    const expected = motorSteadyState(DEFAULT, 6 - 10 * current);
    expect(speed).toBeCloseTo(expected.speed, 4);
    expect(current).toBeLessThan(0.1);
  });
});

describe("DC motor in Run (transient)", () => {
  it("speeds up along the first-order curve of its mechanical time constant", () => {
    const run = start(direct(6));
    // Neglecting the 0.1 ms electrical time constant: J·ω' = kV/R − T_c − (k²/R + b)·ω.
    const { r, k, j, tc, b } = DEFAULT;
    const tau = j / ((k * k) / r + b);
    const final = ((k * 6) / r - tc) / ((k * k) / r + b);
    let worst = 0;
    for (let n = 1; n <= 40; n++) {
      const t = (n / 40) * 5 * tau;
      expect(run.advanceTo(t).ok).toBe(true);
      const expected = final * (1 - Math.exp(-t / tau));
      worst = Math.max(worst, Math.abs(read(run, "speed") - expected) / final);
    }
    expect(worst).toBeLessThan(0.01);
    // The start draws close to the stall current, then falls to the no-load current.
    run.advanceTo(0.3);
    expect(read(run, "speed") / RPM).toBeCloseTo(9000, 0);
    expect(read(run, "current")).toBeCloseTo(0.07, 4);
  });

  it("draws near the stall current at the moment it starts", () => {
    const run = start(direct(6));
    run.advanceTo(2e-3); // 16 electrical time constants, 1/10 mechanical one
    expect(read(run, "current")).toBeGreaterThan(1.2);
  });

  it("slows to the loaded speed when the shaft load is turned up while running", () => {
    const run = start(direct(6));
    run.advanceTo(0.3);
    expect(run.setProps([{ part: "m1", key: "load", value: 1 / 3 }]).ok).toBe(true);
    run.advanceTo(0.6);
    const expected = motorSteadyState(DEFAULT, 6, (DEFAULT.k * 1.5) / 3);
    expect(read(run, "speed") / expected.speed).toBeCloseTo(1, 3);
    expect(read(run, "current") / expected.current).toBeCloseTo(1, 3);
  });

  it("coasts to a stop when switched off, and friction never turns it backwards", () => {
    const run = start(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 6 }],
          ["SW1", "switch.spst", { closed: true }],
          ["M1", "motor.dc"],
        ],
        [
          ["V1.+", "SW1.1"],
          ["SW1.2", "M1.+"],
          ["V1.-", "M1.-", "0"],
        ],
      ),
    );
    run.advanceTo(0.3);
    const running = read(run, "speed");
    expect(run.setProps([{ part: "sw1", key: "closed", value: false }]).ok).toBe(true);
    const off = run.advanceTo(0.32);
    if (!off.ok) throw new Error(off.issue.message);
    const coasting = read(run, "speed");
    expect(coasting).toBeLessThan(running);
    expect(coasting).toBeGreaterThan(0);
    let slowest = coasting;
    for (let t = 0.4; t <= 2; t += 0.1) {
      expect(run.advanceTo(t).ok).toBe(true);
      const speed = read(run, "speed");
      expect(speed).toBeGreaterThanOrEqual(0);
      expect(speed).toBeLessThanOrEqual(slowest + 1e-9);
      slowest = speed;
    }
    expect(slowest).toBe(0);
  });
});

describe("switching a coil off (winding snubber, ADR 019 §2)", () => {
  /** Lowest voltage across L1 (pin 1 − pin 2) in the 50 µs after its switch opens. */
  function kick(flyback: boolean) {
    const parts: PartSpec[] = [
      ["V1", "source.dc-voltage", { voltage: 6 }],
      ["SW1", "switch.spst", { closed: true }],
      ["L1", "inductor", { inductance: 0.5e-3, seriesResistance: 85 }],
    ];
    if (flyback) parts.push(["D1", "diode.1n4007"]);
    const run = start(
      circuit(parts, [
        ["V1.+", "SW1.1"],
        ["SW1.2", "L1.1", ...(flyback ? ["D1.k"] : [])],
        ["V1.-", "L1.2", "0", ...(flyback ? ["D1.a"] : [])],
      ]),
    );
    expect(run.advanceTo(0.01).ok).toBe(true); // 70 mA through the coil
    run.trace(["l1"]);
    expect(run.setProps([{ part: "sw1", key: "closed", value: false }]).ok).toBe(true);
    expect(run.advanceTo(0.01 + 50e-6).ok).toBe(true);
    const values = run.takeTrace().parts.find((p) => p.id === "l1")?.values.voltage ?? [];
    expect(values.length).toBeGreaterThan(2);
    return Math.min(...values);
  }

  it("gives a large but finite spike, and the run goes on (it used to stop)", () => {
    const lowest = kick(false);
    expect(lowest).toBeLessThan(-100);
    expect(lowest).toBeGreaterThan(-5000);
  });

  it("a flyback diode across the coil clamps the spike to about one diode drop", () => {
    const lowest = kick(true);
    expect(lowest).toBeGreaterThan(-1.5);
    expect(lowest).toBeLessThan(-0.3);
  });
});
