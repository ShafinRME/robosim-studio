import { describe, expect, it } from "vitest";
import { solveCircuitDc } from "../circuit/dc";
import { circuit } from "../circuit/testing";
import { componentFor } from "../parts/registry";
import {
  ATMEGA328P as AVR,
  chipCurrentIssues,
  electricalProfile,
  pinCurrentStress,
  pinDrive,
  pinMode,
  pinVoltageStress,
  readPin,
  type PinDrive,
} from "./electrical";
import { BOARDS } from "./boards";

const source = (drive: PinDrive) => {
  if (drive.kind !== "source") throw new Error("expected a source");
  return drive;
};
/** Pin voltage and current into a resistor load to ground. */
const intoLoad = (drive: PinDrive, loadOhms: number) => {
  const { volts, ohms } = source(drive);
  const amps = volts / (ohms + loadOhms);
  return { volts: amps * loadOhms, amps };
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
});

describe("ATmega328P outputs agree with the datasheet", () => {
  it("at 20 mA: HIGH ≥ 4.2 V and LOW ≤ 0.9 V (typical ≈ 4.5 V / 0.5 V)", () => {
    const high = source(pinDrive("output-high", AVR));
    const low = source(pinDrive("output-low", AVR));
    expect(high.volts - 0.02 * high.ohms).toBeCloseTo(4.5, 6);
    expect(low.volts + 0.02 * low.ohms).toBeCloseTo(0.5, 6);
    // The worst-case resistances land exactly on the datasheet guarantees.
    expect(5 - 0.02 * AVR.outputOhmsWorst.high).toBeCloseTo(4.2, 6);
    expect(0.02 * AVR.outputOhmsWorst.low).toBeCloseTo(0.9, 6);
  });

  it("a 1 kΩ load hardly pulls the pin (4.88 V); a short to GND is far past 40 mA", () => {
    expect(intoLoad(pinDrive("output-high", AVR), 1000).volts).toBeCloseTo(4.878, 3);
    const short = intoLoad(pinDrive("output-high", AVR), 0);
    expect(short.amps).toBeCloseTo(0.2, 6);
    expect(pinCurrentStress(short.amps, AVR)).toBe("over-absolute");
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

  it("thresholds 1.5 V / 3.0 V; between them it keeps the last value and warns", () => {
    expect(readPin(1.5, AVR, true)).toEqual({ level: false, defined: true });
    expect(readPin(3.0, AVR, false)).toEqual({ level: true, defined: true });
    expect(readPin(2.2, AVR, true)).toEqual({ level: true, defined: false });
    expect(readPin(2.2, AVR, false)).toEqual({ level: false, defined: false });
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

  it("9 V on a 5 V pin (or −1 V) is over the absolute maximum; 5.4 V is not", () => {
    expect(pinVoltageStress(9, AVR)).toBe("over-absolute");
    expect(pinVoltageStress(-1, AVR)).toBe("over-absolute");
    expect(pinVoltageStress(5.4, AVR)).toBe("ok");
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
