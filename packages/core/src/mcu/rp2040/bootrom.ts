/**
 * The RP2040's boot ROM, our own (ADR 041 §2). Raspberry Pi's ROM contains floating-point code under
 * a licence of its own, so none of it is used here. Firmware reaches the ROM only through the tables the
 * RP2040 datasheet documents (§2.8.3 "Bootrom Contents"): this file builds those tables from the
 * datasheet, and does each routine's work in TypeScript. A routine in the emulated ROM is two
 * instructions, `BKPT #n` (which calls the TypeScript one) and `BX LR` (back to the program), and takes
 * about the cycles the datasheet gives for it.
 *
 * Left out, because the firmware we ship asks for none: the USB drive (BOOTSEL), double precision
 * and the debugger's entries. A program asking for a missing routine gets 0, as from the real table.
 */
import type { RP2040 } from "rp2040js";

const ROM_BYTES = 16 * 1024;
/** 'M', 'u', 1 and the version: 3 is the ROM of the RP2040 B2, the last one made (§2.8.3). */
const MAGIC = [0x4d, 0x75, 0x01, 0x03] as const;
const FIRST_ROUTINE = 0x100;
const STACK_TOP = 0x20042000;

const FLASH_BYTES = 2 * 1024 * 1024;
/** W25Q16JV datasheet, typical: a 4 KB sector erased in 45 ms, a 256-byte page written in 0.4 ms. */
const SECTOR_BYTES = 4096;
const SECTOR_SECONDS = 45e-3;
const PAGE_BYTES = 256;
const PAGE_SECONDS = 0.4e-3;

/** The program did what no program can go on from: a real chip locks up there until it is reset. */
export class LockupError extends Error {
  override name = "LockupError";
}

/** Two letters as the tables hold them. */
const code = (letters: string) => letters.charCodeAt(0) | (letters.charCodeAt(1) << 8);

const word = new DataView(new ArrayBuffer(8));
export const floatFrom = (bits: number): number => {
  word.setUint32(0, bits);
  return word.getFloat32(0);
};
export const bitsFrom = (value: number): number => {
  word.setFloat32(0, value);
  return word.getUint32(0);
};

/** Numbers smaller than a normal float count as 0 in the ROM's arithmetic (§2.8.3.2). */
const SMALLEST = 2 ** -126;
const flush = (x: number) => (Math.abs(x) < SMALLEST ? (Object.is(x, -0) || x < 0 ? -0 : 0) : x);

const clampInt = (x: number, low: number, high: number) =>
  Number.isNaN(x) ? 0 : Math.min(high, Math.max(low, Math.floor(x)));

