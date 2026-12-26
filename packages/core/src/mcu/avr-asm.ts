/**
 * A small AVR assembler (ADR 029) for the programs RoboSim builds itself: the built-in Blink and
 * the test programs of the emulator. Our own code from our own source, so no compiled Arduino-core
 * (LGPL) binary is shipped. Only the instructions those programs need; encodings from the AVR
 * Instruction Set Manual (Microchip DS40002198). Labels may be used before they are defined.
 */

type Fixup = { at: number; label: string; kind: "rjmp" | "branch" | "jmp" | "z" };

/** Register number checks: the encodings silently wrap otherwise. */
function reg(r: number, min = 0, max = 31): number {
  if (!Number.isInteger(r) || r < min || r > max) {
    throw new RangeError(`register r${r} is not allowed here (r${min}–r${max})`);
  }
  return r;
}
function imm(k: number, bits: number): number {
  if (!Number.isInteger(k) || k < 0 || k >= 1 << bits) {
    throw new RangeError(`constant ${k} does not fit in ${bits} bits`);
  }
  return k;
}
/** An 8-bit constant; negative values are taken as their two's complement (`subi r20, -3`). */
const byte = (k: number) => imm(k < 0 ? k + 256 : k, 8);

export class AvrAssembler {
  /** Program words (16 bit). */
  private readonly words: number[] = [];
  private readonly labels = new Map<string, number>();
  private readonly fixups: Fixup[] = [];

  /** Word address of the next instruction. */
  get here(): number {
    return this.words.length;
  }

  /** Puts the next instruction at word address `address` (filling the gap with `nop`). */
  org(address: number): this {
    if (address < this.words.length)
      throw new RangeError(`org 0x${address.toString(16)} goes back`);
    while (this.words.length < address) this.words.push(0x0000);
    return this;
  }

  label(name: string): this {
    if (this.labels.has(name)) throw new Error(`label "${name}" is defined twice`);
    this.labels.set(name, this.words.length);
    return this;
  }

  private emit(...words: number[]): this {
    for (const word of words) this.words.push(word & 0xffff);
    return this;
  }

  // ─── Data transfer and arithmetic ──────────────────────────────────────────────────────────────
  ldi(d: number, k: number) {
    const K = byte(k);
    return this.emit(0xe000 | ((K & 0xf0) << 4) | ((reg(d, 16) - 16) << 4) | (K & 0x0f));
  }
  private immOp(op: number, d: number, k: number) {
    const K = byte(k);
    return this.emit(op | ((K & 0xf0) << 4) | ((reg(d, 16) - 16) << 4) | (K & 0x0f));
  }
  subi(d: number, k: number) {
    return this.immOp(0x5000, d, k);
  }
  sbci(d: number, k: number) {
    return this.immOp(0x4000, d, k);
  }
  cpi(d: number, k: number) {
    return this.immOp(0x3000, d, k);
  }
  private twoReg(op: number, d: number, r: number) {
    reg(d);
    reg(r);
    return this.emit(op | ((r & 0x10) << 5) | (d << 4) | (r & 0x0f));
  }
  mov(d: number, r: number) {
    return this.twoReg(0x2c00, d, r);
  }
  eor(d: number, r: number) {
    return this.twoReg(0x2400, d, r);
  }
  add(d: number, r: number) {
    return this.twoReg(0x0c00, d, r);
  }
  adc(d: number, r: number) {
    return this.twoReg(0x1c00, d, r);
  }
  sub(d: number, r: number) {
    return this.twoReg(0x1800, d, r);
  }
  sbc(d: number, r: number) {
    return this.twoReg(0x0800, d, r);
  }
  cp(d: number, r: number) {
    return this.twoReg(0x1400, d, r);
  }
  cpc(d: number, r: number) {
    return this.twoReg(0x0400, d, r);
  }
  /** `clr rd` is `eor rd, rd`. */
  clr(d: number) {
    return this.eor(d, d);
  }
  movw(d: number, r: number) {
    if (d % 2 || r % 2) throw new RangeError("movw needs even registers");
    return this.emit(0x0100 | ((reg(d) / 2) << 4) | (reg(r) / 2));
  }
  private wordImm(op: number, d: number, k: number) {
    if (![24, 26, 28, 30].includes(d))
      throw new RangeError("adiw / sbiw need r24, r26, r28 or r30");
    const K = imm(k, 6);
    return this.emit(op | ((K & 0x30) << 2) | (((d - 24) / 2) << 4) | (K & 0x0f));
  }
  adiw(d: number, k: number) {
    return this.wordImm(0x9600, d, k);
  }
  sbiw(d: number, k: number) {
    return this.wordImm(0x9700, d, k);
  }
  inc(d: number) {
    return this.emit(0x9403 | (reg(d) << 4));
  }
  dec(d: number) {
    return this.emit(0x940a | (reg(d) << 4));
  }

