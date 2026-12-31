import { describe, expect, it } from "vitest";
import { solveCircuitDc } from "../circuit/dc";
import { circuit } from "../circuit/testing";
import { componentFor } from "../parts/registry";
import {
  ATMEGA328P as AVR,
  chipCurrentIssues,
  clampCurrent,
  clampCurrentStress,
  driveCurrent,
  electricalProfile,
  pinCurrentStress,
  pinDrive,
  pinMode,
  readPin,
  type PinDrive,
} from "./electrical";
import { BOARDS } from "./boards";

const source = (drive: PinDrive) => {
  if (drive.kind !== "source") throw new Error("expected a source");
  return drive;
};
/** Pin voltage and current into a resistor load to ground (bisection on the driver curve). */
const intoLoad = (drive: PinDrive, loadOhms: number) => {
  let lo = 0;
  let hi = source(drive).volts;
  for (let k = 0; k < 200; k++) {
    const v = (lo + hi) / 2;
    if (driveCurrent(drive, v) > v / loadOhms) lo = v;
    else hi = v;
  }
  return { volts: lo, amps: driveCurrent(drive, lo) };
};
/** Pin voltage when a source of `volts` drives the pin through `ohms` into the clamp diodes. */
const intoClamp = (volts: number, ohms: number) => {
  let lo = -5;
  let hi = 30;
  for (let k = 0; k < 200; k++) {
    const v = (lo + hi) / 2;
    if ((volts - v) / ohms > clampCurrent(v, AVR)) lo = v;
    else hi = v;
  }
  return { volts: lo, amps: clampCurrent(lo, AVR) };
};

describe("pin modes from DDR / PORT (as pinMode() and digitalWrite() set them)", () => {
  it.each([
    [false, false, "input"],
    [false, true, "input-pullup"],
    [true, false, "output-low"],
    [true, true, "output-high"],
  ] as const)("DDR=%s PORT=%s → %s", (ddr, port, mode) => {
    expect(pinMode(ddr, port)).toBe(mode);
  });

  it("the global PUD bit turns INPUT_PULLUP into a plain input, outputs are unchanged", () => {
    expect(pinMode(false, true, true)).toBe("input");
    expect(pinMode(true, true, true)).toBe("output-high");
  });
});

describe("ATmega328P outputs agree with the datasheet", () => {
  it("at 20 mA: HIGH 4.49 V, LOW 0.51 V (datasheet: ≥ 4.2 V, ≤ 0.9 V)", () => {
    const high = pinDrive("output-high", AVR);
    const low = pinDrive("output-low", AVR);
    // The driver curve inverted at 20 mA: V = rail ∓ R · I_sc · atanh(20 mA / I_sc).
    const drop = (ohms: number) =>
      ohms * AVR.outputShortAmps * Math.atanh(0.02 / AVR.outputShortAmps);
    const vHigh = 5 - drop(AVR.outputOhms.high);
    const vLow = drop(AVR.outputOhms.low);
    expect(vHigh).toBeCloseTo(4.493, 3);
    expect(vLow).toBeCloseTo(0.507, 3);
    expect(driveCurrent(high, vHigh)).toBeCloseTo(0.02, 9);
    expect(driveCurrent(low, vLow)).toBeCloseTo(-0.02, 9);
    // The worst-case resistances land exactly on the datasheet guarantees.
    expect(5 - 0.02 * AVR.outputOhmsWorst.high).toBeCloseTo(4.2, 6);
    expect(0.02 * AVR.outputOhmsWorst.low).toBeCloseTo(0.9, 6);
  });

  it("a 1 kΩ load hardly pulls the pin (4.88 V)", () => {
    expect(intoLoad(pinDrive("output-high", AVR), 1000).volts).toBeCloseTo(4.878, 2);
  });

  it("a HIGH pin shorted to GND saturates near 96 mA (not 200 mA): past the 40 mA rating", () => {
    const amps = driveCurrent(pinDrive("output-high", AVR), 0);
    expect(amps).toBeCloseTo(0.0964, 3);
    expect(pinCurrentStress(amps, AVR)).toBe("over-absolute");
  });

  it("LED + 220 Ω on a HIGH pin, solved by the circuit simulator: about 12 mA, within limits", () => {
    const drive = source(pinDrive("output-high", AVR));
    const result = solveCircuitDc(
      circuit(
        [
          ["VPIN", "source.dc-voltage", { voltage: drive.volts }],
          ["RPIN", "resistor", { resistance: drive.ohms }],
          ["R1", "resistor", { resistance: 220 }],
          ["LED1", "led"],
        ],
        [
          ["VPIN.+", "RPIN.1"],
          ["RPIN.2", "R1.1"],
          ["R1.2", "LED1.a"],
          ["VPIN.-", "LED1.k", "0"],
        ],
      ),
      componentFor,
    );
    if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
    const amps =
      result.parts.find((p) => p.designator === "R1")?.readouts.find((r) => r.key === "current")
        ?.value ?? Number.NaN;
    expect(amps).toBeGreaterThan(0.01);
    expect(amps).toBeLessThan(0.015);
    expect(pinCurrentStress(amps, AVR)).toBe("ok");
  });
});

