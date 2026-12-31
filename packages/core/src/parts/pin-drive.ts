/**
 * What a board's program drives on its I/O pins, as numbers a part can hold (ADR 029, ADR 039 §3):
 * one of five modes a pin, 21 pins to a number (5²¹ is below 10¹⁵, the largest a circuit's file takes). An Uno
 * or Nano needs one, `drive`; the Mega's 70 pins take four: `drive`, `drive2`…
 */
import type { PinMode } from "../mcu/electrical";

export const PINS_PER_DRIVE = 21;
/** Pin mode ↔ its digit. 0 = input. */
const MODE_CODES: readonly PinMode[] = [
  "input",
  "input-pullup",
  "output-low",
  "output-high",
  "input-pulldown",
];
const BASE = MODE_CODES.length;

/** The largest number `pins` pins can make. */
export const driveMax = (pins: number): number => BASE ** pins - 1;

/** One number for every 21 pins, first pin lowest. */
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
    words[word] = words[word]! + code * BASE ** (i % PINS_PER_DRIVE);
  });
  return words;
}

/** The mode of I/O pin `index`. */
export function pinModeOf(drive: Drive, index: number): PinMode {
  const word = drive[Math.floor(index / PINS_PER_DRIVE)] ?? 0;
  return MODE_CODES[Math.floor(word / BASE ** (index % PINS_PER_DRIVE)) % BASE] ?? "input";
}

/** The part properties to set for a drive. */
export const driveProps = (drive: Drive): { key: string; value: number }[] =>
  drive.map((value, index) => ({ key: driveKey(index), value }));
