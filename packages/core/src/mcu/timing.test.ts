import { describe, expect, it } from "vitest";
import { AvrAssembler } from "./avr-asm";
import { createAvrChip } from "./avr-chip";
import { boardById } from "./boards";

/**
 * The chip's clocks against its own cycle counter (ADR 036 §4; ADR 028 asks for < 0.1 %). `millis`
 * counts Timer0's overflows and `micros` reads TCNT0 between them, `delay` waits on `micros` and
 * `delayMicroseconds` is a counted loop: these programs do the same, with PWM and the serial port
 * busy beside them. Data addresses as in the ATmega328P datasheet.
 */
const UNO = boardById("arduino-uno")!;
const HZ = UNO.mcu.clockHz;
const D8 = 0; // PB0
const DDRB = 0x04;
const PINB = 0x03;
const TCNT0 = 0x26;

/** Timer0 as the Arduino core sets it; Timer1 PWM on D9; the serial port at 115 200 baud. */
function setUp(asm: AvrAssembler) {
  const set = (address: number, value: number) => asm.ldi(16, value).sts(address, 16);
  set(0x44, 0b11); // TCCR0A: fast PWM
  set(0x45, 0b011); // TCCR0B: clk / 64
  asm.ldi(16, 0b0000_0011).out(DDRB, 16); // D8, D9 outputs
  set(0x81, 0b011); // TCCR1B: clk / 64
  set(0x88, 100); // OCR1AL: analogWrite(9, 100)
  set(0x80, 0b1000_0001); // TCCR1A: phase-correct, COM1A1
  set(0xc0, 0x02); // U2X0
  set(0xc4, 16); // UBRR0L: 115 200 baud
  set(0xc1, 0x08); // TXEN0
}

/** Times (s) of D8's changes in `seconds`. */
function d8Changes(asm: AvrAssembler, seconds: number) {
  const chip = createAvrChip(UNO, asm.bytes());
  const times: number[] = [];
  while (chip.cycles < seconds * HZ) {
    for (const change of chip.runTo(seconds * HZ, true).changes) {
      if (change.pin === "D8") times.push(change.cycle / HZ);
    }
  }
  return times.slice(1); // the first is pinMode's
}

describe("chip timing", { timeout: 60_000 }, () => {
  it("counts Timer0 (millis, micros) to better than 0.1 %, with PWM and serial running", () => {
    // Toggles D8 whenever bit 5 of TCNT0 changes (every 32 counts = 128 µs of micros()), sending
    // a byte each time.
    const asm = new AvrAssembler();
    setUp(asm);
    asm.clr(18);
    asm.label("wait").in(17, TCNT0).mov(19, 17).eor(17, 18).sbrs(17, 5).rjmp("wait");
    asm.mov(18, 19).sbi(PINB, D8).sts(0xc6, 19).rjmp("wait");
    const times = d8Changes(asm, 1.05);
    expect(times.length).toBeGreaterThan(8_000);
    const first = times[0]!;
    // Each toggle is seen by a short polling loop: within 1 µs of its count, never drifting.
    const worst = Math.max(...times.map((t, n) => Math.abs(t - first - n * 128e-6)));
    expect(worst).toBeLessThan(1e-6);
    const second = (times[7812]! - first) / (7812 * 128e-6);
    expect(Math.abs(second - 1)).toBeLessThan(1e-5);
  });

  it("runs a counted loop (delayMicroseconds) to the cycle", () => {
    // As the Arduino core's: sbiw + brne, 4 cycles a turn; 400 turns = 100 µs.
    const asm = new AvrAssembler();
    setUp(asm);
    asm.label("again").sbi(PINB, D8);
    asm.ldi(24, 400 & 0xff).ldi(25, 400 >> 8);
    asm.label("turn").sbiw(24, 1).brne("turn").rjmp("again");
    const times = d8Changes(asm, 0.01);
    // sbi 2 + ldi 2 + 400 · 4 − 1 (the last brne falls through) + rjmp 2 = 1605 cycles.
    for (let n = 1; n < times.length; n++)
      expect((times[n]! - times[n - 1]!) * HZ).toBeCloseTo(1605, 6);
    expect(times.length).toBeGreaterThan(90);
  });
});
