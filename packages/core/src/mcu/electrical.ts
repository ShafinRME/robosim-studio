/**
 * The pin ↔ circuit bridge (ADR 028 §2): what a microcontroller pin does to the circuit, what the
 * chip reads back, and when a real chip would be harmed. Pure functions over a datasheet profile;
 * the circuit device (Day 35) stamps them and the co-simulation (ADR 028 §3) calls them at every
 * sync point.
 *
 * The pin, as the silicon is built (ATmega328P datasheet Fig. 14-1 "I/O pin equivalent schematic"):
 * - a push-pull **driver** (output): Vcc or 0 V behind a small resistance that **saturates** at a
 *   short-circuit current, so a heavy load pulls the pin away from the rail and a short does not
 *   draw an impossible current;
 * - a **pull-up** (INPUT_PULLUP, unless the global PUD bit disables pull-ups);
 * - a **Schmitt-trigger input** with hysteresis: typical thresholds simulate what a real chip does;
 *   the guaranteed band (0.3–0.6 Vcc), where another chip may read differently, is warned about;
 * - **protection (clamp) diodes** to Vcc and GND in every mode: a pin driven above Vcc or below GND
 *   through a resistor is held about one diode drop outside the rails, and the current through
 *   the diodes is what decides harm (Microchip AN AVR182 keeps it ≤ 1 mA).
 */

import { THERMAL_VOLTAGE, forwardCurrent, type ExponentialBranch } from "../circuit/junction";

export type ElectricalProfile = {
  readonly id: string;
  /** Chip, as on the datasheet the numbers come from. */
  readonly part: string;
  readonly source: string;
  /** Supply the numbers hold for. */
  readonly vcc: number;
  /** Driver small-signal resistance: typical (simulated) and worst case (datasheet guarantees). */
  readonly outputOhms: { readonly high: number; readonly low: number };
  readonly outputOhmsWorst: { readonly high: number; readonly low: number };
  /** Current at which the driver saturates (a pin shorted to the other rail), typical. */
  readonly outputShortAmps: number;
  readonly input: {
    /** Guaranteed: LOW at or below `lowMax` × Vcc, HIGH at or above `highMin` × Vcc. */
    readonly lowMax: number;
    readonly highMin: number;
    /** Typical Schmitt-trigger switching points as fractions of Vcc (rising, falling). */
    readonly rising: number;
    readonly falling: number;
  };
  /** The most a pin may be at (V), however small the current: for the chips that do not take 5 V. */
  readonly maxPinVolts?: number;
  readonly pullupOhms: { readonly min: number; readonly typ: number; readonly max: number };
  /** Pull-down (RP2040; the AVR has none). */
  readonly pulldownOhms?: { readonly min: number; readonly typ: number; readonly max: number };
  readonly clamp: {
    /** Clamp-diode forward voltage at about 1 mA. */
    readonly forwardVolts: number;
    /** Injection current kept to this by design practice (AN AVR182). */
    readonly recommendedAmps: number;
  };
  readonly current: {
    /** Per pin: the datasheet's test current (fine to use continuously). */
    readonly recommendedAmps: number;
    /** Per pin: absolute maximum; beyond it a real chip is damaged. */
    readonly absoluteAmps: number;
    /** Through all Vcc or all GND pins together. */
    readonly supplyAmps: number;
    /** Sums the datasheet limits per group of port pins (`B0`…). */
    readonly groups: readonly {
      readonly name: string;
      readonly ports: readonly string[];
      readonly maxAmps: number;
    }[];
  };
};