  // ─── I/O and memory ────────────────────────────────────────────────────────────────────────────
  out(a: number, r: number) {
    const A = imm(a, 6);
    return this.emit(0xb800 | ((A & 0x30) << 5) | (reg(r) << 4) | (A & 0x0f));
  }
  in(d: number, a: number) {
    const A = imm(a, 6);
    return this.emit(0xb000 | ((A & 0x30) << 5) | (reg(d) << 4) | (A & 0x0f));
  }
  sbi(a: number, bit: number) {
    return this.emit(0x9a00 | (imm(a, 5) << 3) | imm(bit, 3));
  }
  cbi(a: number, bit: number) {
    return this.emit(0x9800 | (imm(a, 5) << 3) | imm(bit, 3));
  }
  /** Skips the next instruction when bit `bit` of I/O register `a` is clear / set. */
  sbic(a: number, bit: number) {
    return this.emit(0x9900 | (imm(a, 5) << 3) | imm(bit, 3));
  }
  sbis(a: number, bit: number) {
    return this.emit(0x9b00 | (imm(a, 5) << 3) | imm(bit, 3));
  }
  /** Skips the next instruction when bit `bit` of register `r` is clear / set. */
  sbrc(r: number, bit: number) {
    return this.emit(0xfc00 | (reg(r) << 4) | imm(bit, 3));
  }
  sbrs(r: number, bit: number) {
    return this.emit(0xfe00 | (reg(r) << 4) | imm(bit, 3));
  }
  sts(address: number, r: number) {
    return this.emit(0x9200 | (reg(r) << 4), imm(address, 16));
  }
  lds(d: number, address: number) {
    return this.emit(0x9000 | (reg(d) << 4), imm(address, 16));
  }
  /** Loads from flash at Z (r31:r30, a byte address) and moves Z on. */
  lpmZ(d: number) {
    return this.emit(0x9005 | (reg(d) << 4));
  }
  /** Constant bytes in flash (an odd one out is padded with 0). */
  data(bytes: readonly number[]) {
    for (let i = 0; i < bytes.length; i += 2) {
      this.emit(byte(bytes[i]!) | (byte(bytes[i + 1] ?? 0) << 8));
    }
    return this;
  }
  /** Z = the byte address of `label`, for `lpmZ`. */
  ldiZ(label: string) {
    this.fixups.push({ at: this.here, label, kind: "z" });
    return this.ldi(30, 0).ldi(31, 0);
  }
  push(r: number) {
    return this.emit(0x920f | (reg(r) << 4));
  }
  pop(d: number) {
    return this.emit(0x900f | (reg(d) << 4));
  }

  // ─── Control ───────────────────────────────────────────────────────────────────────────────────
  nop() {
    return this.emit(0x0000);
  }
  sei() {
    return this.emit(0x9478);
  }
  cli() {
    return this.emit(0x94f8);
  }
  reti() {
    return this.emit(0x9518);
  }
  ret() {
    return this.emit(0x9508);
  }
  rjmp(label: string) {
    this.fixups.push({ at: this.here, label, kind: "rjmp" });
    return this.emit(0xc000);
  }
  rcall(label: string) {
    this.fixups.push({ at: this.here, label, kind: "rjmp" });
    return this.emit(0xd000);
  }
  jmp(label: string) {
    this.fixups.push({ at: this.here, label, kind: "jmp" });
    return this.emit(0x940c, 0x0000);
  }
  /** Long call (anywhere in flash), as jmp. */
  call(label: string) {
    this.fixups.push({ at: this.here, label, kind: "jmp" });
    return this.emit(0x940e, 0x0000);
  }
  private branch(code: number, label: string) {
    this.fixups.push({ at: this.here, label, kind: "branch" });
    return this.emit(code);
  }
  breq(label: string) {
    return this.branch(0xf001, label);
  }
  brne(label: string) {
    return this.branch(0xf401, label);
  }
  /** Branch if lower (unsigned): carry set. */
  brlo(label: string) {
    return this.branch(0xf000, label);
  }
  /** Branch if same or higher (unsigned): carry clear. */
  brsh(label: string) {
    return this.branch(0xf400, label);
  }

  /** The program as bytes (little-endian words, as in flash), labels resolved. */
  bytes(): Uint8Array {
    const words = [...this.words];
    for (const fix of this.fixups) {
      const target = this.labels.get(fix.label);
      if (target === undefined) throw new Error(`label "${fix.label}" is not defined`);
      const offset = target - (fix.at + 1);
      const word = words[fix.at] ?? 0;
      if (fix.kind === "rjmp") {
        if (offset < -2048 || offset > 2047)
          throw new RangeError(`"${fix.label}" is too far for rjmp`);
        words[fix.at] = word | (offset & 0x0fff);
      } else if (fix.kind === "branch") {
        if (offset < -64 || offset > 63)
          throw new RangeError(`"${fix.label}" is too far for a branch`);
        words[fix.at] = word | ((offset & 0x7f) << 3);
      } else if (fix.kind === "z") {
        const low = (2 * target) & 0xff;
        const high = (2 * target) >> 8;
        words[fix.at] = word | ((low & 0xf0) << 4) | (low & 0x0f);
        words[fix.at + 1] = (words[fix.at + 1] ?? 0) | ((high & 0xf0) << 4) | (high & 0x0f);
      } else {
        if (target >= 0x10000) throw new RangeError("jmp beyond 128 KiB is not supported");
        words[fix.at + 1] = target;
      }
    }
    const out = new Uint8Array(words.length * 2);
    words.forEach((word, i) => {
      out[2 * i] = word & 0xff;
      out[2 * i + 1] = word >> 8;
    });
    return out;
  }
}