describe("inputs", () => {
  it("INPUT_PULLUP: a button to GND reads LOW pressed (0.14 mA), HIGH released", () => {
    const pullup = source(pinDrive("input-pullup", AVR));
    expect(readPin(0, AVR, true)).toEqual({ level: false, defined: true });
    expect(pullup.volts / pullup.ohms).toBeCloseTo(0.000143, 6);
    expect(readPin(pullup.volts, AVR, false)).toEqual({ level: true, defined: true });
  });

  it("INPUT_PULLUP against an external 10 kΩ to GND reads LOW (1.11 V ≤ 1.5 V)", () => {
    const { volts } = intoLoad(pinDrive("input-pullup", AVR), 10e3);
    expect(volts).toBeCloseTo(1.111, 3);
    expect(readPin(volts, AVR, true).level).toBe(false);
  });

  it("Schmitt trigger: a rising voltage switches at 2.6 V, a falling one at 2.2 V", () => {
    expect(readPin(2.5, AVR, false).level).toBe(false);
    expect(readPin(2.7, AVR, false).level).toBe(true);
    expect(readPin(2.3, AVR, true).level).toBe(true);
    expect(readPin(2.1, AVR, true).level).toBe(false);
  });

  it("inside the guaranteed band (1.5–3.0 V) the reading is flagged: another chip may differ", () => {
    expect(readPin(1.5, AVR, true)).toEqual({ level: false, defined: true });
    expect(readPin(3.0, AVR, false)).toEqual({ level: true, defined: true });
    expect(readPin(2.7, AVR, false)).toEqual({ level: true, defined: false });
    expect(readPin(1.6, AVR, true)).toEqual({ level: false, defined: false });
  });

  it("a floating input keeps its last value and warns; an input draws no current", () => {
    expect(readPin(0, AVR, true, { floating: true })).toEqual({ level: true, defined: false });
    expect(pinDrive("input", AVR)).toEqual({ kind: "high-z" });
  });
});

describe("damage limits", () => {
  it("20 mA is fine, 25 mA is over the recommended, 41 mA would harm a real chip", () => {
    expect(pinCurrentStress(0.02, AVR)).toBe("ok");
    expect(pinCurrentStress(-0.025, AVR)).toBe("over-recommended");
    expect(pinCurrentStress(0.041, AVR)).toBe("over-absolute");
  });

  it("12 V through 10 kΩ into a pin: the clamp diode holds it near 5.6 V at 0.64 mA (fine)", () => {
    const { volts, amps } = intoClamp(12, 10e3);
    expect(volts).toBeGreaterThan(5.5);
    expect(volts).toBeLessThan(5.7);
    expect(amps).toBeCloseTo(0.00064, 4);
    expect(clampCurrentStress(amps, AVR)).toBe("ok");
  });

  it("AN AVR182: mains peak (325 V) through 1 MΩ stays under 1 mA; through 100 kΩ it does not", () => {
    expect(clampCurrentStress(intoClamp(325, 1e6).amps, AVR)).toBe("ok");
    expect(clampCurrentStress(intoClamp(325, 100e3).amps, AVR)).toBe("over-recommended");
  });

  it("a 9 V battery straight onto a pin (1 Ω) would destroy it; −12 V through 10 kΩ is flagged", () => {
    expect(clampCurrentStress(intoClamp(9, 1).amps, AVR)).toBe("over-absolute");
    const negative = intoClamp(-12, 10e3);
    expect(negative.volts).toBeLessThan(-0.5);
    expect(clampCurrentStress(negative.amps, AVR)).toBe("over-recommended");
  });

  it("six LEDs at 18 mA each on pins 8–13 pass every pin but exceed their 100 mA group", () => {
    const currents = new Map(["B0", "B1", "B2", "B3", "B4", "B5"].map((p) => [p, 0.018]));
    for (const amps of currents.values()) expect(pinCurrentStress(amps, AVR)).toBe("ok");
    expect(chipCurrentIssues(currents, AVR)).toEqual([
      { what: "pins B0–B5, D5–D7", amps: expect.closeTo(0.108, 6) as number, maxAmps: 0.1 },
    ]);
  });

  it("the Vcc total (200 mA) is checked across groups", () => {
    const pins = ["C0", "C1", "C2", "C3", "B0", "B1", "B2", "B3", "D0", "D1", "D2", "D3"];
    const currents = new Map(pins.map((p) => [p, 0.019]));
    expect(chipCurrentIssues(currents, AVR).map((i) => i.what)).toEqual(["the Vcc pins"]);
  });
});

it("every board names an electrical profile that exists, at its logic voltage", () => {
  for (const board of BOARDS) {
    const profile = electricalProfile(board.mcu.electrical);
    expect(profile, board.id).toBeDefined();
    expect(profile?.vcc).toBe(board.logicVolts);
  }
});
