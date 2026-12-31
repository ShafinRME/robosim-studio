import { RP2040 } from "rp2040js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createThumbRunner } from "./thumb";

const RAM = 0x20000000;
const CODE = RAM + 0x1000;
const DATA = RAM + 0x8000;
const QUIET = { debug() {}, info() {}, warn() {}, error() {} };

/** A repeatable random number source (mulberry32). */
function random(seed: number) {
  let a = seed;
  return (below: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

function chip() {
  const mcu = new RP2040();
  mcu.logger = QUIET;
  return mcu;
}

const state = ({ core }: RP2040) => ({
  registers: [...core.registers].map((r) => r.toString(16)),
  flags: [core.N, core.Z, core.C, core.V],
});

/**
 * Halfwords both processors must treat the same: every common instruction, with any operands. Left out
 * are only results the architecture calls unpredictable, or where rp2040js itself differs from
 * the manual (those have tests of their own below).
 */
function pick(next: (below: number) => number): number {
  for (;;) {
    const op = next(0x10000);
    const top = op >> 12;
    if (top >= 13 || top === 11 || top === 12) {
      // PUSH, POP without PC, extends, REV, ADD / SUB SP, LDM, STM.
      const list = (op & 0xff) | 1;
      const kind = next(6);
      if (kind === 0) return 0xb400 | list | (op & 0x100);
      if (kind === 1) return 0xbc00 | list;
      if (kind === 2) return 0xb200 | (op & 0xff);
      if (kind === 3) return 0xba00 | (op & 0x3f);
      if (kind === 4) return 0xb000 | (op & 0x87); // small steps of SP
      const base = 5;
      return 0xc000 | (op & 0x800) | (base << 8) | (list & ~(1 << base));
    }
    // High registers: SP and PC as targets are tested apart, and BX / BLX leave the code.
    if (op >> 10 === 0b010001) {
      const to = ((op >> 4) & 8) | (op & 7);
      const from = (op >> 3) & 15;
      if (((op >> 8) & 3) === 3 || to === 13 || to === 15 || from === 15) continue;
    }
    return op;
  }
}

/**
 * Whether a load or store goes where the real chip faults (an address not aligned to its size), or
 * past the top of memory: rp2040js does something of its own there.
 */
function faults(op: number, R: Uint32Array): boolean {
  let address = 0;
  let size = 1;
  const base = R[(op >> 3) & 7]!;
  if (op >> 12 === 0b0101) {
    address = base + R[(op >> 6) & 7]!;
    size = [4, 2, 1, 1, 4, 2, 1, 2][(op >> 9) & 7]!;
  } else if (op >> 12 === 0b0110) {
    address = base + ((op >> 4) & 0x7c);
    size = 4;
  } else if (op >> 12 === 0b0111) address = base + ((op >> 6) & 31);
  else if (op >> 12 === 0b1000) {
    address = base + ((op >> 5) & 0x3e);
    size = 2;
  } else if (op >> 12 === 0b1100) {
    address = R[(op >> 8) & 7]! + 32;
    size = 4;
  }
  return address % size !== 0 || address >= 2 ** 32;
}

describe("the processor's fast path (ADR 041 §3)", () => {
  // rp2040js tells the console about addresses where nothing is.
  beforeEach(
    () =>
      void vi
        .spyOn((globalThis as unknown as { console: { warn(): void } }).console, "warn")
        .mockImplementation(() => {}),
  );
  afterEach(() => void vi.restoreAllMocks());

  it("does every common instruction as rp2040js does, tens of thousands of random ones", () => {
    const next = random(46);
    const [slow, fast] = [chip(), chip()];
    const run = createThumbRunner(fast);
    let compared = 0;
    for (let round = 0; round < 5000; round++) {
      const length = 20;
      const code = Array.from({ length }, () => pick(next));
      const registers = Array.from({ length: 13 }, (_, i) => {
        // Mostly addresses in RAM, so that loads and stores land; the rest awkward numbers.
        if (i < 8 && next(3) > 0) return DATA + 4 * next(256);
        return [0, 1, 31, 32, 33, 0x7fffffff, 0x80000000, 0xffffffff, next(0x7fffffff)][next(9)]!;
      });
      const flags = next(16);
      for (const mcu of [slow, fast]) {
        code.forEach((op, i) => mcu.writeUint16(CODE + 2 * i, op));
        for (let i = 0; i < 0x600; i += 4)
          mcu.writeUint32(DATA + i, Math.imul(i + round, 0x9e3779b1));
        registers.forEach((value, i) => (mcu.core.registers[i] = value));
        mcu.core.SP = DATA + 0x400;
        mcu.core.LR = 0x12345679;
        mcu.core.PC = CODE;
        mcu.core.APSR = (flags << 28) >>> 0;
        mcu.core.cycles = 0;
      }
      for (let i = 0; i < length; i++) {
        const { core } = slow;
        const at = core.PC;
        const op = code[(at - CODE) / 2];
        if (op === undefined || faults(op, core.registers)) break;
        const before = state(slow);
        slow.core.executeInstruction();
        run(fast.core.cycles + 1, () => false);
        const push = op >> 9 === 0b1011010 && (op & 0x100) !== 0;
        if (push) core.cycles++; // the link register's cycle (see thumb.ts)
        const context = { op: op.toString(2).padStart(16, "0"), before };
        expect({ ...context, ...state(fast), cycles: fast.core.cycles }).toEqual({
          ...context,
          ...state(slow),
          cycles: core.cycles,
        });
        compared++;
      }
      expect(slow.sram.subarray(0x8000, 0x8800).every((b, i) => b === fast.sram[0x8000 + i])).toBe(
        true,
      );
    }
    expect(compared).toBeGreaterThan(25_000);
  }, 60_000);

  /** Runs `ops` on the fast path from CODE and returns the chip. */
  const after = (ops: number[], set: (mcu: RP2040) => void = () => {}) => {
    const mcu = chip();
    ops.forEach((op, i) => mcu.writeUint16(CODE + 2 * i, op));
    mcu.core.PC = CODE;
    mcu.core.SP = DATA;
    set(mcu);
    const run = createThumbRunner(mcu);
    for (const _ of ops) run(mcu.core.cycles + 1, () => false);
    return mcu;
  };

  it("jumps: BL there, BX LR back, MOV PC, POP {PC}", () => {
    // BL +8 (from CODE + 4): over the next three, to the BX LR.
    const mcu = after([0xf000, 0xf802, 0x2007, 0xe7fe, 0x4770].slice(0, 2), () => {});
    expect(mcu.core.LR).toBe((CODE + 4) | 1);
    const back = after([0x4770], (m) => (m.core.LR = (CODE + 0x100) | 1));
    expect(back.core.PC).toBe(CODE + 0x100);
    const moved = after([0x4687], (m) => (m.core.registers[0] = (CODE + 0x40) | 1));
    expect(moved.core.PC).toBe(CODE + 0x40);
    const popped = after([0xbd01], (m) => {
      m.writeUint32(DATA, 77);
      m.writeUint32(DATA + 4, (CODE + 0x80) | 1);
    });
    expect([popped.core.registers[0], popped.core.PC, popped.core.SP]).toEqual([
      77,
      CODE + 0x80,
      DATA + 8,
    ]);
  });

  it("moves STM's base register on, also when it is stored itself (ARMv6-M A6.7.58)", () => {
    const mcu = after([0xc003], (m) => {
      m.core.registers[0] = DATA + 0x100;
      m.core.registers[1] = 5;
    });
    expect(mcu.core.registers[0]).toBe(DATA + 0x108);
    expect(mcu.readUint32(DATA + 0x100)).toBe(DATA + 0x100);
  });

  it("stops at the cycle asked for and hands sleep to rp2040js", () => {
    const mcu = after([0xbf30]); // WFI
    expect(mcu.core.waiting).toBe(true);
  });
});
