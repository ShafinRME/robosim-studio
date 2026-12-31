/** For tests only: the MicroPython file the studio serves, read from the repository, and a program. */
import { toIntelHex } from "../hex";
import { MICROPYTHON } from "./micropython";

let file: Promise<Uint8Array> | null = null;

export function firmwareForTests(): Promise<Uint8Array> {
  file ??= (async () => {
    // Not a plain import: this package is typed without Node, which only runs its tests.
    const name: string = "node:fs/promises";
    const fs = (await import(/* @vite-ignore */ name)) as {
      readFile(path: string): Promise<Uint8Array>;
    };
    // Vitest runs from the repository's root.
    return new Uint8Array(await fs.readFile(`apps/web/public/firmware/${MICROPYTHON.file}`));
  })();
  return file;
}

const FLASH_START = 0x10000000;

/**
 * A program as the compile service gives it, but our own: the LED on the board and GP15 change every
 * `seconds` (at 125 MHz; three cycles a turn of the waiting loop).
 */
export function blinkHexForTests(seconds = 0.1): string {
  const literals = [
    0x400140cc,
    0x4001407c,
    0xd0000000,
    (1 << 25) | (1 << 15),
    (125e6 * seconds) / 3,
  ];
  // The literals begin at byte 28; a load counts words from the next instruction but one.
  const load = (register: number, literal: number, at: number) =>
    0x4800 | (register << 8) | ((28 + 4 * literal - ((at + 4) & ~3)) / 4);
  const code = [
    load(0, 0, 0),
    0x2105, // r1 = 5: the pins belong to the program (SIO)
    0x6001, // GP25's control register
    load(0, 1, 6),
    0x6001, // GP15's
    load(0, 2, 10), // the SIO registers
    load(1, 3, 12),
    0x6241, // both are outputs
    0x61c1, // both change
    load(2, 4, 18),
    0x3a01, // r2 = r2 - 1
    0xd1fd, // until it is 0
    0xe7fa, // and again
    0xbf00,
  ];
  const bytes = new Uint8Array(28 + 4 * literals.length);
  const view = new DataView(bytes.buffer);
  code.forEach((op, i) => view.setUint16(2 * i, op, true));
  literals.forEach((value, i) => view.setUint32(28 + 4 * i, Math.round(value) >>> 0, true));
  // An address record first: the flash of a Pico begins at 0x10000000.
  return `:02000004${(FLASH_START >>> 16).toString(16).toUpperCase()}EA\n${toIntelHex(bytes)}`;
}
