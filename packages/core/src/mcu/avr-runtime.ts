/**
 * What our own AVR programs share (ADR 029): the vector table, the start-up and the `millis` clock,
 * as the Arduino core sets them up.
 */
import type { AvrAssembler } from "./avr-asm";

/** ATmega328P I/O addresses (for `in` / `out`). */
const TCCR0A = 0x24;
const TCCR0B = 0x25;
const SPL = 0x3d;
const SPH = 0x3e;
const SREG = 0x3f;
/** Data-space address (`sts`). */
const TIMSK0 = 0x6e;
/** Interrupt vectors of the ATmega328P: 26, two words each (`jmp`). */
const VECTORS = 26;
const TIMER0_OVF_VECTOR = 16;

/**
 * Registers the millis clock keeps for itself (the interrupt never saves them):
 * r26:r27 (X) = millis (low 16 bits; differences stay right across the wrap), r20 = fraction,
 * r22 = SREG copy inside the interrupt.
 */
export function millisClock(asm: AvrAssembler) {
  asm.label("timer0_ovf");
  asm.in(22, SREG);
  asm.adiw(26, 1); // millis += MILLIS_INC (1)
  asm.subi(20, -3); // fract += FRACT_INC (3)
  asm.cpi(20, 125); // if fract >= FRACT_MAX (125)
  asm.brlo("timer0_done");
  asm.subi(20, 125); //   fract -= FRACT_MAX
  asm.adiw(26, 1); //   millis += 1
  asm.label("timer0_done");
  asm.out(SREG, 22);
  asm.reti();
}

/** Vector table: reset → `reset`, Timer0 overflow → `timer0_ovf`, others → back to reset. */
export function vectorTable(asm: AvrAssembler) {
  for (let vector = 0; vector < VECTORS; vector++) {
    asm.jmp(vector === 0 ? "reset" : vector === TIMER0_OVF_VECTOR ? "timer0_ovf" : "reset");
  }
}

/** Stack, zero register, Timer0 like the Arduino core's `init()`, interrupts on. */
export function startUp(asm: AvrAssembler) {
  asm.label("reset");
  asm.clr(1);
  asm.out(SREG, 1);
  asm.ldi(16, 0x08).out(SPH, 16); // stack at RAMEND = 0x08FF
  asm.ldi(16, 0xff).out(SPL, 16);
  asm.clr(20).clr(26).clr(27);
  asm.ldi(16, 0b11).out(TCCR0A, 16); // fast PWM (WGM01 | WGM00), as Arduino sets it
  asm.ldi(16, 0b011).out(TCCR0B, 16); // clk / 64
  asm.ldi(16, 0b1).sts(TIMSK0, 16); // TOIE0: overflow interrupt
}

/** "wait": r18 milliseconds (r24, r25 and r18 change). */
export function waitRoutine(asm: AvrAssembler) {
  const loops = 16_000 / 4 - 2; // sbiw and brne: 4 cycles
  asm
    .label("wait")
    .ldi(24, loops & 0xff)
    .ldi(25, loops >> 8);
  asm.label("wait-ms").sbiw(24, 1).brne("wait-ms").dec(18).brne("wait").ret();
}

/** TWI registers (data addresses). */
const TWDR = 0xbb;
const TWCR = 0xbc;
/** TWCR values: clear TWINT and go on; with START; with STOP. */
const GO = 0x84;
const GO_START = 0xa4;
const GO_STOP = 0x94;

/**
 * A message to the I2C device at `address`: "start" (START and its address), "send" for each byte in
 * r16 ("control" is the same), "stop". They change r16 and r17.
 */
export function i2cRoutines(asm: AvrAssembler, address: number) {
  asm
    .label("start")
    .ldi(17, GO_START)
    .sts(TWCR, 17)
    .call("done")
    .ldi(16, address << 1);
  asm.label("control").label("send").sts(TWDR, 16).ldi(17, GO).sts(TWCR, 17);
  asm.label("done").lds(17, TWCR).sbrs(17, 7).rjmp("done").ret(); // until TWINT
  asm.label("stop").ldi(17, GO_STOP).sts(TWCR, 17);
  asm.label("stopping").lds(17, TWCR).sbrc(17, 4).rjmp("stopping").ret();
}
