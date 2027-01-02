/**
 * Warnings about a running board's pins (ADR 028 §2, Day 35): what would stress or damage a real
 * ATmega328P, or make it read an input unreliably. Pure: from the pins' modes and voltages (against
 * the board's GND) it finds the conditions the datasheet warns about, in plain words with the
 * values. The co-simulation evaluates them as the circuit runs and reports each one once.
 */
import { formatQuantity } from "../circuit/quantities";
import type { AnalogRead } from "./avr-chip";
import {
  ATMEGA328P,
  chipCurrentIssues,
  clampBranch,
  clampCurrentSlope,
  clampCurrentStress,
  driveCurrentSlope,
  pinCurrentStress,
  pinDrive,
  readPin,
  type ElectricalProfile,
  type PinMode,
} from "./electrical";

export type PinWarning = {
  /** Stable key: a warning with the same key is reported once per run. */
  readonly key: string;
  readonly part: string;
  /** "error": a real chip would be damaged; "warning": outside what it should do. */
  readonly severity: "error" | "warning";
  readonly message: string;
};

/** One I/O pin as the circuit sees it now. */
export type PinState = {
  /** Board pin id ("D13"). */
  readonly id: string;
  /** Port pin ("B5"), for the group limits. */
  readonly port: string;
  readonly mode: PinMode;
  /** Volts against the board's GND. */
  readonly volts: number;
};

/** An input must sit in the unreliable band this long (s) before it is warned about. */
export const UNDEFINED_INPUT_HOLD = 0.1;

const amps = (value: number) => formatQuantity(Math.abs(value), "current", 3);
const volts = (value: number) => formatQuantity(value, "voltage", 3);

/** Below this (V) nothing drives the AREF pin; closer than this to the reference it does no harm. */
const AREF_DRIVEN = 0.1;
/** Lowest external reference the datasheet allows (V, table 28-16). */
const AREF_MIN = 1;

/**
 * What is wrong with the reference of an `analogRead` (ADR 035 §4), from the reading and the
 * voltages of the AREF pin and the supply at that moment (V against the board's GND). One at most.
 */
export function referenceWarning(
  board: { readonly part: string; readonly designator: string },
  read: Pick<AnalogRead, "source" | "reference">,
  aref: number,
  supply: number,
): PinWarning | null {
  const name = board.designator;
  const warn = (what: string, severity: PinWarning["severity"], message: string): PinWarning => ({
    key: `${board.part}:aref:${what}`,
    part: board.part,
    severity,
    message,
  });
  if (aref > supply + AREF_DRIVEN || aref < -AREF_DRIVEN) {
    return warn(
      "range",
      "error",
      `${name}'s AREF pin is at ${volts(aref)}: it must stay between 0 V and the 5 V supply, or a real chip would be damaged.`,
    );
  }
  if (read.source === "aref") {
    if (aref < AREF_DRIVEN) {
      return warn(
        "missing",
        "warning",
        `${name} reads with analogReference(EXTERNAL), but nothing drives its AREF pin: the readings mean nothing. Wire your reference voltage to AREF.`,
      );
    }
    if (aref < AREF_MIN) {
      return warn(
        "low",
        "warning",
        `${name}'s AREF pin is at ${volts(aref)}: a reference below ${volts(AREF_MIN)} gives unreliable readings on a real chip.`,
      );
    }
    return null;
  }
  if (aref > AREF_DRIVEN && Math.abs(aref - read.reference) > AREF_DRIVEN) {
    const own = read.source === "internal" ? "INTERNAL" : "DEFAULT";
    return warn(
      "short",
      "error",
      `${name}'s AREF pin is wired to ${volts(aref)}, but the sketch reads with the ${own} reference: a real chip joins its own reference to that pin, a short circuit that can damage it. Call analogReference(EXTERNAL) before the first analogRead().`,
    );
  }
  return null;
}

/**
 * The conditions true right now. `undefinedFor(pin)`: how long (s) that input has been in the
 * unreliable band (0.3–0.6 Vcc), kept by the caller.
 */
