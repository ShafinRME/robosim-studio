import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import type { CircuitInput } from "./netlist";
import { circuit } from "./testing";
import { createCircuitTransient, settlingSpan, type TransientRun } from "./transient";

/**
 * Day 23 example circuits (ADR 019): output devices driven the way real projects drive them, in DC
 * and in Run. Values come from the device equations (motor: 6 V, 9000 rpm, 70 mA, 1.5 A).
 */

const GEN = "source.function-generator";
const RPM = 60 / (2 * Math.PI);

function start(input: CircuitInput): TransientRun {
  const started = createCircuitTransient(input, componentFor);
  if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
  return started.run;
}

function read(run: TransientRun, designator: string, key: string): number {
  return (
    run
      .sample()
      .parts.find((p) => p.designator === designator)
      ?.readouts.find((r) => r.key === key)?.value ?? Number.NaN
  );
}

function dc(input: CircuitInput) {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  return (designator: string, key: string) =>
    result.parts.find((p) => p.designator === designator)?.readouts.find((r) => r.key === key)
      ?.value ?? Number.NaN;
}

/** A small 6 V motor (40 Ω winding, 150 mA stall) that a 2N7000 (200 mA) can drive. */
const SMALL_MOTOR = { stallCurrent: 0.15, noLoadCurrent: 0.01 };

describe("example: PWM speed control of a DC motor (2N7000, flyback diode)", () => {
  /** 6 V → M1 → Q1 drain; the gate gets a 1 kHz PWM of `duty`; D1 across the motor. */
  const pwmMotor = (duty: number) =>
    circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 6 }],
        [
          "XFG1",
          GEN,
          { waveform: "pwm", frequency: 1000, amplitude: 5, offset: 0, dutyCycle: duty },
        ],
        ["M1", "motor.dc", SMALL_MOTOR],
        ["D1", "diode.1n4007"],
        ["Q1", "mosfet.2n7000"],
      ],
      [
        ["V1.+", "M1.+", "D1.k"],
        ["M1.-", "D1.a", "Q1.d"],
        ["XFG1.+", "Q1.g"],
        ["V1.-", "XFG1.-", "Q1.s", "0"],
      ],
    );

  /** Mean speed (rpm) over the last 10 ms of an 80 ms run (four mechanical time constants). */
  function meanSpeed(duty: number): number {
    const run = start(pwmMotor(duty));
    // In 10 ms pieces, as the app's Run advances (each piece has its own step budget).
    for (let k = 1; k <= 7; k++) expect(run.advanceTo(k * 0.01).ok).toBe(true);
    let sum = 0;
    const count = 100;
    for (let k = 1; k <= count; k++) {
      expect(run.advanceTo(0.07 + (0.01 * k) / count).ok).toBe(true);
      sum += read(run, "M1", "speed") * RPM;
    }
    return sum / count;
  }

  it("Run shows the motor getting up to speed, not only five PWM periods (5 ms)", () => {
    // Five mechanical time constants (20 ms each): the motor's speed settles within 1 %.
    expect(settlingSpan(() => createCircuitTransient(pwmMotor(0.3), componentFor))).toBeCloseTo(
      0.1,
      9,
    );
  });

  it("wired wrongly (D1 reversed, a 1.5 A motor on a 2N7000), Run still goes on (owner test)", () => {
    // Each turn-off drives the drain into the 2N7000's avalanche while the stalled motor's current
    // turns round: a corner inside a step. Run stopped at 45 ms before it restarted there.
    const wrong = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 6 }],
        ["XFG1", GEN, { waveform: "pwm", frequency: 500, amplitude: 5, offset: 0, dutyCycle: 0.5 }],
        ["M1", "motor.dc", { load: 0.2 }],
        ["D1", "diode.1n4007"],
        ["Q1", "mosfet.2n7000"],
      ],
      [
        ["V1.+", "M1.+", "D1.a"],
        ["M1.-", "D1.k", "Q1.d"],
        ["XFG1.+", "Q1.g"],
        ["V1.-", "XFG1.-", "Q1.s", "0"],
      ],
    );
    const run = start(wrong);
    for (let k = 1; k <= 160; k++) expect(run.advanceTo(k * 0.0003).ok).toBe(true);
    expect(run.time).toBeCloseTo(0.048, 12);
  }, 60_000);

  it("the speed follows the duty cycle, as the average voltage does", () => {
    const low = meanSpeed(0.3);
    const high = meanSpeed(0.8);
    expect(low).toBeGreaterThan(1000);
    expect(high).toBeGreaterThan(low + 2000);
    // The 2N7000's on-resistance takes a little: never above the 9000 rpm of a direct 6 V.
    expect(high).toBeLessThan(9000);
  }, 60_000);

  it("the flyback diode keeps the drain below 7 V when the MOSFET turns off", () => {
    const run = start(pwmMotor(0.5));
    let highest = 0;
    for (let k = 1; k <= 2000; k++) {
      expect(run.advanceTo((0.004 * k) / 2000).ok).toBe(true);
      const drain = read(run, "Q1", "vds");
      if (Number.isFinite(drain)) highest = Math.max(highest, drain);
    }
    expect(highest).toBeGreaterThan(5.5);
    expect(highest).toBeLessThan(7);
  }, 60_000);
});

describe("example: transistor drives a relay that switches a motor", () => {
  /** 5 V logic through 1 kΩ into a 2N3904 that sinks K1's coil; K1's NO feeds M1 from 6 V. */
  const relayMotor = (logic: number) =>
    circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["VIN", "source.dc-voltage", { voltage: logic }],
        ["V2", "source.dc-voltage", { voltage: 6 }],
        ["RB", "resistor", { resistance: 1000 }],
        ["Q1", "transistor.2n3904"],
        ["D1", "diode.1n4007"],
        ["K1", "relay.spdt"],
        ["M1", "motor.dc"],
      ],
      [
        ["VIN.+", "RB.1"],
        ["RB.2", "Q1.b"],
        ["V1.+", "K1.a1", "D1.k"],
        ["K1.a2", "D1.a", "Q1.c"],
        ["V2.+", "K1.com"],
        ["K1.no", "M1.+"],
        ["V1.-", "VIN.-", "V2.-", "Q1.e", "M1.-", "0"],
      ],
    );

  it("logic high pulls the relay in and the motor runs at full speed", () => {
    const value = dc(relayMotor(5));
    expect(value("K1", "energised")).toBe(1);
    expect(value("M1", "speed") * RPM).toBeGreaterThan(8980);
  });

  it("logic low leaves the relay at rest and the motor still", () => {
    const value = dc(relayMotor(0));
    expect(value("K1", "energised")).toBe(0);
    expect(Math.abs(value("M1", "speed") * RPM)).toBeLessThan(1);
  });
});

describe("example: an RGB LED shows yellow from red + green", () => {
  it("red and green are lit, blue is dark; red draws more (lower forward voltage)", () => {
    const value = dc(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["RR", "resistor", { resistance: 150 }],
          ["RG", "resistor", { resistance: 100 }],
          ["LED1", "led.rgb"],
        ],
        [
          ["V1.+", "RR.1", "RG.1"],
          ["RR.2", "LED1.r"],
          ["RG.2", "LED1.g"],
          ["V1.-", "LED1.com", "0"],
        ],
      ),
    );
    expect(value("LED1", "red")).toBeGreaterThan(0.9);
    expect(value("LED1", "green")).toBeGreaterThan(0.75);
    expect(value("LED1", "blue")).toBeLessThan(1e-6);
  });
});
