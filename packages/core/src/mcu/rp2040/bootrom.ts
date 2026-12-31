/**
 * The RP2040's boot ROM, our own (ADR 041 §2). Raspberry Pi's ROM contains floating-point code under
 * a licence of its own, so none of it is used here. Firmware reaches the ROM only through the tables the
 * RP2040 datasheet documents (§2.8.3 "Bootrom Contents"): this file builds those tables from the
 * datasheet, and does each routine's work in TypeScript. A routine in the emulated ROM is two
 * instructions, `BKPT #n` (which calls the TypeScript one) and `BX LR` (back to the program), and takes
 * about the cycles the datasheet gives for it.
 *
 * Left out, because no program here needs them: the USB drive (BOOTSEL) and the debugger's entries. A program asking for a missing routine gets 0, as from the real table.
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

/** Numbers smaller than a normal one count as 0 in the ROM's arithmetic (§2.8.3.2). */
const flush = (x: number, smallest: number) =>
  Math.abs(x) < smallest ? (Object.is(x, -0) || x < 0 ? -0 : 0) : x;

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

  // ─── Floating point (§2.8.3.2): one table for each precision, in the same order ──────────────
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

  /** How numbers of one precision lie in the registers; `i` is the first register. */
  type Precision = {
    /** Registers a number takes: a float one, a double two (the low half first). */
    readonly size: 1 | 2;
    readonly read: (i: number) => number;
    readonly write: (x: number, i: number) => void;
    /** Cycles of each entry (datasheet tables 209 and 210), where they differ. */
    readonly cycles: readonly number[];
  };
  const single: Precision = {
    size: 1,
    read: (i) => flush(floatFrom(R[i]!), 2 ** -126),
    write: (x, i) => {
      R[i] = bitsFrom(flush(Math.fround(x), 2 ** -126));
    },
    cycles: [
      71, 74, 58, 71, 0, 0, 63, 37, 36, 38, 38, 55, 53, 55, 53, 587, 593, 669, 1180, 542, 810, 25,
      670, 60, 60, 60, 60, 60, 60, 60, 60, 30,
    ],
  };
  const double: Precision = {
    size: 2,
    read: (i) => {
      word.setUint32(0, R[i + 1]!);
      word.setUint32(4, R[i]!);
      return flush(word.getFloat64(0), 2 ** -1022);
    },
    write: (x, i) => {
      word.setFloat64(0, flush(x, 2 ** -1022));
      const [high, low] = [word.getUint32(0), word.getUint32(4)];
      R[i] = low;
      R[i + 1] = high;
    },
    cycles: [
      91, 95, 155, 183, 0, 0, 169, 75, 74, 63, 63, 69, 68, 69, 68, 1617, 1618, 1891, 1700, 804, 428,
      39, 2168, 80, 80, 80, 80, 80, 80, 80, 80, 50,
    ],
  };

  const arithmetic = ({ size, read, write, cycles }: Precision, other: Precision): number[] => {
    const x = () => read(0);
    const y = () => read(size);
    const give = (value: number) => write(value, 0);
    /** The binary point's place comes in the register after the number. */
    const scale = (register: number = size) => 2 ** (R[register]! | 0);
    /** The sine, with the cosine after it: `sincosf` takes both from the sine's routine. */
    const sines = () => {
      const angle = x();
      write(Math.sin(angle), 0);
      write(Math.cos(angle), size);
    };
    const entries: (null | (() => void))[] = [
      () => give(x() + y()),
      () => give(x() - y()),
      () => give(x() * y()),
      () => give(x() / y()),
      null,
      null,
      () => give(Math.sqrt(x())),
      () => {
        R[0] = clampInt(x(), I32_MIN, I32_MAX);
      },
      () => {
        R[0] = clampInt(x() * scale(), I32_MIN, I32_MAX);
      },
      () => {
        R[0] = clampInt(x(), 0, U32_MAX);
      },
      () => {
        R[0] = clampInt(x() * scale(), 0, U32_MAX);
      },
      () => give(R[0]! | 0),
      () => give((R[0]! | 0) / scale(1)),
      () => give(R[0]!),
      () => give(R[0]! / scale(1)),
      () => give(Math.cos(x())),
      sines,
      () => give(Math.tan(x())),
      sines,
      () => give(Math.exp(x())),
      () => give(Math.log(x())),
      () => {
        const [a, b] = [x(), y()];
        const order = a < b ? -1 : a > b ? 1 : 0;
        R[0] = order;
        core.N = order < 0;
        core.Z = order === 0;
        core.C = order >= 0;
        core.V = false;
      },
      () => give(Math.atan2(x(), y())),
      () => give(Number(signed64())),
      () => give(Number(signed64()) / scale(2)),
      () => give(Number(unsigned64())),
      () => give(Number(unsigned64()) / scale(2)),
      () => give64(x(), I64_MIN, I64_MAX),
      () => give64(x() * scale(), I64_MIN, I64_MAX),
      () => give64(x(), 0n, U64_MAX),
      () => give64(x() * scale(), 0n, U64_MAX),
      // To the other precision.
      () => other.write(x(), 0),
    ];
    return entries.map((run, i) => (run ? routine(cycles[i]!, run) : retired));
  };
  const floats = arithmetic(single, double);
  const doubles = arithmetic(double, single);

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

  /** The tables' length in words: a byte of its own, and once more right before the float table. */
  const size = at;
  view.setUint8(at, floats.length);
  view.setUint8(at + 2, floats.length);
  at += 4;
  const addresses = (routines: readonly number[]): number => {
    const start = at;
    for (const address of routines) {
      view.setUint32(at, address, true);
      at += 4;
    }
    return start;
  };
  const floatTable = addresses(floats);
  const doubleTable = addresses(doubles);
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
      ["SD", doubleTable],
      ["FZ", size],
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
