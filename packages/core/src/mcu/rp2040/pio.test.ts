import { RP2040 } from "rp2040js";
import { describe, expect, it } from "vitest";
import { CycleClock } from "./clock";
import { lookAhead, runPioInChipTime } from "./pio";

const QUIET = { debug() {}, info() {}, warn() {}, error() {} };
const PIN = 16;
const [CTRL, FSTAT, TXF0, IRQ, MEMORY] = [0x000, 0x004, 0x010, 0x030, 0x048];
const [CLKDIV, EXECCTRL, SHIFTCTRL, ADDR, INSTR, PINCTRL] = [0xc8, 0xcc, 0xd0, 0xd4, 0xd8, 0xdc];
const JOIN_RX = 0x80000000;

function chip() {
  const clock = new CycleClock();
  const mcu = new RP2040(clock);
  mcu.logger = QUIET;
  clock.attach(mcu.core);
  mcu.addClockListener((hz) => clock.setRate(hz));
  runPioInChipTime(mcu, clock);
  const [pio] = mcu.pio;
  const write = (offset: number, value: number) => pio!.writeUint32(offset, value >>> 0);
  const start = mcu.core.cycles;
  /** Changes of the pin: [cycle since the start, level]. */
  const seen: [number, boolean][] = [];
  mcu.gpio[PIN]!.ctrl = 6; // PIO 0
  let level = false;
  mcu.gpio[PIN]!.addListener(() => {
    const now = mcu.gpio[PIN]!.outputValue;
    if (now !== level) seen.push([clock.cycle - start, now]);
    level = now;
  });
  return {
    pio: pio!,
    write,
    read: (offset: number) => pio!.readUint32(offset),
    seen,
    load: (program: readonly number[]) => program.forEach((op, i) => write(MEMORY + 4 * i, op)),
    /** The processor idles until `cycle`. */
    to(cycle: number) {
      while (clock.nextAlarm() <= start + cycle) {
        mcu.core.cycles = Math.max(mcu.core.cycles, clock.nextAlarm());
        clock.ring();
      }
      mcu.core.cycles = start + cycle;
    },
  };
}

/** One optional side-set pin, programs from 0 to `top`, as the core sets up its own. */
function setUp(c: ReturnType<typeof chip>, program: readonly number[]) {
  c.load(program);
  c.write(EXECCTRL, 0x40000000 | ((program.length - 1) << 12));
  c.write(PINCTRL, (2 << 29) | (1 << 26) | (PIN << 10) | (PIN << 5));
  c.write(INSTR, 0xe081); // SET pindirs, 1
}

/** A pulse of `x` counts in a period of `isr` counts, three cycles each: how a servo is driven. */
const PULSES = [
  0x9080, // PULL noblock, side 0
  0xa027, // MOV x, osr
  0x0022, // JMP !x, 2
  0xa046, // MOV y, isr
  0x00a6, // JMP x!=y, 6
  0x1807, // JMP 7, side 1
  0xa042, // NOP
  0x0084, // JMP y--, 4
];