export function pinWarnings(
  board: { readonly part: string; readonly designator: string },
  pins: readonly PinState[],
  undefinedFor: (pin: string) => number,
  profile: ElectricalProfile = ATMEGA328P,
): PinWarning[] {
  const found: PinWarning[] = [];
  const name = board.designator;
  const clamp = clampBranch(profile);
  const recommended = formatQuantity(profile.current.recommendedAmps, "current");
  const absolute = formatQuantity(profile.current.absoluteAmps, "current");
  const currents = new Map<string, number>();

  for (const pin of pins) {
    const driver = driveCurrentSlope(pinDrive(pin.mode, profile), pin.volts).i;
    currents.set(pin.port, driver);
    const verb = driver >= 0 ? "supplies" : "sinks";
    switch (pinCurrentStress(driver, profile)) {
      case "over-absolute":
        found.push({
          key: `${board.part}:pin:${pin.id}:absolute`,
          part: board.part,
          severity: "error",
          message: `${name} pin ${pin.id} ${verb} ${amps(driver)}: above its ${absolute} absolute maximum. A real ${profile.part} would be damaged — add a series resistor (220 Ω or more for an LED).`,
        });
        break;
      case "over-recommended":
        found.push({
          key: `${board.part}:pin:${pin.id}:recommended`,
          part: board.part,
          severity: "warning",
          message: `${name} pin ${pin.id} ${verb} ${amps(driver)}: more than the ${recommended} a pin should carry for long (${absolute} damages it). Use a larger resistor.`,
        });
        break;
      case "ok":
        break;
    }

    const clamped = clampCurrentSlope(pin.volts, clamp, profile.vcc).i;
    const supply = formatQuantity(profile.vcc, "voltage");
    const stress = clampCurrentStress(clamped, profile);
    const above = pin.volts > profile.vcc;
    // A 5 V signal on a 3.3 V chip: what to do about it is always the same.
    const advice =
      above && profile.vcc < 5
        ? `Its pins take ${supply}, never 5 V: bring a 5 V signal down with a voltage divider (1 kΩ and 2 kΩ) or a level shifter, and wire pull-up resistors to 3.3 V.`
        : null;
    if (stress !== "ok") {
      const side = above ? `above ${supply}` : "below 0 V";
      found.push({
        key: `${board.part}:clamp:${pin.id}:${stress}`,
        part: board.part,
        severity: stress === "over-absolute" ? "error" : "warning",
        message:
          stress === "over-absolute"
            ? `${name} pin ${pin.id} is driven ${side} (${volts(pin.volts)}): its protection diode carries ${amps(clamped)}, which would damage a real chip. ${advice ?? "Add a series resistor."}`
            : `${name} pin ${pin.id} is driven ${side} (${volts(pin.volts)}): its protection diode carries ${amps(clamped)}. ${advice ?? `Keep that under ${formatQuantity(profile.clamp.recommendedAmps, "current")} with a larger series resistor.`}`,
      });
    }

    if (stress === "ok" && advice && pin.volts > (profile.maxPinVolts ?? Infinity)) {
      found.push({
        key: `${board.part}:volts:${pin.id}`,
        part: board.part,
        severity: "warning",
        message: `${name} pin ${pin.id} is at ${volts(pin.volts)}: a real ${profile.part} allows ${volts(profile.maxPinVolts!)} at most. ${advice}`,
      });
    }

    if (
      pin.mode.startsWith("input") &&
      !readPin(pin.volts, profile, false).defined &&
      undefinedFor(pin.id) >= UNDEFINED_INPUT_HOLD
    ) {
      const low = formatQuantity(profile.input.lowMax * profile.vcc, "voltage");
      const high = formatQuantity(profile.input.highMin * profile.vcc, "voltage");
      found.push({
        key: `${board.part}:level:${pin.id}`,
        part: board.part,
        severity: "warning",
        message: `${name} pin ${pin.id} is at ${volts(pin.volts)}, between ${low} and ${high}: a real chip may read it as HIGH or LOW. Pull it clearly towards 0 V or ${supply}.`,
      });
    }
  }

  for (const issue of chipCurrentIssues(currents, profile)) {
    found.push({
      key: `${board.part}:group:${issue.what}`,
      part: board.part,
      severity: "error",
      message: `${name}: ${issue.what} together carry ${amps(issue.amps)}, above the ${formatQuantity(issue.maxAmps, "current")} the ${profile.part} allows. Drive fewer loads at once, or use transistors.`,
    });
  }

  // The worse warning of a pin hides its milder one.
  const keys = new Set(found.map((w) => w.key));
  return found.filter(
    (w) =>
      !(
        (w.key.endsWith(":recommended") && keys.has(w.key.replace(":recommended", ":absolute"))) ||
        (w.key.endsWith(":over-recommended") &&
          keys.has(w.key.replace(":over-recommended", ":over-absolute")))
      ),
  );
}
