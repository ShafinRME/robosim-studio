/**
 * What a board's program drives on its I/O pins, as numbers a part can hold (ADR 029, ADR 039 §3):
 * two bits a pin, 24 pins to a number (a double keeps 53 bits exactly). An Uno or Nano needs one,
 * `drive`; the Mega's 70 pins take three: `drive`, `drive2`, `drive3`.
 */
import type { PinMode } from "../mcu/electrical";

export const PINS_PER_DRIVE = 24;
/** Pin mode ↔ its two bits. 0 = input, the state after reset. */
const MODE_CODES: readonly PinMode[] = ["input", "input-pullup", "output-low", "output-high"];

/** One number for every 24 pins, first pin lowest. */
export type Drive = readonly number[];

/** The part property that holds number `index`. */
export const driveKey = (index: number): string => (index === 0 ? "drive" : `drive${index + 1}`);

/** How many numbers `pins` pins take. */
export const driveWords = (pins: number): number => Math.ceil(pins / PINS_PER_DRIVE);

/** The drive of `ioPins` in these modes (pins not named are inputs). */
export function encodePins(ioPins: readonly string[], modes: ReadonlyMap<string, PinMode>): Drive {
  const words = new Array<number>(driveWords(ioPins.length)).fill(0);
  ioPins.forEach((pin, i) => {
    const code = MODE_CODES.indexOf(modes.get(pin) ?? "input");
    const word = Math.floor(i / PINS_PER_DRIVE);
    words[word] = words[word]! + code * 4 ** (i % PINS_PER_DRIVE);
  });
  return words;
}

/** The mode of I/O pin `index`. */
export function pinModeOf(drive: Drive, index: number): PinMode {
  const word = drive[Math.floor(index / PINS_PER_DRIVE)] ?? 0;
  return MODE_CODES[Math.floor(word / 4 ** (index % PINS_PER_DRIVE)) % 4] ?? "input";
}

/** The part properties to set for a drive. */
export const driveProps = (drive: Drive): { key: string; value: number }[] =>
  drive.map((value, index) => ({ key: driveKey(index), value }));
