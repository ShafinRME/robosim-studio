/**
 * A fast path for the RP2040's processor (ADR 041 §3). rp2040js decodes every instruction through a
 * long chain of tests; here the common Thumb instructions go through one table lookup and a `switch`,
 * on the same registers, flags and memories. Everything rare (exceptions, special registers, sleep,
 * breakpoints) and every access outside flash and RAM is left to rp2040js, so there is one model of
 * the chip, only quicker. `thumb.test.ts` runs both side by side, instruction by instruction.
 *
 * Cycles are rp2040js's, but for PUSH, which also counts the link register (Cortex-M0+ manual,
 * table 3-1: 1 + N).
 */
import type { RP2040 } from "rp2040js";
import { LockupError } from "./bootrom";

const enum Op {
  Other,
  LslImm,
  LsrImm,
  AsrImm,
  AddReg,
  SubReg,
  AddImm3,
  SubImm3,
  MovImm,
  CmpImm,
  AddImm8,
  SubImm8,
  And,
  Eor,
  LslReg,
  LsrReg,
  AsrReg,
  Adc,
  Sbc,
  Ror,
  Tst,
  Neg,
  Cmp,
  Cmn,
  Orr,
  Mul,
  Bic,
  Mvn,
  AddHigh,
  CmpHigh,
  MovHigh,
  Bx,
  Blx,
  LdrLiteral,
  StrReg,
  StrhReg,
  StrbReg,
  LdrsbReg,
  LdrReg,
  LdrhReg,
  LdrbReg,
  LdrshReg,
  StrImm,
  LdrImm,
  StrbImm,
  LdrbImm,
  StrhImm,
  LdrhImm,
  StrSp,
  LdrSp,
  Adr,
  AddRdSp,
  AddSp,
  SubSp,
  Sxth,
  Sxtb,
  Uxth,
  Uxtb,
  Push,
  Pop,
  Rev,
  Nop,
  Stm,
  Ldm,
  BCond,
  B,
  Bl,
}

const ALU = [
  Op.And,
  Op.Eor,
  Op.LslReg,
  Op.LsrReg,
  Op.AsrReg,
  Op.Adc,
  Op.Sbc,
  Op.Ror,
  Op.Tst,
  Op.Neg,
  Op.Cmp,
  Op.Cmn,
  Op.Orr,
  Op.Mul,
  Op.Bic,
  Op.Mvn,
] as const;
const BY_REGISTER = [
  Op.StrReg,
  Op.StrhReg,
  Op.StrbReg,
  Op.LdrsbReg,
  Op.LdrReg,
  Op.LdrhReg,
  Op.LdrbReg,
  Op.LdrshReg,
] as const;
/** Opcodes by their top five bits, where those say enough. */
const BY_TOP5: Readonly<Record<number, Op>> = {
  0b00000: Op.LslImm,
  0b00001: Op.LsrImm,
  0b00010: Op.AsrImm,
  0b00100: Op.MovImm,
  0b00101: Op.CmpImm,
  0b00110: Op.AddImm8,
  0b00111: Op.SubImm8,
  0b01001: Op.LdrLiteral,
  0b01100: Op.StrImm,
  0b01101: Op.LdrImm,
  0b01110: Op.StrbImm,
  0b01111: Op.LdrbImm,
  0b10000: Op.StrhImm,
  0b10001: Op.LdrhImm,
  0b10010: Op.StrSp,
  0b10011: Op.LdrSp,
  0b10100: Op.Adr,
  0b10101: Op.AddRdSp,
  0b11000: Op.Stm,
  0b11001: Op.Ldm,
  0b11100: Op.B,
  0b11110: Op.Bl,
};