describe("PIO in the chip's time (ADR 042 §6)", () => {
  it("gives a servo its pulses, exact to the cycle", () => {
    const c = chip();
    setUp(c, PULSES);
    const [period, width] = [20_000, 1_500].map((us) => Math.floor((us * 125) / 3)) as [
      number,
      number,
    ];
    c.write(TXF0, period);
    c.write(INSTR, 0x8080); // PULL noblock
    c.write(INSTR, 0x60c0); // OUT isr, 32
    c.write(TXF0, width);
    c.write(CTRL, 1);
    c.to(3 * 2.5e6 + 1000);
    const rises = c.seen.filter(([, high]) => high).map(([cycle]) => cycle);
    const falls = c.seen.filter(([, high]) => !high).map(([cycle]) => cycle);
    expect(rises).toHaveLength(3);
    expect(rises[1]! - rises[0]!).toBe(3 * (period + 1) + 4);
    // From the count that matches to the next PULL: `width` rounds more, less the way to the pin.
    expect(falls[0]! - rises[0]!).toBe(3 * width + 2);
    expect((falls[0]! - rises[0]!) / 125).toBeCloseTo(1500, 0);
  });

  it("empties the queues when their sharing changes, and a joined one holds eight", () => {
    const c = chip();
    for (let i = 0; i < 4; i++) c.write(TXF0, i);
    expect((c.read(FSTAT) >> 16) & 1).toBe(1);
    const control = c.read(SHIFTCTRL);
    c.write(SHIFTCTRL, control ^ JOIN_RX);
    expect((c.read(FSTAT) >> 24) & 1).toBe(1);
    c.write(SHIFTCTRL, control ^ 0x40000000);
    for (let i = 0; i < 7; i++) c.write(TXF0, i);
    expect((c.read(FSTAT) >> 16) & 1).toBe(0);
    c.write(TXF0, 7);
    expect((c.read(FSTAT) >> 16) & 1).toBe(1);
  });

  it("says where a machine stands, and stops an endless loop for nothing", () => {
    const c = chip();
    setUp(c, PULSES);
    c.write(INSTR, 0xe020); // SET x, 0: no servo
    c.write(CTRL, 1);
    c.to(1e9);
    expect(c.read(ADDR)).toBe(2);
    expect(c.seen).toEqual([]);
  });

  it("wakes a machine that waits for data at once, on its own clock edge", () => {
    const c = chip();
    // PULL block; SET pins, 1 [3]; SET pins, 0
    setUp(c, [0x80a0, 0xe301, 0xe000]);
    c.write(CLKDIV, 10 << 16);
    c.write(CTRL, 1);
    c.to(1234);
    c.write(TXF0, 5);
    c.to(5000);
    expect(c.seen).toEqual([
      [1250, true],
      [1290, false],
    ]);
  });

  it("executes the processor's instruction before the one that waits", () => {
    const c = chip();
    setUp(c, [0x80a0, 0xe001, 0x0002]); // PULL block; SET pins, 1; JMP 2
    c.write(CTRL, 1);
    c.to(100);
    c.write(INSTR, 0x0001); // JMP 1
    c.to(200);
    expect(c.read(ADDR)).toBe(2);
    expect(c.seen).toHaveLength(1);
  });

  it("keeps two machines in step by an interrupt flag", () => {
    const c = chip();
    // 0: IRQ 0; 1: JMP 1 | 2: WAIT 1 irq 0; 3: SET pins, 1; 4: JMP 4
    setUp(c, [0xc000, 0x0001, 0x20c0, 0xe001, 0x0004]);
    const second = 0x18;
    c.write(PINCTRL + second, (1 << 26) | (PIN << 5));
    c.write(EXECCTRL + second, 4 << 12);
    c.write(INSTR + second, 0x0002);
    c.write(CTRL, 2);
    c.to(500);
    expect(c.seen).toEqual([]);
    c.write(CTRL, 3);
    c.to(600);
    expect(c.seen).toEqual([[501, true]]);
    expect(c.read(IRQ)).toBe(0);
  });

  it(
    "does what rp2040js does step by step, for any program that counts and sets a pin",
    {
      timeout: 30_000,
    },
    () => {
      let seed = 7;
      const next = (below: number) => {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        return (seed >>> 8) % below;
      };
      let changes = 0;
      for (let round = 0; round < 120; round++) {
        const size = 3 + next(8);
        const program = Array.from({ length: size }, () => {
          const delay = next(3) === 0 ? next(8) << 8 : 0;
          const side = next(5) === 0 ? 0x1000 | (next(2) << 11) : 0;
          const kind = next(10);
          const reg = 1 + next(2);
          if (kind < 5) return (next(6) << 5) | next(size) | delay | side;
          if (kind < 7) return 0xa000 | (reg << 5) | (next(2) << 3) | (1 + next(3)) | delay | side;
          if (kind < 9) return 0xe000 | (reg << 5) | next(32) | delay | side;
          return 0xe000 | next(2) | delay | side;
        });
        const x = next(2) ? next(60) : next(4000);
        const y = next(2) ? next(60) : next(4000);
        const limit = 10_000;

        const ours = chip();
        setUp(ours, program);
        const plain = new RP2040();
        plain.logger = QUIET;
        const naive = plain.pio[0]!;
        naive.run = () => {};
        program.forEach((op, i) => naive.writeUint32(MEMORY + 4 * i, op));
        naive.writeUint32(EXECCTRL, 0x40000000 | ((size - 1) << 12));
        naive.writeUint32(PINCTRL, ((2 << 29) | (1 << 26) | (PIN << 10) | (PIN << 5)) >>> 0);
        const [a, b] = [ours.pio.machines[0]!, naive.machines[0]!];
        a.x = b.x = x;
        a.y = b.y = y;
        ours.write(CTRL, 1);
        const expected: [number, boolean][] = [];
        let level = false;
        while (b.cycles <= limit) {
          const cycle = b.cycles;
          b.step();
          const now = ((naive.pinValues >> PIN) & 1) === 1;
          if (now !== level) expected.push([cycle, now]);
          level = now;
        }
        ours.to(limit);
        expect(ours.seen, program.map((op) => op.toString(16)).join(" ")).toEqual(expected);
        changes += expected.length;
        // And where it stands: after the last instruction that has begun.
        ours.read(ADDR);
        expect([a.pc, a.x, a.y]).toEqual([b.pc, b.x >>> 0, b.y >>> 0]);
      }
      expect(changes).toBeGreaterThan(1000);
    },
  );

  it("takes a long count in a few steps", () => {
    const c = chip();
    c.load([0xe041, 0x0081, 0xe001]); // SET y, 1; JMP y--, 1; SET pins, 1
    const sm = c.pio.machines[0]!;
    sm.pc = 1;
    sm.y = 4e9;
    expect(lookAhead(c.pio, sm, Number.POSITIVE_INFINITY)).toEqual({
      pc: 2,
      x: 0,
      y: 0xffffffff,
      cycles: 4e9 + 1,
      next: "effect",
    });
  });
});
