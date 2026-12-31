/**
 * The built-in servo program (ADR 038 §2), our own, and the sketch that does the same with Arduino's
 * Servo library: a potentiometer on A0 turns a servo on D9. The library makes its pulses with
 * Timer1's interrupts on any pin; this program lets Timer1 make them on D9 by itself, 16 bits fine.
 */
import { AvrAssembler } from "./avr-asm";
import { waitRoutine } from "./avr-runtime";

const DDRB = 0x04;
const TCCR1A = 0x80;
const TCCR1B = 0x81;
const ICR1L = 0x86;
const ICR1H = 0x87;
const OCR1AL = 0x88;
const OCR1AH = 0x89;
const ADCL = 0x78;
const ADCH = 0x79;
const ADCSRA = 0x7a;
const ADMUX = 0x7c;

/** Pulses of the Servo library (µs): 0° and 180°, every 20 ms. */
export const SERVO_PULSE_MIN = 544;
export const SERVO_PULSE_MAX = 2400;
/** Timer1 counts half microseconds (16 MHz / 8). */
const TICKS = 2;
/** Ticks per step of analogRead, times 256. */
const SLOPE = Math.round(((SERVO_PULSE_MAX - SERVO_PULSE_MIN) * TICKS * 256) / 1023);

export function servoKnobProgram(): Uint8Array {
  const asm = new AvrAssembler();
  asm.clr(1);
  asm.ldi(16, 0x08).out(0x3e, 16).ldi(16, 0xff).out(0x3d, 16); // stack at RAMEND = 0x08FF
  const top = 20_000 * TICKS - 1;
  asm.ldi(16, top >> 8).sts(ICR1H, 16);
  asm.ldi(16, top & 0xff).sts(ICR1L, 16);
  asm.ldi(16, 0b0100_0000).sts(ADMUX, 16); // DEFAULT reference (AVCC), channel 0
  asm.ldi(16, 0b1000_0111).sts(ADCSRA, 16); // ADEN, clk / 128
  asm.clr(12); // the pulses have not started
  asm.label("loop");
  asm.ldi(16, 0b1100_0111).sts(ADCSRA, 16); // ADSC: analogRead(A0)
  asm.label("adc").lds(17, ADCSRA).sbrc(17, 6).rjmp("adc");
  asm.lds(24, ADCL).lds(25, ADCH);
  // r22:r21:r20 = value · SLOPE by adding; without the low byte: ticks above 0°.
  asm.clr(20).clr(21).clr(22);
  asm.ldi(16, SLOPE & 0xff).mov(10, 16);
  asm.ldi(16, SLOPE >> 8).mov(11, 16);
  asm.label("add").cp(24, 1).cpc(25, 1).breq("added");
  asm.add(20, 10).adc(21, 11).adc(22, 1).sbiw(24, 1).rjmp("add");
  asm.label("added");
  const base = SERVO_PULSE_MIN * TICKS;
  asm.subi(21, -base & 0xff).sbci(22, (-base >> 8) & 0xff);
  asm.sts(OCR1AH, 22).sts(OCR1AL, 21);
  asm.sbrc(12, 0).rjmp("started");
  asm.ldi(16, 0b1000_0010).sts(TCCR1A, 16); // OC1A = D9, fast PWM with TOP = ICR1 …
  asm.ldi(16, 0b0001_1010).sts(TCCR1B, 16); // … clk / 8
  asm.sbi(DDRB, 1).inc(12);
  asm.label("started").ldi(18, 15).call("wait").jmp("loop");
  waitRoutine(asm);
  return asm.bytes();
}

export const SERVO_KNOB_SKETCH = `// Servo knob: a potentiometer on A0 turns a servo on pin 9 to an angle from 0 to 180 degrees.

#include <Servo.h>  // Arduino's own library

Servo servo;

void setup() {
  servo.attach(9);  // the servo's signal wire (orange)
}

void loop() {
  int value = analogRead(A0);                // 0 to 1023
  int angle = map(value, 0, 1023, 0, 180);   // the same as an angle
  servo.write(angle);                        // the library sends the pulses, 50 a second
  delay(15);
}
`;
