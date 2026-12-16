/**
 * The pin ↔ circuit bridge (ADR 028 §2): what a microcontroller pin does to the circuit, what the
 * chip reads back, and when a real chip would be harmed. Pure functions over a datasheet profile;
 * the co-simulation (ADR 028 §3) calls them at every sync point.
 *
 * Model (per pin, from its DDR/PORT bits):
 * - output: a voltage source (Vcc or 0 V) behind the driver's output resistance, so a heavy load
 *   pulls the pin away from the rail as on the real chip;
 * - INPUT_PULLUP: Vcc behind the internal pull-up resistor;
 * - input: high impedance (no current; leakage of ≤ 1 µA is left out).
 * Reading: below V_IL → LOW, above V_IH → HIGH; in between the chip keeps the last value it read
 * (deterministic stand-in for the real, unspecified threshold) and the studio warns.
 */

export type ElectricalProfile = {
  readonly id: string;
  /** Chip, as on the datasheet the numbers come from. */
  readonly part: string;
  readonly source: string;
  /** Supply the numbers hold for. */
  readonly vcc: number;
  /** Driver output resistance: typical (used to simulate) and worst case (datasheet min/max). */
  readonly outputOhms: { readonly high: number; readonly low: number };
  readonly outputOhmsWorst: { readonly high: number; readonly low: number };
  /** Input thresholds as fractions of Vcc: LOW at or below `lowMax`, HIGH at or above `highMin`. */
  readonly input: { readonly lowMax: number; readonly highMin: number };
  readonly pullupOhms: { readonly min: number; readonly typ: number; readonly max: number };
  /** A pin may sit this far outside 0 … Vcc before its protection diodes conduct (absolute max). */
  readonly clampVolts: number;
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
  source: "Microchip DS40002061B, Table 28-1 and §28.2 notes; Fig. 29-x typical I/O curves",
  vcc: 5,
  // V_OH ≥ 4.2 V and V_OL ≤ 0.9 V at 20 mA (worst: 40 Ω / 45 Ω); typical curves ≈ 4.5 V / 0.5 V.
  outputOhms: { high: 25, low: 25 },
  outputOhmsWorst: { high: 40, low: 45 },
  input: { lowMax: 0.3, highMin: 0.6 },
  pullupOhms: { min: 20e3, typ: 35e3, max: 50e3 },
  clampVolts: 0.5,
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

export const ELECTRICAL_PROFILES: readonly ElectricalProfile[] = [ATMEGA328P];

export function electricalProfile(id: string): ElectricalProfile | undefined {
  return ELECTRICAL_PROFILES.find((profile) => profile.id === id);
}

/** What a pin is doing, from the chip's direction (DDR) and output (PORT) bits. */
export type PinMode = "input" | "input-pullup" | "output-low" | "output-high";

export function pinMode(ddr: boolean, port: boolean): PinMode {
  if (ddr) return port ? "output-high" : "output-low";
  return port ? "input-pullup" : "input";
}

/** What the pin puts into the circuit: a source behind a resistance, or nothing (high impedance). */
export type PinDrive =
  | { readonly kind: "source"; readonly volts: number; readonly ohms: number }
  | { readonly kind: "high-z" };

export function pinDrive(mode: PinMode, profile: ElectricalProfile, vcc = profile.vcc): PinDrive {
  switch (mode) {
    case "output-high":
      return { kind: "source", volts: vcc, ohms: profile.outputOhms.high };
    case "output-low":
      return { kind: "source", volts: 0, ohms: profile.outputOhms.low };
    case "input-pullup":
      return { kind: "source", volts: vcc, ohms: profile.pullupOhms.typ };
    case "input":
      return { kind: "high-z" };
  }
}

export type PinRead = {
  readonly level: boolean;
  /** False when the voltage is between the thresholds or the pin floats: the studio warns. */
  readonly defined: boolean;
};

/**
 * The logic level the chip reads from the pin's voltage. `previous` is what it read last time (kept
 * between the thresholds); `floating` means nothing in the circuit sets the voltage.
 */
export function readPin(
  volts: number,
  profile: ElectricalProfile,
  previous: boolean,
  { vcc = profile.vcc, floating = false }: { vcc?: number; floating?: boolean } = {},
): PinRead {
  if (floating) return { level: previous, defined: false };
  if (volts <= profile.input.lowMax * vcc) return { level: false, defined: true };
  if (volts >= profile.input.highMin * vcc) return { level: true, defined: true };
  return { level: previous, defined: false };
}

export type PinStress = "ok" | "over-recommended" | "over-absolute";

/** Current through one pin (either direction) against the datasheet. */
export function pinCurrentStress(amps: number, profile: ElectricalProfile): PinStress {
  const a = Math.abs(amps);
  if (a > profile.current.absoluteAmps) return "over-absolute";
  if (a > profile.current.recommendedAmps) return "over-recommended";
  return "ok";
}

/** A pin pushed outside 0 … Vcc by more than the clamp: the protection diodes conduct (harm). */
export function pinVoltageStress(
  volts: number,
  profile: ElectricalProfile,
  vcc = profile.vcc,
): "ok" | "over-absolute" {
  return volts > vcc + profile.clampVolts || volts < -profile.clampVolts ? "over-absolute" : "ok";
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
  for (const group of profile.current.groups) {
    let sourced = 0;
    let sunk = 0;
    for (const port of group.ports) {
      const i = currents.get(port) ?? 0;
      if (i > 0) sourced += i;
      else sunk -= i;
    }
    const worst = Math.max(sourced, sunk);
    if (worst > group.maxAmps)
      issues.push({ what: `pins ${group.name}`, amps: worst, maxAmps: group.maxAmps });
  }
  let sourced = 0;
  let sunk = 0;
  for (const i of currents.values()) {
    if (i > 0) sourced += i;
    else sunk -= i;
  }
  if (sourced > profile.current.supplyAmps)
    issues.push({ what: "the Vcc pins", amps: sourced, maxAmps: profile.current.supplyAmps });
  if (sunk > profile.current.supplyAmps)
    issues.push({ what: "the GND pins", amps: sunk, maxAmps: profile.current.supplyAmps });
  return issues;
}
