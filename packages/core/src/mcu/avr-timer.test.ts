import { AVRIOPort, AVRTimer, CPU, avrInstruction, type AVRTimerConfig } from "avr8js";
import { describe, expect, it } from "vitest";
import { ATMEGA2560_CHIP, ATMEGA328P_CHIP, type AvrChipSpec } from "./avr-chips";
import { startAvrTimer } from "./avr-timer";

/**
 * The event-driven timer (ADR 039 §5) against the library's own, tick by tick: the same program,
 * random register writes at the same cycles, and every pin edge, count, flag and interrupt compared.
 */

/** A small repeatable random generator (mulberry32). */
function random(seed: number) {
  let a = seed;
  return (below: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * below);
  };
}

/** One-cycle and two-cycle instructions in a loop; interrupts return at once (`reti`). */
function program(): Uint16Array {
  const words = new Uint16Array(1024).fill(0x9518); // reti: every vector
  words[0] = 0x940c; // jmp 0x100
  words[1] = 0x0100;
  words.fill(0x0000, 0x100, 0x110); // nop
  words[0x110] = 0xcfef; // rjmp 0x100
  return words;
}

function machine(
  spec: AvrChipSpec,
  config: AVRTimerConfig,
  start: (cpu: CPU, c: AVRTimerConfig) => void,
) {
  const cpu = new CPU(program(), 8192 + 0x100);
  start(cpu, config);
  const edges: string[] = [];
  for (const [name, port] of Object.entries(spec.ports)) {
    new AVRIOPort(cpu, port).addListener((value) => edges.push(`${cpu.cycles} ${name} ${value}`));
    cpu.writeData(port.DDR, 0xff);
  }
  let interrupts = 0;
  cpu.data[95] = 0x80; // sei
  return {
    cpu,
    edges,
    interrupts: () => interrupts,
    to(cycle: number) {
      while (cpu.cycles < cycle) {
        avrInstruction(cpu);
        cpu.tick();
        if (cpu.pc > 0 && cpu.pc < 0x100) interrupts++;
      }
    },
  };
}

const CASES: readonly (readonly [string, AvrChipSpec, string])[] = [
  ["the Uno's 8-bit timer 0", ATMEGA328P_CHIP, "timer0"],
  ["the Uno's 16-bit timer 1", ATMEGA328P_CHIP, "timer1"],
  ["the Uno's timer 2", ATMEGA328P_CHIP, "timer2"],
  ["the Mega's timer 5, three units", ATMEGA2560_CHIP, "timer5"],
];

describe.each(CASES)("%s runs as the library's", (_name, spec, id) => {
  const config = spec.timers[id]!;
  const wide = config.bits === 16;
  /** Unit C in fast PWM is where the library is wrong: kept out of the comparison. */
  const FAST = wide ? [5, 6, 7, 14, 15] : [];

  it.each(Array.from({ length: 24 }, (_, seed) => [seed]))("settings %i", (seed) => {
    const next = random(seed * 977 + config.TCCRA);
    const library = machine(spec, config, (cpu, c) => new AVRTimer(cpu, c));
    const ours = machine(spec, config, startAvrTimer);
    const both = [library, ours];
    const write = (register: number, value: number) => {
      for (const { cpu } of both) cpu.writeData(register, value);
    };
    const word = (register: number, value: number) => {
      if (wide) write(register + 1, value >> 8);
      write(register, value & 0xff);
    };
    const modes = wide
      ? Array.from({ length: 16 }, (_, i) => i).filter((m) => m !== 13)
      : [0, 1, 2, 3, 5, 7];
    let wgm = 0;
    for (let step = 0; step < 14; step++) {
      switch (step === 0 ? 0 : next(6)) {
        case 0: {
          wgm = modes[next(modes.length)]!;
          const c = config.OCRC && !FAST.includes(wgm) ? next(4) : 0;
          write(config.TCCRA, (next(4) << 6) | (next(4) << 4) | (c << 2) | (wgm & 3));
          // Speeds 1, 8 and 64, never an outside clock.
          write(config.TCCRB, ((wgm >> 2) << 3) | (1 + next(3)));
          break;
        }
        case 1:
          word(config.OCRA, 2 + next(200));
          break;
        case 2:
          word(config.OCRB, next(220));
          break;
        case 3:
          if (config.OCRC) word(config.OCRC, next(220));
          if (config.ICR) word(config.ICR, 20 + next(300));
          break;
        case 4:
          write(config.TIMSK, next(16) & (config.OCRC ? 0b1111 : 0b0111));
          break;
        default:
          word(config.TCNT, next(100));
      }
      const until = library.cpu.cycles + 200 + next(30_000);
      for (const m of both) m.to(until);
      expect(ours.cpu.cycles).toBe(library.cpu.cycles);
      // The program reads the count and the flags.
      const read = ({ cpu }: (typeof both)[number]) => [
        cpu.readData(config.TCNT),
        cpu.readData(config.TIFR),
      ];
      expect(read(ours), `mode ${wgm}, step ${step}`).toEqual(read(library));
      expect(ours.edges.length, `edges, mode ${wgm}, step ${step}`).toBe(library.edges.length);
    }
    expect(ours.edges).toEqual(library.edges);
    expect(ours.interrupts()).toBe(library.interrupts());
  });
});

it("unit C of a 16-bit timer makes fast PWM: 24 of 100 ticks HIGH, as units A and B (ADR 034 §2)", () => {
  const config = ATMEGA2560_CHIP.timers.timer5!;
  const { cpu, edges, to } = machine(ATMEGA2560_CHIP, config, startAvrTimer);
  cpu.writeData(config.ICR + 1, 0);
  cpu.writeData(config.ICR, 99);
  cpu.writeData(config.OCRC + 1, 0);
  cpu.writeData(config.OCRC, 24);
  cpu.writeData(config.TCCRA, (0b10 << 2) | 0b10);
  cpu.writeData(config.TCCRB, (0b11 << 3) | 0b010); // clk / 8
  to(8000);
  const seen = edges.slice(-20).map((line) => line.split(" ").map(Number));
  const high = seen.flatMap(([at, , value], i) => {
    const after = seen[i + 1];
    return value && after ? [after[0]! - at!] : [];
  });
  expect(high.length).toBeGreaterThan(5);
  for (const cycles of high) expect(Math.abs(cycles - 192)).toBeLessThanOrEqual(4);
});