/** Which instruction a halfword is (ARMv6-M manual, A5.2). */
function decode(op: number): Op {
  const top5 = op >> 11;
  if (top5 === 0b00011) return [Op.AddReg, Op.SubReg, Op.AddImm3, Op.SubImm3][(op >> 9) & 3]!;
  if (op >> 10 === 0b010000) return ALU[(op >> 6) & 15]!;
  if (op >> 10 === 0b010001) {
    const kind = (op >> 8) & 3;
    if (kind < 3) return [Op.AddHigh, Op.CmpHigh, Op.MovHigh][kind]!;
    return (op & 7) === 0 ? (op & 0x80 ? Op.Blx : Op.Bx) : Op.Other;
  }
  if (op >> 12 === 0b0101) return BY_REGISTER[(op >> 9) & 7]!;
  if (op >> 12 === 0b1101) return ((op >> 8) & 15) < 14 ? Op.BCond : Op.Other;
  if (op >> 12 === 0b1011) {
    if (op >> 7 === 0b101100000) return Op.AddSp;
    if (op >> 7 === 0b101100001) return Op.SubSp;
    if (op >> 8 === 0xb2) return [Op.Sxth, Op.Sxtb, Op.Uxth, Op.Uxtb][(op >> 6) & 3]!;
    if (op >> 9 === 0b1011010) return Op.Push;
    if (op >> 9 === 0b1011110) return Op.Pop;
    if (op >> 6 === 0b1011101000) return Op.Rev;
    if (op === 0xbf00) return Op.Nop;
    return Op.Other;
  }
  return BY_TOP5[top5] ?? Op.Other;
}

let table: Uint8Array | null = null;
const opTable = () => (table ??= Uint8Array.from({ length: 65_536 }, (_, op) => decode(op)));

/** The divider's registers in the SIO block (datasheet 2.3.1.7): operands, results, status. */
const DIVIDER = 0x60;
const DIVIDER_RESULT = 0x70;
const DIVIDER_END = 0x7c;
const SEV = 0xbf40;
const FLASH_PAGE = 0x10;
const RAM_PAGE = 0x20;
/** Where an address lies, by its top four bits: the peripherals, and the fast ones beside the processor. */
const PERIPHERALS = 0x4;
const SIO = 0xd;

/**
 * Runs `mcu` from its present state until its cycle counter reaches `until`, it goes to sleep, or
 * `attention()` is true after an instruction that reached beyond flash and RAM (an interrupt to
 * take, an alarm set, a pin changed).
 */
export type ThumbRunner = (until: number, attention: () => boolean) => void;

