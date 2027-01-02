/**
 * Warnings about pins that are not like the others (the ESP32, Day 53): pins that only read, pins the chip
 * looks at while it starts, and pins its own flash memory hangs on. The board file says which (`caution`);
 * sources: ESP32 datasheet 5.3, sections 2.2 (pins), 3 (boot configuration).
 */
import { formatQuantity } from "../circuit/quantities";
import { solveCircuitDc } from "../circuit/dc";
import type { CircuitInput } from "../circuit/netlist";
import { componentFor } from "../parts/registry";
import { driveProps, encodePins } from "../parts/pin-drive";
import { ioPinsOf, type BoardDefinition } from "./board";
import { readPin, type ElectricalProfile, type PinMode } from "./electrical";
import type { McuChip } from "./avr-chip";
import type { PinWarning } from "./pin-warnings";

/** The pull resistors the chip holds its strapping pins with until the sketch sets them up. */
const START_PULLS: ReadonlyMap<string, PinMode> = new Map([
  ["IO0", "input-pullup"],
  ["IO2", "input-pulldown"],
  ["IO5", "input-pullup"],
  ["IO12", "input-pulldown"],
  ["IO15", "input-pullup"],
]);

/** The levels at the start that keep a sketch from running. GPIO 2, 5 and 15 only matter for uploads and logs. */
const WRONG_AT_START: Readonly<Record<string, { readonly level: boolean; readonly why: string }>> =
  {
    IO0: {
      level: false,
      why: "A real ESP32 then waits for an upload and does not run your sketch. Leave GPIO 0 free or HIGH at the start, or use another pin.",
    },
    IO12: {
      level: true,
      why: "A real ESP32 then gives its flash memory 1.8 V instead of 3.3 V, and most boards do not start. Keep GPIO 12 LOW at the start, or use another pin.",
    },
  };

/**
 * What the strapping pins are at when the board starts: the circuit at rest, with no sketch running yet and
 * the chip's own pull resistors on.
 */
export function startWarnings(
  input: CircuitInput,
  part: { readonly id: string; readonly designator: string },
  board: BoardDefinition,
  profile: ElectricalProfile,
  wired: ReadonlySet<string>,
): PinWarning[] {
  const asked = board.pins.filter(
    (pin) => pin.caution === "strapping" && WRONG_AT_START[pin.id] && wired.has(pin.id),
  );
  if (asked.length === 0) return [];
  const drive = Object.fromEntries(
    driveProps(encodePins(ioPinsOf(board), START_PULLS)).map(({ key, value }) => [key, value]),
  );
  const solved = solveCircuitDc(
    {
      ...input,
      parts: input.parts.map((p) =>
        p.id === part.id ? { ...p, props: { ...p.props, ...drive } } : p,
      ),
    },
    componentFor,
  );
  if (!solved.ok) return []; // the run itself says what is wrong with the circuit
  const volts = solved.parts.find((p) => p.id === part.id)?.readouts;
  return asked.flatMap(({ id }) => {
    const v = volts?.find((r) => r.key === `v_${id}`)?.value;
    const wrong = WRONG_AT_START[id]!;
    if (v === undefined) return [];
    const read = readPin(v, profile, false);
    if (!read.defined || read.level !== wrong.level) return [];
    return [
      {
        key: `${part.id}:start:${id}`,
        part: part.id,
        severity: "warning" as const,
        message: `${part.designator} pin ${id} is ${wrong.level ? "HIGH" : "LOW"} (${formatQuantity(v, "voltage", 3)}) when the board starts. ${wrong.why}`,
      },
    ];
  });
}

const FLASH = ["IO6", "IO7", "IO8", "IO9", "IO10", "IO11"];

/** Pins used for what they cannot or must not do. */
export function misuseWarnings(board: {
  readonly part: string;
  readonly designator: string;
  readonly chip: Pick<McuChip, "refused" | "inUse" | "problems">;
  readonly wiredPins: ReadonlySet<string>;
}): PinWarning[] {
  const { part, designator, chip, wiredPins } = board;
  const used = chip.inUse?.();
  if (!used) return [];
  const found: PinWarning[] = [];
  for (const [id, what] of chip.refused?.() ?? []) {
    const n = id.slice(2);
    found.push({
      key: `${part}:refused:${id}:${what}`,
      part,
      severity: "warning",
      message:
        what === "output"
          ? `${designator} pin ${id} can only read: GPIO 34 to 39 have no output, so pinMode(${n}, OUTPUT) does nothing. Use another pin, for example GPIO 4, 13, 18 or 23.`
          : `${designator} pin ${id} has no pull resistor: GPIO 34 to 39 only read, so INPUT_PULLUP and INPUT_PULLDOWN do nothing there. Add a 10 kΩ resistor to 3.3 V or GND, or use another pin.`,
    });
  }
  for (const { key, message } of chip.problems?.() ?? []) {
    found.push({
      key: `${part}:${key}`,
      part,
      severity: "warning",
      message: `${designator}: ${message}`,
    });
  }
  const flash = FLASH.find((id) => used.includes(id) || wiredPins.has(id));
  if (flash) {
    found.push({
      key: `${part}:flash`,
      part,
      severity: "warning",
      message: `${designator} pin ${flash} belongs to the board's own flash memory, like all of GPIO 6 to 11: with something else on it a real ESP32 crashes or does not start. Use another pin, for example GPIO 4, 13, 18 or 23.`,
    });
  }
  return found;
}