const range = (port: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${port}${from + i}`);

/** ATmega328P at 5 V, 25 °C (Microchip DS40002061, §28 "Electrical characteristics"). */
export const ATMEGA328P: ElectricalProfile = {
  id: "atmega328p",
  part: "ATmega328P",
  source:
    "Microchip DS40002061B: Table 28-1 (DC), §28.2 notes (port groups), Fig. 14-1 (I/O pin), " +
    "typical-characteristics curves (§29); AN AVR182 (clamp current)",
  vcc: 5,
  // V_OH ≥ 4.2 V and V_OL ≤ 0.9 V at 20 mA (worst: 40 Ω / 45 Ω); typical curves ≈ 4.5 V / 0.5 V.
  outputOhms: { high: 25, low: 25 },
  outputOhmsWorst: { high: 40, low: 45 },
  // A shorted pin: about 100 mA typical (far past the 40 mA rating either way).
  outputShortAmps: 0.1,
  // Guaranteed V_IL ≤ 0.3 Vcc, V_IH ≥ 0.6 Vcc; typical switching ≈ 2.6 V rising, 2.2 V falling.
  input: { lowMax: 0.3, highMin: 0.6, rising: 0.52, falling: 0.44 },
  pullupOhms: { min: 20e3, typ: 35e3, max: 50e3 },
  clamp: { forwardVolts: 0.6, recommendedAmps: 0.001 },
  current: {
    recommendedAmps: 0.02,
    absoluteAmps: 0.04,
    supplyAmps: 0.2,
    groups: [
      { name: "C0–C5", ports: range("C", 0, 5), maxAmps: 0.1 },
      { name: "B0–B5, D5–D7", ports: [...range("B", 0, 5), ...range("D", 5, 7)], maxAmps: 0.1 },
      { name: "D0–D4", ports: range("D", 0, 4), maxAmps: 0.1 },
    ],
  },
};

/**
 * ATmega2560 at 5 V, 25 °C (Microchip DS40002211, §31 "Electrical characteristics"): the same pin
 * as the ATmega328P's, with its own limits for the port groups.
 */
export const ATMEGA2560: ElectricalProfile = {
  ...ATMEGA328P,
  id: "atmega2560",
  part: "ATmega2560",
  source: "Microchip DS40002211A: Table 31-1 (DC) and its notes 3 and 4 (port groups)",
  current: {
    ...ATMEGA328P.current,
    groups: [
      {
        name: "A0–A7, G2, J0–J7",
        ports: [...range("A", 0, 7), "G2", ...range("J", 0, 7)],
        maxAmps: 0.2,
      },
      {
        name: "C0–C7, D0–D7, G0–G1, L0–L7",
        ports: [...range("C", 0, 7), ...range("D", 0, 7), ...range("G", 0, 1), ...range("L", 0, 7)],
        maxAmps: 0.2,
      },
      {
        name: "B0–B7, G3–G4, H0–H7",
        ports: [...range("B", 0, 7), ...range("G", 3, 4), ...range("H", 0, 7)],
        maxAmps: 0.2,
      },
      { name: "E0–E7, G5", ports: [...range("E", 0, 7), "G5"], maxAmps: 0.1 },
      { name: "F0–F7, K0–K7", ports: [...range("F", 0, 7), ...range("K", 0, 7)], maxAmps: 0.1 },
    ],
  },
};

/**
 * RP2040 at 3.3 V, 25 °C, its pins at the drive strength they start with (4 mA; RP2040 datasheet, "Pin
 * Specifications"). The strength is what the voltage levels are promised at, not a limit: a pin
 * gives more, at a worse level. The datasheet limits the sum over all pins, to 50 mA.
 */
export const RP2040_PROFILE: ElectricalProfile = {
  id: "rp2040",
  part: "RP2040",
  source:
    "Raspberry Pi RP2040 datasheet, §5.5.3 (pin specifications, IO electrical characteristics)",
  vcc: 3.3,
  // V_OH ≥ 2.62 V and V_OL ≤ 0.5 V at the set strength (worst: 170 Ω / 125 Ω); typical ≈ 40 Ω.
  outputOhms: { high: 40, low: 40 },
  outputOhmsWorst: { high: 170, low: 125 },
  outputShortAmps: 0.04,
  // Guaranteed V_IL ≤ 0.8 V, V_IH ≥ 2.0 V; hysteresis ≥ 0.2 V.
  input: { lowMax: 0.8 / 3.3, highMin: 2 / 3.3, rising: 1.55 / 3.3, falling: 1.3 / 3.3 },
  maxPinVolts: 3.8, // IOVDD + 0.5 V
  pullupOhms: { min: 50e3, typ: 60e3, max: 80e3 },
  pulldownOhms: { min: 50e3, typ: 60e3, max: 80e3 },
  clamp: { forwardVolts: 0.6, recommendedAmps: 0.001 },
  current: { recommendedAmps: 0.012, absoluteAmps: 0.05, supplyAmps: 0.05, groups: [] },
};

/**
 * ESP32 at 3.3 V, 25 °C, its pins at the drive strength they start with (the third of four, about 20 mA).
 * At the greatest strength the datasheet gives 40 mA at V_OH = 2.64 V and 28 mA at V_OL = 0.495 V; half of it
 * is what the resistances here come from. It names no limit for one pin, only the sum of all: the 40 mA
 * are the most a pin is specified for.
 */
export const ESP32_PROFILE: ElectricalProfile = {
  id: "esp32",
  part: "ESP32",
  source:
    "Espressif ESP32 datasheet v5.3: Table 5-1 (limits), Table 5-3 (DC), IO_MUX notes (strength)",
  vcc: 3.3,
  outputOhms: { high: 30, low: 32 },
  outputOhmsWorst: { high: 66, low: 66 },
  outputShortAmps: 0.06,
  // Guaranteed V_IL ≤ 0.25 VDD, V_IH ≥ 0.75 VDD. The switching points are not given: about the middle.
  input: { lowMax: 0.25, highMin: 0.75, rising: 0.52, falling: 0.44 },
  maxPinVolts: 3.6, // VDD + 0.3 V
  // 45 kΩ typical; the datasheet gives no range (± 50 % assumed).
  pullupOhms: { min: 22e3, typ: 45e3, max: 68e3 },
  pulldownOhms: { min: 22e3, typ: 45e3, max: 68e3 },
  clamp: { forwardVolts: 0.6, recommendedAmps: 0.001 },
  current: { recommendedAmps: 0.02, absoluteAmps: 0.04, supplyAmps: 1.2, groups: [] },
};

export const ELECTRICAL_PROFILES: readonly ElectricalProfile[] = [
  ATMEGA328P,
  ATMEGA2560,
  RP2040_PROFILE,
  ESP32_PROFILE,
];

export function electricalProfile(id: string): ElectricalProfile | undefined {
  return ELECTRICAL_PROFILES.find((profile) => profile.id === id);
}

/** What a pin is doing, from the chip's direction (DDR) and output (PORT) bits. */
export type PinMode = "input" | "input-pullup" | "input-pulldown" | "output-low" | "output-high";

/**
 * `pullUpsDisabled` is the global PUD bit (MCUCR.4): with it set, INPUT_PULLUP is a plain input.
 */
export function pinMode(ddr: boolean, port: boolean, pullUpsDisabled = false): PinMode {
  if (ddr) return port ? "output-high" : "output-low";
  return port && !pullUpsDisabled ? "input-pullup" : "input";
}

/**
 * What the pin drives into the circuit (the clamp diodes are always there besides, see
 * `clampCurrent`). `shortAmps` is where a driver saturates; a pull-up does not saturate in practice.
 */
export type PinDrive =
  | {
      readonly kind: "source";
      readonly volts: number;
      readonly ohms: number;
      readonly shortAmps?: number;
    }
  | { readonly kind: "high-z" };

export function pinDrive(mode: PinMode, profile: ElectricalProfile, vcc = profile.vcc): PinDrive {
  switch (mode) {
    case "output-high":
      return {
        kind: "source",
        volts: vcc,
        ohms: profile.outputOhms.high,
        shortAmps: profile.outputShortAmps,
      };
    case "output-low":
      return {
        kind: "source",
        volts: 0,
        ohms: profile.outputOhms.low,
        shortAmps: profile.outputShortAmps,
      };
    case "input-pullup":
      return { kind: "source", volts: vcc, ohms: profile.pullupOhms.typ };
    case "input-pulldown":
      return profile.pulldownOhms
        ? { kind: "source", volts: 0, ohms: profile.pulldownOhms.typ }
        : { kind: "high-z" };
    case "input":
      return { kind: "high-z" };
  }
}

/**
 * Current out of the pin into the circuit when the pin sits at `pinVolts` (positive: sourcing).
 * The driver is `I = I_sc · tanh(ΔV / (R · I_sc))`: `ΔV / R` for small currents, smoothly limited
 * to the short-circuit current — continuous with a continuous derivative, as Newton needs.
 */
export function driveCurrent(drive: PinDrive, pinVolts: number): number {
  if (drive.kind === "high-z") return 0;
  const dv = drive.volts - pinVolts;
  if (drive.shortAmps === undefined) return dv / drive.ohms;
  return drive.shortAmps * Math.tanh(dv / (drive.ohms * drive.shortAmps));
}

/**
 * The driver's current out of the pin and its slope d(current)/d(pin volts), for Newton's method:
 * the circuit stamps `I ≈ i + slope · (v − v0)` around the present guess `v0`.
 */
export function driveCurrentSlope(drive: PinDrive, pinVolts: number): { i: number; slope: number } {
  if (drive.kind === "high-z") return { i: 0, slope: 0 };
  const dv = drive.volts - pinVolts;
  if (drive.shortAmps === undefined) return { i: dv / drive.ohms, slope: -1 / drive.ohms };
  const t = Math.tanh(dv / (drive.ohms * drive.shortAmps));
  return { i: drive.shortAmps * t, slope: -(1 - t * t) / drive.ohms };
}

/** Emission coefficient of an on-chip junction. */
const CLAMP_N = 1.5;
/** Series resistance of a clamp diode (Ω): its silicon and the pin's ESD resistor. */
const CLAMP_SERIES_OHMS = 20;

/**
 * One clamp diode as a junction with series resistance (ADR 013 §2), scaled to pass
 * `recommendedAmps` at `forwardVolts` beyond the rail: Newton-safe, because the series resistance
 * bounds its slope (a pure exponential would not converge from a guess far past the rail).
 */
export function clampBranch(profile: ElectricalProfile): ExponentialBranch {
  const a = CLAMP_N * THERMAL_VOLTAGE;
  const amps = profile.clamp.recommendedAmps;
  const junction = profile.clamp.forwardVolts - amps * CLAMP_SERIES_OHMS;
  return { is: amps / Math.expm1(junction / a), n: CLAMP_N, rs: CLAMP_SERIES_OHMS };
}

/**
 * Current into the pin through its clamp diodes, and its slope, when the pin sits at `pinVolts`
 * (positive: into the pin, on to Vcc; negative: out of the pin, from GND). Far inside the rails
 * the diodes are off and only their tiny leakage is computed (no Lambert W).
 */
export function clampCurrentSlope(
  pinVolts: number,
  branch: ExponentialBranch,
  vcc: number,
): { i: number; slope: number } {
  const side = (v: number) => {
    const a = branch.n * THERMAL_VOLTAGE;
    if (v < 0.2) {
      // Below 0.2 V the current is under a nanoamp: the series resistance changes nothing.
      const e = Math.exp(Math.max(v, -40 * a) / a);
      return { i: branch.is * (e - 1), g: (branch.is * e) / a };
    }
    const { i, g } = forwardCurrent(v, branch);
    return { i, g };
  };
  // The upper diode's reverse leakage at 0 V is taken out: a pin between the rails draws exactly
  // nothing (else an open input would be pushed up by a fraction of a nanoamp into its 1 GΩ leak).
  const up = side(pinVolts - vcc);
  const upAtZero = side(-vcc).i;
  const down = side(-pinVolts);
  return { i: up.i - upAtZero - down.i, slope: up.g + down.g };
}

/**
 * Current through the clamp diodes when something outside holds the pin at `pinVolts` (positive:
 * into the pin, towards Vcc; negative: out of the pin, from GND): diodes that pass
 * `recommendedAmps` at `forwardVolts` beyond the rail.
 */
export function clampCurrent(pinVolts: number, profile: ElectricalProfile, vcc = profile.vcc) {
  return clampCurrentSlope(pinVolts, clampBranch(profile), vcc).i;
}

export type PinRead = {
  readonly level: boolean;
  /**
   * False when the voltage is inside the guaranteed band (another chip, or this one when warmer,
   * may read the other value) or the pin floats: the studio warns.
   */
  readonly defined: boolean;
};

/**
 * The logic level the chip reads (typical Schmitt trigger: rises above `rising`, falls below
 * `falling`). `previous` is what it read last time; `floating` means nothing in the circuit sets
 * the voltage (a real floating pin reads noise: the model keeps the last value and warns).
 */
export function readPin(
  volts: number,
  profile: ElectricalProfile,
  previous: boolean,
  { vcc = profile.vcc, floating = false }: { vcc?: number; floating?: boolean } = {},
): PinRead {
  if (floating) return { level: previous, defined: false };
  const level = previous
    ? volts > profile.input.falling * vcc
    : volts >= profile.input.rising * vcc;
  const defined = volts <= profile.input.lowMax * vcc || volts >= profile.input.highMin * vcc;
  return { level, defined };
}

export type PinStress = "ok" | "over-recommended" | "over-absolute";

/** Current through one pin's driver (either direction) against the datasheet. */
export function pinCurrentStress(amps: number, profile: ElectricalProfile): PinStress {
  const a = Math.abs(amps);
  if (a > profile.current.absoluteAmps) return "over-absolute";
  if (a > profile.current.recommendedAmps) return "over-recommended";
  return "ok";
}

/**
 * Current through the clamp diodes: above 1 mA the design leans on them (AN AVR182 limit); above
 * the pin's absolute rating it would damage the chip (or back-power its supply).
 */
export function clampCurrentStress(amps: number, profile: ElectricalProfile): PinStress {
  const a = Math.abs(amps);
  if (a > profile.current.absoluteAmps) return "over-absolute";
  if (a > profile.clamp.recommendedAmps) return "over-recommended";
  return "ok";
}

export type ChipStressIssue = {
  readonly what: string;
  readonly amps: number;
  readonly maxAmps: number;
};

/**
 * Sums of pin currents against the group and supply limits. `currents` maps a port pin (`B5`) to
 * the current out of the chip (positive: the pin sources, negative: it sinks).
 */
export function chipCurrentIssues(
  currents: ReadonlyMap<string, number>,
  profile: ElectricalProfile,
): ChipStressIssue[] {
  const issues: ChipStressIssue[] = [];
  const sums = (amps: Iterable<number>) => {
    let sourced = 0;
    let sunk = 0;
    for (const i of amps) {
      if (i > 0) sourced += i;
      else sunk -= i;
    }
    return { sourced, sunk };
  };
  for (const group of profile.current.groups) {
    const { sourced, sunk } = sums(group.ports.map((port) => currents.get(port) ?? 0));
    const worst = Math.max(sourced, sunk);
    if (worst > group.maxAmps)
      issues.push({ what: `pins ${group.name}`, amps: worst, maxAmps: group.maxAmps });
  }
  const { sourced, sunk } = sums(currents.values());
  if (sourced > profile.current.supplyAmps)
    issues.push({ what: "the Vcc pins", amps: sourced, maxAmps: profile.current.supplyAmps });
  if (sunk > profile.current.supplyAmps)
    issues.push({ what: "the GND pins", amps: sunk, maxAmps: profile.current.supplyAmps });
  return issues;
}