export function createThumbRunner(mcu: RP2040): ThumbRunner {
  const { core } = mcu;
  const ops = opTable();
  // The same memories, seen as the processor reads them (typed arrays are little-endian on every
  // machine the studio runs on, as the chip is).
  const R = new Int32Array(core.registers.buffer);
  const flash8 = mcu.flash;
  const flash16 = new Uint16Array(flash8.buffer);
  const flash32 = new Int32Array(flash8.buffer);
  const ram8 = mcu.sram;
  const ram16 = new Uint16Array(ram8.buffer);
  const ram32 = new Int32Array(ram8.buffer);
  const ramBytes = ram8.length;
  const rom16 = new Uint16Array(mcu.bootrom.buffer);
  const nowhere = new Uint16Array(0);

  const codeAt = (page: number) =>
    page >= FLASH_PAGE && page < FLASH_PAGE + 4
      ? flash16
      : page === RAM_PAGE
        ? ram16
        : page === 0
          ? rom16
          : nowhere;

  // ─── Beyond RAM and flash: rp2040js's own bus, at the right time ───────────────────────────────
  /** Cycles at the start of the stretch being run, and how many more the bus has taken in it. */
  let base = 0;
  let extra = 0;
  /** The bus was used: the loop below looks up before it goes on. */
  let touched = false;
  /** In PUSH, POP, LDM and STM every register takes one cycle, wherever it goes. */
  let several = false;
  /**
   * Reading the pins, the core's number or the divider, and giving the divider its numbers: nothing
   * else in the chip notices, so the loop goes straight on (MicroPython divides all the time).
   */
  const quiet = (address: number, write: number) => {
    const register = address & 0x0fffffff;
    return (
      address >>> 28 === SIO &&
      (write ? register >= DIVIDER && register < DIVIDER_RESULT : register < DIVIDER_END)
    );
  };
  const begin = (spent: number) => {
    core.cycles = base + extra + spent;
  };
  const end = (address: number, spent: number, write: number) => {
    const where = address >>> 28;
    const cost = several ? 1 : where === SIO ? 0 : where === PERIPHERALS ? 3 + write : 1;
    // Every access counts one cycle where it is made; the rest here, with what the bus added itself.
    extra = core.cycles - base - spent + cost - 1;
    if (!quiet(address, write)) touched = true;
  };
  const farLoad = (address: number, bytes: number, spent: number): number => {
    begin(spent);
    const at = address >>> 0;
    const value =
      bytes === 4 ? mcu.readUint32(at) : bytes === 2 ? mcu.readUint16(at) : mcu.readUint8(at);
    end(address, spent, 0);
    return value | 0;
  };
  const farStore = (address: number, value: number, bytes: number, spent: number): void => {
    begin(spent);
    const at = address >>> 0;
    if (bytes === 4) mcu.writeUint32(at, value >>> 0);
    else if (bytes === 2) mcu.writeUint16(at, value >>> 0);
    else mcu.writeUint8(at, value >>> 0);
    end(address, spent, 1);
  };
  const load32 = (address: number, spent: number): number => {
    const offset = address & 0xffffff;
    if ((address & 3) === 0) {
      if (address >>> 24 === RAM_PAGE && offset < ramBytes) return ram32[offset >> 2]!;
      if (address >>> 24 === FLASH_PAGE) return flash32[offset >> 2]!;
    }
    return farLoad(address, 4, spent);
  };
  const load16 = (address: number, spent: number): number => {
    const offset = address & 0xffffff;
    if ((address & 1) === 0) {
      if (address >>> 24 === RAM_PAGE && offset < ramBytes) return ram16[offset >> 1]!;
      if (address >>> 24 === FLASH_PAGE) return flash16[offset >> 1]!;
    }
    return farLoad(address, 2, spent);
  };
  const load8 = (address: number, spent: number): number => {
    const offset = address & 0xffffff;
    if (address >>> 24 === RAM_PAGE && offset < ramBytes) return ram8[offset]!;
    if (address >>> 24 === FLASH_PAGE) return flash8[offset]!;
    return farLoad(address, 1, spent);
  };
  const store32 = (address: number, value: number, spent: number): void => {
    const offset = address & 0xffffff;
    if (address >>> 24 === RAM_PAGE && offset < ramBytes && (address & 3) === 0)
      ram32[offset >> 2] = value;
    else farStore(address, value, 4, spent);
  };
  const store16 = (address: number, value: number, spent: number): void => {
    const offset = address & 0xffffff;
    if (address >>> 24 === RAM_PAGE && offset < ramBytes && (address & 1) === 0)
      ram16[offset >> 1] = value;
    else farStore(address, value, 2, spent);
  };
  const store8 = (address: number, value: number, spent: number): void => {
    const offset = address & 0xffffff;
    if (address >>> 24 === RAM_PAGE && offset < ramBytes) ram8[offset] = value;
    else farStore(address, value, 1, spent);
  };

  /**
   * Runs common instructions for `budget` cycles, or until the bus was used; true when it stopped
   * at an instruction left to rp2040js. The flags and the place in the program are plain local
   * variables here, and written back at the end: that is what makes it quick.
   */
  const stretch = (budget: number): boolean => {
    let spent = 0;
    // Flags: N is `n < 0`, Z is `z === 0`; C and V are 0 or 1.
    let n = core.N ? -1 : 0;
    let z = core.Z ? 0 : 1;
    let c = core.C ? 1 : 0;
    let v = core.V ? 1 : 0;
    // The next instruction: `code[at]`, in the 16 MB page `page`.
    let page = R[15]! >>> 24;
    let at = (R[15]! & 0xffffff) >> 1;
    let code = codeAt(page);
    let other = false;

    while (spent + extra < budget && !touched) {
      const op = code[at]!;
      at++;
      // A jump out of its page sets these; `go` false means none.
      let go = false;
      let to = 0;
      switch (ops[op] as Op) {
        case Op.LslImm: {
          const by = (op >> 6) & 31;
          const x = R[(op >> 3) & 7]!;
          if (by !== 0) c = (x >>> (32 - by)) & 1;
          n = z = R[op & 7] = x << by;
          spent++;
          break;
        }
        case Op.LsrImm: {
          const by = (op >> 6) & 31;
          const x = R[(op >> 3) & 7]!;
          c = (x >>> (by ? by - 1 : 31)) & 1;
          n = z = R[op & 7] = by ? (x >>> by) | 0 : 0;
          spent++;
          break;
        }
        case Op.AsrImm: {
          const by = (op >> 6) & 31;
          const x = R[(op >> 3) & 7]!;
          c = (x >>> (by ? by - 1 : 31)) & 1;
          n = z = R[op & 7] = x >> (by || 31);
          spent++;
          break;
        }
        case Op.AddReg: {
          const a = R[(op >> 3) & 7]!;
          const b = R[(op >> 6) & 7]!;
          const r = (a + b) | 0;
          c = r >>> 0 < a >>> 0 ? 1 : 0;
          v = ((a ^ r) & (b ^ r)) >>> 31;
          n = z = R[op & 7] = r;
          spent++;
          break;
        }
        case Op.AddImm3: {
          const a = R[(op >> 3) & 7]!;
          const r = (a + ((op >> 6) & 7)) | 0;
          c = r >>> 0 < a >>> 0 ? 1 : 0;
          v = (~a & r) >>> 31;
          n = z = R[op & 7] = r;
          spent++;
          break;
        }
        case Op.AddImm8: {
          const a = R[(op >> 8) & 7]!;
          const r = (a + (op & 255)) | 0;
          c = r >>> 0 < a >>> 0 ? 1 : 0;
          v = (~a & r) >>> 31;
          n = z = R[(op >> 8) & 7] = r;
          spent++;
          break;
        }
        case Op.SubReg: {
          const a = R[(op >> 3) & 7]!;
          const b = R[(op >> 6) & 7]!;
          const r = (a - b) | 0;
          c = a >>> 0 >= b >>> 0 ? 1 : 0;
          v = ((a ^ b) & (a ^ r)) >>> 31;
          n = z = R[op & 7] = r;
          spent++;
          break;
        }
        case Op.SubImm3: {
          const a = R[(op >> 3) & 7]!;
          const b = (op >> 6) & 7;
          const r = (a - b) | 0;
          c = a >>> 0 >= b ? 1 : 0;
          v = (a & ~r) >>> 31;
          n = z = R[op & 7] = r;
          spent++;
          break;
        }
        case Op.SubImm8: {
          const a = R[(op >> 8) & 7]!;
          const b = op & 255;
          const r = (a - b) | 0;
          c = a >>> 0 >= b ? 1 : 0;
          v = (a & ~r) >>> 31;
          n = z = R[(op >> 8) & 7] = r;
          spent++;
          break;
        }
        case Op.CmpImm: {
          const a = R[(op >> 8) & 7]!;
          const b = op & 255;
          const r = (a - b) | 0;
          c = a >>> 0 >= b ? 1 : 0;
          v = (a & ~r) >>> 31;
          n = z = r;
          spent++;
          break;
        }
        case Op.Cmp:
        case Op.CmpHigh: {
          const high = ops[op] === Op.CmpHigh;
          const a = R[high ? ((op >> 4) & 8) | (op & 7) : op & 7]!;
          const b = R[(op >> 3) & (high ? 15 : 7)]!;
          const r = (a - b) | 0;
          c = a >>> 0 >= b >>> 0 ? 1 : 0;
          v = ((a ^ b) & (a ^ r)) >>> 31;
          n = z = r;
          spent++;
          break;
        }
        case Op.Neg: {
          const b = R[(op >> 3) & 7]!;
          const r = -b | 0;
          c = b === 0 ? 1 : 0;
          v = (b & r) >>> 31;
          n = z = R[op & 7] = r;
          spent++;
          break;
        }
        case Op.Cmn: {
          const a = R[op & 7]!;
          const b = R[(op >> 3) & 7]!;
          const r = (a + b) | 0;
          c = r >>> 0 < a >>> 0 ? 1 : 0;
          v = ((a ^ r) & (b ^ r)) >>> 31;
          n = z = r;
          spent++;
          break;
        }
        case Op.Adc:
        case Op.Sbc: {
          const a = R[op & 7]!;
          const x = R[(op >> 3) & 7]!;
          // a − x − (1 − C) = a + ~x + C, flags included (ARMv6-M A2.2.1, AddWithCarry).
          const b = ops[op] === Op.Sbc ? ~x : x;
          const sum = (a >>> 0) + (b >>> 0) + c;
          const r = sum | 0;
          c = sum > 0xffffffff ? 1 : 0;
          v = ((a ^ r) & (b ^ r)) >>> 31;
          n = z = R[op & 7] = r;
          spent++;
          break;
        }
        case Op.MovImm:
          n = z = R[(op >> 8) & 7] = op & 255;
          spent++;
          break;
        case Op.And:
          n = z = R[op & 7]! &= R[(op >> 3) & 7]!;
          spent++;
          break;
        case Op.Eor:
          n = z = R[op & 7]! ^= R[(op >> 3) & 7]!;
          spent++;
          break;
        case Op.LslReg: {
          const by = R[(op >> 3) & 7]! & 255;
          const x = R[op & 7]!;
          if (by !== 0) c = by <= 32 ? (x >>> (32 - by)) & 1 : 0;
          n = z = R[op & 7] = by >= 32 ? 0 : x << by;
          spent++;
          break;
        }
        case Op.LsrReg: {
          const by = R[(op >> 3) & 7]! & 255;
          const x = R[op & 7]!;
          if (by !== 0) c = by <= 32 ? (x >>> (by - 1)) & 1 : 0;
          n = z = R[op & 7] = by >= 32 ? 0 : (x >>> by) | 0;
          spent++;
          break;
        }
        case Op.AsrReg: {
          const by = R[(op >> 3) & 7]! & 255;
          const x = R[op & 7]!;
          if (by !== 0) c = (x >> (by > 32 ? 31 : by - 1)) & 1;
          n = z = R[op & 7] = x >> (by > 31 ? 31 : by);
          spent++;
          break;
        }
        case Op.Ror: {
          const by = R[(op >> 3) & 7]! & 255;
          const x = R[op & 7]!;
          const r = (x >>> (by & 31)) | (x << (32 - (by & 31)));
          n = z = R[op & 7] = r;
          if (by !== 0) c = r >>> 31;
          spent++;
          break;
        }
        case Op.Tst:
          n = z = R[op & 7]! & R[(op >> 3) & 7]!;
          spent++;
          break;
        case Op.Orr:
          n = z = R[op & 7]! |= R[(op >> 3) & 7]!;
          spent++;
          break;
        case Op.Mul:
          n = z = R[op & 7] = Math.imul(R[op & 7]!, R[(op >> 3) & 7]!);
          spent++;
          break;
        case Op.Bic:
          n = z = R[op & 7]! &= ~R[(op >> 3) & 7]!;
          spent++;
          break;
        case Op.Mvn:
          n = z = R[op & 7] = ~R[(op >> 3) & 7]!;
          spent++;
          break;
        case Op.AddHigh:
        case Op.MovHigh: {
          const from = (op >> 3) & 15;
          const target = ((op >> 4) & 8) | (op & 7);
          const pc = ((page << 24) | (at << 1)) + 2;
          let x = from === 15 ? pc : R[from]!;
          if (ops[op] === Op.AddHigh) x = (x + (target === 15 ? pc : R[target]!)) | 0;
          spent++;
          if (target === 15) {
            go = true;
            to = x;
            spent++;
          } else R[target] = target === 13 ? x & ~3 : x;
          break;
        }
        case Op.Bx:
          to = R[(op >> 3) & 15]!;
          // The end of an exception (0xFFFFFFF1, …9, …D).
          if (to >>> 28 === 0xf) {
            other = true;
            break;
          }
          go = true;
          spent += 2;
          break;
        case Op.Blx:
          to = R[(op >> 3) & 15]!;
          R[14] = (page << 24) | (at << 1) | 1;
          go = true;
          spent += 2;
          break;
        case Op.LdrLiteral:
          R[(op >> 8) & 7] = load32(
            ((((page << 24) | (at << 1)) + 2) & ~3) + ((op & 255) << 2),
            spent,
          );
          spent += 2;
          break;
        case Op.StrReg:
          store32((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, R[op & 7]!, spent);
          spent += 2;
          break;
        case Op.StrhReg:
          store16((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, R[op & 7]!, spent);
          spent += 2;
          break;
        case Op.StrbReg:
          store8((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, R[op & 7]!, spent);
          spent += 2;
          break;
        case Op.LdrsbReg:
          R[op & 7] = (load8((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, spent) << 24) >> 24;
          spent += 2;
          break;
        case Op.LdrReg:
          R[op & 7] = load32((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, spent);
          spent += 2;
          break;
        case Op.LdrhReg:
          R[op & 7] = load16((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, spent);
          spent += 2;
          break;
        case Op.LdrbReg:
          R[op & 7] = load8((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, spent);
          spent += 2;
          break;
        case Op.LdrshReg:
          R[op & 7] = (load16((R[(op >> 3) & 7]! + R[(op >> 6) & 7]!) | 0, spent) << 16) >> 16;
          spent += 2;
          break;
        case Op.StrImm:
          store32((R[(op >> 3) & 7]! + ((op >> 4) & 0x7c)) | 0, R[op & 7]!, spent);
          spent += 2;
          break;
        case Op.LdrImm:
          R[op & 7] = load32((R[(op >> 3) & 7]! + ((op >> 4) & 0x7c)) | 0, spent);
          spent += 2;
          break;
        case Op.StrbImm:
          store8((R[(op >> 3) & 7]! + ((op >> 6) & 31)) | 0, R[op & 7]!, spent);
          spent += 2;
          break;
        case Op.LdrbImm:
          R[op & 7] = load8((R[(op >> 3) & 7]! + ((op >> 6) & 31)) | 0, spent);
          spent += 2;
          break;
        case Op.StrhImm:
          store16((R[(op >> 3) & 7]! + ((op >> 5) & 0x3e)) | 0, R[op & 7]!, spent);
          spent += 2;
          break;
        case Op.LdrhImm:
          R[op & 7] = load16((R[(op >> 3) & 7]! + ((op >> 5) & 0x3e)) | 0, spent);
          spent += 2;
          break;
        case Op.StrSp:
          store32((R[13]! + ((op & 255) << 2)) | 0, R[(op >> 8) & 7]!, spent);
          spent += 2;
          break;
        case Op.LdrSp:
          R[(op >> 8) & 7] = load32((R[13]! + ((op & 255) << 2)) | 0, spent);
          spent += 2;
          break;
        case Op.Adr:
          R[(op >> 8) & 7] = ((((page << 24) | (at << 1)) + 2) & ~3) + ((op & 255) << 2);
          spent++;
          break;
        case Op.AddRdSp:
          R[(op >> 8) & 7] = R[13]! + ((op & 255) << 2);
          spent++;
          break;
        case Op.AddSp:
          R[13]! += (op & 127) << 2;
          spent++;
          break;
        case Op.SubSp:
          R[13]! -= (op & 127) << 2;
          spent++;
          break;
        case Op.Sxth:
          R[op & 7] = (R[(op >> 3) & 7]! << 16) >> 16;
          spent++;
          break;
        case Op.Sxtb:
          R[op & 7] = (R[(op >> 3) & 7]! << 24) >> 24;
          spent++;
          break;
        case Op.Uxth:
          R[op & 7] = R[(op >> 3) & 7]! & 0xffff;
          spent++;
          break;
        case Op.Uxtb:
          R[op & 7] = R[(op >> 3) & 7]! & 0xff;
          spent++;
          break;
        case Op.Push: {
          several = true;
          let count = 0;
          for (let bits = op & 0x1ff; bits; bits &= bits - 1) count++;
          let address = (R[13]! - 4 * count) | 0;
          R[13] = address;
          for (let i = 0; i < 8; i++) {
            if (op & (1 << i)) {
              store32(address, R[i]!, spent);
              address = (address + 4) | 0;
            }
          }
          if (op & 0x100) store32(address, R[14]!, spent);
          spent += 1 + count;
          several = false;
          break;
        }
        case Op.Pop: {
          several = true;
          let address = R[13]!;
          let count = 1;
          for (let i = 0; i < 8; i++) {
            if (op & (1 << i)) {
              R[i] = load32(address, spent);
              address = (address + 4) | 0;
              count++;
            }
          }
          if (op & 0x100) {
            to = load32(address, spent);
            address = (address + 4) | 0;
            count += 2;
            go = true;
          }
          R[13] = address;
          spent += count;
          several = false;
          break;
        }
        case Op.Rev: {
          const x = R[(op >> 3) & 7]!;
          R[op & 7] = (x << 24) | ((x & 0xff00) << 8) | ((x >>> 8) & 0xff00) | (x >>> 24);
          spent++;
          break;
        }
        case Op.Nop:
          spent++;
          break;
        case Op.Stm: {
          several = true;
          const pointer = (op >> 8) & 7;
          let address = R[pointer]!;
          let count = 1;
          for (let i = 0; i < 8; i++) {
            if (op & (1 << i)) {
              store32(address, R[i]!, spent);
              address = (address + 4) | 0;
              count++;
            }
          }
          // The pointer always moves on, also when it is in the list (ARMv6-M A6.7.58).
          R[pointer] = address;
          spent += count;
          several = false;
          break;
        }
        case Op.Ldm: {
          several = true;
          const pointer = (op >> 8) & 7;
          let address = R[pointer]!;
          let count = 1;
          for (let i = 0; i < 8; i++) {
            if (op & (1 << i)) {
              R[i] = load32(address, spent);
              address = (address + 4) | 0;
              count++;
            }
          }
          if (!(op & (1 << pointer))) R[pointer] = address;
          spent += count;
          several = false;
          break;
        }
        case Op.BCond: {
          let taken: boolean;
          switch ((op >> 9) & 7) {
            case 0:
              taken = z === 0;
              break;
            case 1:
              taken = c === 1;
              break;
            case 2:
              taken = n < 0;
              break;
            case 3:
              taken = v === 1;
              break;
            case 4:
              taken = c === 1 && z !== 0;
              break;
            case 5:
              taken = n < 0 === (v === 1);
              break;
            default:
              taken = z !== 0 && n < 0 === (v === 1);
          }
          spent++;
          if (taken !== ((op & 0x100) !== 0)) {
            at += ((op << 24) >> 24) + 1;
            spent++;
          }
          break;
        }
        case Op.B:
          at += ((op << 21) >> 21) + 1;
          spent += 2;
          break;
        case Op.Bl: {
          const second = code[at]!;
          // Bits 15, 14 and 12 set: BL; the others are barriers and special registers.
          if ((second & 0xd000) !== 0xd000) {
            other = true;
            break;
          }
          const s = (op >> 10) & 1;
          const i1 = 1 - (s ^ ((second >> 13) & 1));
          const i2 = 1 - (s ^ ((second >> 11) & 1));
          const next = ((page << 24) | (at << 1)) + 2;
          R[14] = next | 1;
          to =
            next +
            ((s ? 0xff000000 | 0 : 0) |
              (i1 << 23) |
              (i2 << 22) |
              ((op & 0x3ff) << 12) |
              ((second & 0x7ff) << 1));
          go = true;
          spent += 3;
          break;
        }
        default:
          other = true;
      }
      if (other) {
        at--;
        break;
      }
      if (go) {
        if (to >>> 24 !== page) {
          if (to >>> 28 === 0xf) {
            // POP {…, PC} at the end of an exception: rp2040js restores what it saved.
            core.N = n < 0;
            core.Z = z === 0;
            core.C = c === 1;
            core.V = v === 1;
            core.cycles = base + extra + spent;
            core.BXWritePC(to >>> 0);
            touched = true;
            return false;
          }
          page = to >>> 24;
          code = codeAt(page);
        }
        at = (to & 0xffffff) >> 1;
      }
    }
    core.cycles = base + extra + spent;
    core.N = n < 0;
    core.Z = z === 0;
    core.C = c === 1;
    core.V = v === 1;
    R[15] = (page << 24) | (at << 1);
    return other;
  };

  return (until, attention) => {
    while (core.cycles < until) {
      base = core.cycles;
      extra = 0;
      touched = false;
      if (stretch(until - base)) {
        const pc = core.PC;
        if (
          codeAt(pc >>> 24) === nowhere ||
          (pc >>> 24 === RAM_PAGE && (pc & 0xffffff) >= ramBytes)
        )
          throw new LockupError("it jumped to where no program is");
        // SEV: rp2040js only notes it; the next WFE has to go on at once (ARMv6-M B1.5.18).
        if (mcu.readUint16(pc) === SEV) core.eventRegistered = true;
        core.executeInstruction();
        touched = true;
      }
      if (touched && (core.waiting || attention())) return;
    }
  };
}