/** Puts the ROM into `mcu` and makes it answer. */
export function installBootRom(mcu: RP2040): void {
  const { core } = mcu;
  const R = core.registers;
  const rom = new Uint8Array(ROM_BYTES);
  const view = new DataView(rom.buffer);
  const routines: (() => void)[] = [];
  let at = FIRST_ROUTINE;
  /** Adds a routine; returns its address, with the bit that says Thumb code. */
  const routine = (cycles: number, run: () => void): number => {
    const address = at;
    view.setUint16(at, 0xbe00 | routines.length, true);
    view.setUint16(at + 2, 0x4770, true);
    routines.push(() => {
      run();
      core.cycles += cycles;
    });
    at += 4;
    return address | 1;
  };
  const spend = (cycles: number) => {
    core.cycles += Math.round(cycles);
  };

  // ─── Bits and memory (§2.8.3.1) ──────────────────────────────────────────────────────────────
  const ram = (address: number, length: number) => {
    const from = address - 0x20000000;
    return from >= 0 && from + length <= mcu.sram.length ? from : -1;
  };
  const fill = () => {
    const [to, value, length] = [R[0]!, R[1]! & 0xff, R[2]!];
    const start = ram(to, length);
    if (start >= 0) mcu.sram.fill(value, start, start + length);
    else for (let i = 0; i < length; i++) mcu.writeUint8(to + i, value);
    spend(length / 4);
  };
  const copy = () => {
    const [to, from, length] = [R[0]!, R[1]!, R[2]!];
    const start = ram(to, length);
    const source = ram(from, length);
    const flash = from - 0x10000000;
    if (start >= 0 && source >= 0 && (source + length <= start || start + length <= source)) {
      mcu.sram.copyWithin(start, source, source + length);
    } else if (start >= 0 && flash >= 0 && flash + length <= mcu.flash.length) {
      mcu.sram.set(mcu.flash.subarray(flash, flash + length), start);
    } else {
      for (let i = 0; i < length; i++) mcu.writeUint8(to + i, mcu.readUint8(from + i));
    }
    spend(length / 2);
  };
  const nothing = () => {};
  const memset = routine(20, fill);
  const memcpy = routine(20, copy);
  const functions: [string, number][] = [
    [
      "P3",
      routine(18, () => {
        let count = 0;
        for (let x = R[0]!; x; x &= x - 1) count++;
        R[0] = count;
      }),
    ],
    [
      "R3",
      routine(21, () => {
        let [x, out] = [R[0]!, 0];
        for (let i = 0; i < 32; i++, x >>>= 1) out = (out << 1) | (x & 1);
        R[0] = out;
      }),
    ],
    [
      "L3",
      routine(13, () => {
        R[0] = Math.clz32(R[0]!);
      }),
    ],
    [
      "T3",
      routine(12, () => {
        const x = R[0]!;
        R[0] = x === 0 ? 32 : 31 - Math.clz32(x & -x);
      }),
    ],
    ["MS", memset],
    ["S4", memset],
    ["MC", memcpy],
    ["C4", memcpy],
    // ─── Flash (§2.8.3.1.3): the chip on the board, 2 MB ─────────────────────────────────────────
    ["IF", routine(20, nothing)],
    ["EX", routine(20, nothing)],
    ["FC", routine(20, nothing)],
    ["CX", routine(20, nothing)],
    [
      "RE",
      routine(20, () => {
        const [from, length] = [R[0]!, R[1]!];
        if (from + length > FLASH_BYTES) throw new LockupError("erase beyond the flash");
        mcu.flash.fill(0xff, from, from + length);
        spend(SECTOR_SECONDS * mcu.clkSys * (length / SECTOR_BYTES));
      }),
    ],
    [
      "RP",
      routine(20, () => {
        const [to, from, length] = [R[0]!, R[1]!, R[2]!];
        if (to + length > FLASH_BYTES) throw new LockupError("write beyond the flash");
        // Flash bits only go from 1 to 0 until the sector is erased.
        for (let i = 0; i < length; i++) mcu.flash[to + i]! &= mcu.readUint8(from + i);
        spend(PAGE_SECONDS * mcu.clkSys * (length / PAGE_BYTES));
      }),
    ],
  ];

  // ─── Single-precision arithmetic (§2.8.3.2), in the order of its table ───────────────────────
  const float = (i: number) => flush(floatFrom(R[i]!));
  const give = (x: number) => {
    R[0] = bitsFrom(flush(Math.fround(x)));
  };
  const scale = () => 2 ** (R[1]! | 0);
  const signed64 = () => (BigInt(R[1]! | 0) << 32n) | BigInt(R[0]!);
  const unsigned64 = () => (BigInt(R[1]!) << 32n) | BigInt(R[0]!);
  const give64 = (x: number, low: bigint, high: bigint) => {
    let value = 0n;
    if (x === Number.POSITIVE_INFINITY) value = high;
    else if (x === Number.NEGATIVE_INFINITY) value = low;
    else if (!Number.isNaN(x)) value = BigInt(Math.floor(x));
    if (value > high) value = high;
    if (value < low) value = low;
    const bits = BigInt.asUintN(64, value);
    R[0] = Number(bits & 0xffffffffn);
    R[1] = Number(bits >> 32n);
  };
  const [I32_MIN, I32_MAX, U32_MAX] = [-(2 ** 31), 2 ** 31 - 1, 2 ** 32 - 1];
  const [I64_MIN, I64_MAX, U64_MAX] = [-(2n ** 63n), 2n ** 63n - 1n, 2n ** 64n - 1n];
  /** Entries nobody may call any more. */
  const retired = routine(0, () => {
    throw new LockupError("a retired routine was called");
  });
  const floats = [
    routine(71, () => give(float(0) + float(1))),
    routine(74, () => give(float(0) - float(1))),
    routine(58, () => give(float(0) * float(1))),
    routine(71, () => give(float(0) / float(1))),
    retired,
    retired,
    routine(63, () => give(Math.sqrt(float(0)))),
    routine(37, () => {
      R[0] = clampInt(float(0), I32_MIN, I32_MAX);
    }),
    routine(36, () => {
      R[0] = clampInt(float(0) * scale(), I32_MIN, I32_MAX);
    }),
    routine(38, () => {
      R[0] = clampInt(float(0), 0, U32_MAX);
    }),
    routine(38, () => {
      R[0] = clampInt(float(0) * scale(), 0, U32_MAX);
    }),
    routine(55, () => give(R[0]! | 0)),
    routine(53, () => give((R[0]! | 0) / scale())),
    routine(55, () => give(R[0]!)),
    routine(53, () => give(R[0]! / scale())),
    routine(587, () => give(Math.cos(float(0)))),
    routine(593, () => give(Math.sin(float(0)))),
    routine(669, () => give(Math.tan(float(0)))),
    retired,
    routine(542, () => give(Math.exp(float(0)))),
    routine(810, () => give(Math.log(float(0)))),
    routine(25, () => {
      const [a, b] = [float(0), float(1)];
      const order = a < b ? -1 : a > b ? 1 : 0;
      R[0] = order;
      core.N = order < 0;
      core.Z = order === 0;
      core.C = order >= 0;
      core.V = false;
    }),
    routine(670, () => give(Math.atan2(float(0), float(1)))),
    routine(60, () => give(Number(signed64()))),
    // The binary point's place comes in the third register for the 64-bit forms.
    routine(60, () => give(Number(signed64()) / 2 ** (R[2]! | 0))),
    routine(60, () => give(Number(unsigned64()))),
    routine(60, () => give(Number(unsigned64()) / 2 ** (R[2]! | 0))),
    routine(60, () => give64(float(0), I64_MIN, I64_MAX)),
    routine(60, () => give64(float(0) * scale(), I64_MIN, I64_MAX)),
    routine(60, () => give64(float(0), 0n, U64_MAX)),
    routine(60, () => give64(float(0) * scale(), 0n, U64_MAX)),
    routine(30, () => {
      word.setFloat64(0, float(0));
      const [high, low] = [word.getUint32(0), word.getUint32(4)];
      R[0] = low;
      R[1] = high;
    }),
  ];

  /** Finds a table's entry by its two letters: rom_table_lookup(table, code). */
  const lookup = routine(30, () => {
    const wanted = R[1]! & 0xffff;
    for (let entry = R[0]!; ; entry += 4) {
      const letters = mcu.readUint16(entry);
      if (letters !== 0 && letters !== wanted) continue;
      R[0] = letters === 0 ? 0 : mcu.readUint16(entry + 2);
      return;
    }
  });

  const floatTable = at;
  for (const address of floats) {
    view.setUint32(at, address, true);
    at += 4;
  }
  /** The float table's length in words. */
  const floatTableSize = at;
  view.setUint8(at, floats.length);
  at += 4;
  const table = (entries: readonly (readonly [string, number])[]): number => {
    const start = at;
    for (const [letters, value] of entries) {
      view.setUint16(at, code(letters), true);
      view.setUint16(at + 2, value, true);
      at += 4;
    }
    at += 4; // a zero ends it
    return start;
  };
  view.setUint32(0, STACK_TOP, true);
  rom.set(MAGIC, 0x10);
  view.setUint16(0x14, table(functions), true);
  view.setUint16(
    0x16,
    table([
      ["SF", floatTable],
      ["FZ", floatTableSize],
    ]),
    true,
  );
  view.setUint16(0x18, lookup, true);
  mcu.bootrom.set(new Uint32Array(rom.buffer));
  core.SP = STACK_TOP;

  mcu.onBreak = (number) => {
    const run = core.PC < ROM_BYTES ? routines[number] : undefined;
    // The processor has no debugger attached: it would lock up here, and so the program ends.
    if (!run) throw new LockupError(`the program stopped itself (BKPT ${number})`);
    run();
  };
}
