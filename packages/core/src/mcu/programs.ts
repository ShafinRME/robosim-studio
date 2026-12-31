/**
 * Built-in programs (ADR 029): ready-made firmware a board can run before the compile service
 * exists (Day 36). Written here in AVR assembly with our own assembler, so they are MIT like the
 * rest of RoboSim and rebuild from this source: no compiled Arduino-core binary is shipped.
 *
 * Blink behaves like the Arduino "Blink" example and keeps time like the Arduino core: Timer0 runs
 * at clk/64 in fast-PWM mode and overflows every 1.024 ms (16 MHz); its interrupt adds 1 to
 * `millis` and 3/125 of a millisecond to a fraction, exactly as `wiring.c` does, so `millis` is
 * right on average to the crystal's accuracy. The LED on D13 (PB5) turns on at start and changes
 * every 1000 ms of `millis`, counted from the start (no drift).
 *
 * Button behaves like the Arduino "Button" example wired the usual way, with the input pull-up:
 * D2 is INPUT_PULLUP, a push button joins D2 to GND, and the LED on D13 is on while the button is
 * pressed (D2 reads LOW). Like a sketch's `loop()`, it reads the pin and writes the LED again and
 * again (writing the same level changes nothing).
 */
import { AvrAssembler } from "./avr-asm";
import { UNO_TARGET, millisClock, startUp, targetOf, vectorTable } from "./avr-runtime";
import { toIntelHex } from "./hex";
import { LCD_SKETCH, lcdProgram } from "./lcd-program";
import { OLED_LIBRARY_SKETCH, OLED_SKETCH, oledProgram } from "./oled-program";
import { SERVO_KNOB_SKETCH, servoKnobProgram } from "./servo-program";

/** ATmega328P I/O addresses (for `in` / `out` / `sbi`; data address − 0x20). */
const PINB = 0x03;
const PIND = 0x09;
const PORTD = 0x0b;
const DDRB = 0x04;
const PORTB = 0x05;
const SPL = 0x3d;
const SPH = 0x3e;
const SREG = 0x3f;
/** Interrupt vectors of the ATmega328P: 26, two words each (`jmp`). */
const VECTORS = 26;

/** Built-in Blink: D13 on for 1 s, off for 1 s, forever. */
export function blinkProgram(periodMs = 1000, target = UNO_TARGET): Uint8Array {
  if (!Number.isInteger(periodMs) || periodMs < 1 || periodMs > 30_000) {
    throw new RangeError("blink period must be 1–30 000 ms");
  }
  const asm = new AvrAssembler();
  vectorTable(asm, target);
  millisClock(asm);
  startUp(asm, target);
  const { led } = target;
  asm.sbi(led.ddr, led.bit); // pinMode(13, OUTPUT)
  asm.sbi(led.port, led.bit); // digitalWrite(13, HIGH)
  asm.sei();
  asm.cli().movw(24, 26).sei(); // start = millis()
  asm.label("wait");
  asm.cli().movw(16, 26).sei(); // now = millis() (read with interrupts off: two bytes)
  asm.sub(16, 24).sbc(17, 25); // elapsed = now − start
  asm.cpi(16, periodMs & 0xff);
  asm.ldi(18, periodMs >> 8);
  asm.cpc(17, 18);
  asm.brlo("wait"); // until elapsed ≥ period
  asm.sbi(led.pin, led.bit); // writing 1 to a PIN bit toggles the pin (ATmega328P datasheet §14.2.2)
  asm.subi(24, -periodMs & 0xff); // start += period (from the start: no drift)
  asm.sbci(25, (-periodMs >> 8) & 0xff);
  asm.rjmp("wait");
  return asm.bytes();
}

// USART0 registers (data addresses, ATmega328P datasheet 20.11) and the flags polled below.
const UCSR0A = 0xc0;
const UCSR0B = 0xc1;
const UCSR0C = 0xc2;
const UBRR0L = 0xc4;
const UBRR0H = 0xc5;
const UDR0 = 0xc6;
const RXC0 = 7;
const UDRE0 = 5;

/**
 * A serial test program (ADR 033), our own: `Serial.begin(9600)` as the Arduino core sets it up
 * (U2X, UBRR 207 → 9615 baud), sends `greeting`, then answers every byte it receives: with the
 * byte itself, or with `shift` 1 the next one ("a" → "b"; a new line stays a new line), which
 * tests use to tell an answer from the question. The built-in Serial echo is shift 0.
 */
export function serialEchoProgram(greeting = "Hi\n", shift: 0 | 1 = 1): Uint8Array {
  const asm = new AvrAssembler();
  const send = (id: string) =>
    asm.label(`wait-${id}`).lds(17, UCSR0A).sbrs(17, UDRE0).rjmp(`wait-${id}`).sts(UDR0, 16);
  asm.ldi(16, 0).sts(UBRR0H, 16).ldi(16, 207).sts(UBRR0L, 16);
  asm.ldi(16, 0x02).sts(UCSR0A, 16); // U2X0
  asm.ldi(16, 0x06).sts(UCSR0C, 16); // 8 data bits, no parity, 1 stop bit
  asm.ldi(16, 0x18).sts(UCSR0B, 16); // RXEN0 | TXEN0
  for (const [i, ch] of [...greeting].entries()) {
    asm.ldi(16, ch.charCodeAt(0) & 0xff);
    send(`greet${i}`);
  }
  asm.label("loop").lds(17, UCSR0A).sbrs(17, RXC0).rjmp("loop");
  asm.lds(16, UDR0);
  if (shift) asm.cpi(16, 0x0a).breq("send").inc(16); // keep "\n" so lines stay lines
  asm.label("send");
  send("echo");
  asm.rjmp("loop");
  return asm.bytes();
}

/** Built-in Button: D13 follows a push button from D2 to GND (D2 with the pull-up on). */
export function buttonProgram(target = UNO_TARGET): Uint8Array {
  const asm = new AvrAssembler();
  vectorTable(asm, target);
  millisClock(asm);
  startUp(asm, target);
  const { led, pin2 } = target;
  asm.sbi(pin2.port, pin2.bit); // pinMode(2, INPUT_PULLUP): its DDR bit stays 0, PORT = 1
  asm.sbi(led.ddr, led.bit); // pinMode(13, OUTPUT)
  asm.sei();
  asm.label("loop");
  asm.sbic(pin2.pin, pin2.bit); // if (digitalRead(2) == LOW) …
  asm.rjmp("released");
  asm.sbi(led.port, led.bit); //   digitalWrite(13, HIGH)
  asm.rjmp("loop");
  asm.label("released");
  asm.cbi(led.port, led.bit); // else digitalWrite(13, LOW)
  asm.rjmp("loop");
  return asm.bytes();
}

/** Quiet time (ms) after which a change of the button's pin counts as a new press. */
export const DEBOUNCE_MS = 20;
// External interrupt 0 and Timer1 (ATmega328P datasheet 13.2, 16.11).
const EICRA = 0x69;
const EIMSK = 0x1d;
const TIFR1 = 0x16;
const TIMSK1 = 0x6f;
const TCNT1L = 0x84;
const TCNT1H = 0x85;
const INT0_VECTOR = 1;
const TIMER1_OVF_VECTOR = 13;

/**
 * Built-in Button interrupt (ADR 036 §5), our own: does what BUTTON_INTERRUPT_SKETCH does.
 * Every change of D2 (INPUT_PULLUP, a button to GND) interrupts; the first LOW after 20 ms of
 * quiet is a press: it toggles D13 and its time is kept. The loop then prints
 * `press:1,changes:7,at_us:1234568` at 9600 baud.
 *
 * Time is Timer1 at clk / 64 with its overflows counted: 4 µs a tick, as the core's `micros`.
 * Registers the interrupts keep: r3:r2 overflows, r5:r4 changes, r7:r6 presses, r11:r8 the press's
 * time, r15:r12 the last change's time (ticks).
 */
export function buttonInterruptProgram(): Uint8Array {
  const asm = new AvrAssembler();
  for (let vector = 0; vector < VECTORS; vector++) {
    const target = { [INT0_VECTOR]: "int0", [TIMER1_OVF_VECTOR]: "timer1_ovf" }[vector];
    asm.jmp(target ?? "reset");
  }
  asm.label("timer1_ovf").push(16).in(16, SREG).inc(2).brne("ovf-done").inc(3);
  asm.label("ovf-done").out(SREG, 16).pop(16).reti();

  // now: r23:r20 = ticks, with interrupts off (an overflow still waiting is added).
  asm.label("now").lds(20, TCNT1L).lds(21, TCNT1H).movw(22, 2);
  asm.in(16, TIFR1).sbrs(16, 0).ret();
  asm.sbrc(21, 7).ret();
  asm.subi(22, -1).sbci(23, -1).ret();

  const saved = [20, 21, 22, 23, 24, 25, 26, 27];
  const ticks = (DEBOUNCE_MS * 1000) / 4 + 1; // "more than 20 ms"
  asm.label("int0").push(16).in(16, SREG).push(16);
  for (const r of saved) asm.push(r);
  asm.inc(4).brne("changes-done").inc(5).label("changes-done"); // changes++
  asm.call("now");
  asm.movw(24, 20).movw(26, 22).sub(24, 12).sbc(25, 13).sbc(26, 14).sbc(27, 15);
  asm.ldi(16, ticks & 0xff).cp(24, 16);
  asm.ldi(16, ticks >> 8).cpc(25, 16);
  asm.ldi(16, 0).cpc(26, 16).cpc(27, 16).brlo("int0-done"); // still bouncing
  asm.sbic(PIND, 2).rjmp("int0-done"); // let go, not pressed
  asm.inc(6).brne("presses-done").inc(7).label("presses-done"); // presses++
  asm.movw(8, 20).movw(10, 22).sbi(PINB, 5); // pressedAt = now, toggle the LED
  asm.label("int0-done").movw(12, 20).movw(14, 22); // lastChange = now
  for (const r of [...saved].reverse()) asm.pop(r);
  asm.pop(16).out(SREG, 16).pop(16).reti();

  const print = (text: string) => {
    for (const ch of text) asm.ldi(16, ch.charCodeAt(0)).call("send");
  };
  asm.label("reset").clr(1).out(SREG, 1);
  asm.ldi(16, 0x08).out(SPH, 16); // stack at RAMEND = 0x08FF
  asm.ldi(16, 0xff).out(SPL, 16);
  for (let r = 2; r <= 15; r++) asm.clr(r);
  asm.clr(30).clr(31); // r31:r30 = printed
  asm.ldi(16, 0).sts(UBRR0H, 16).ldi(16, 207).sts(UBRR0L, 16); // Serial.begin(9600)
  asm.ldi(16, 0x02).sts(UCSR0A, 16); // U2X0
  asm.ldi(16, 0x06).sts(UCSR0C, 16); // 8N1
  asm.ldi(16, 0x08).sts(UCSR0B, 16); // TXEN0: the sketch only sends
  asm.sts(TCCR1A, 1).ldi(16, 0b011).sts(TCCR1B, 16).ldi(16, 1).sts(TIMSK1, 16);
  asm.sbi(DDRB, 5).sbi(PORTD, 2); // pinMode(13, OUTPUT); pinMode(2, INPUT_PULLUP)
  asm.ldi(16, 0b01).sts(EICRA, 16).sbi(EIMSK, 0).sei(); // attachInterrupt(…, CHANGE)

  asm.label("loop").cli().movw(28, 6).sei();
  asm.cp(28, 30).cpc(29, 31).brne("pressed").rjmp("loop");
  asm.label("pressed").ldi(18, DEBOUNCE_MS).call("delay");
  asm.cli().movw(30, 6).movw(28, 4);
  for (const r of [11, 10, 9, 8]) asm.push(r);
  asm.sei();
  print("press:");
  asm.movw(20, 30).clr(22).clr(23).call("print-number");
  print(",changes:");
  asm.movw(20, 28).clr(22).clr(23).call("print-number");
  print(",at_us:");
  for (const r of [20, 21, 22, 23]) asm.pop(r);
  for (let k = 0; k < 2; k++) asm.add(20, 20).adc(21, 21).adc(22, 22).adc(23, 23); // ticks · 4
  asm.call("print-number");
  print("\r\n");
  asm.rjmp("loop");

  // print-number: r23:r20 in decimal, no leading zeros (r19 = a digit was printed).
  asm.label("print-number").clr(19);
  for (let power = 1_000_000_000; power >= 10; power /= 10) {
    asm.ldi(16, 0x30);
    for (let k = 0; k < 4; k++) asm.ldi(24 + k, Math.floor(power / 256 ** k) % 256);
    asm.label(`digit-${power}`).cp(20, 24).cpc(21, 25).cpc(22, 26).cpc(23, 27);
    asm.brlo(`digit-${power}-done`);
    asm.sub(20, 24).sbc(21, 25).sbc(22, 26).sbc(23, 27).inc(16).rjmp(`digit-${power}`);
    asm.label(`digit-${power}-done`).cpi(16, 0x30).brne(`digit-${power}-print`);
    asm.cpi(19, 0).breq(`digit-${power}-skip`);
    asm.label(`digit-${power}-print`).ldi(19, 1).call("send");
    asm.label(`digit-${power}-skip`);
  }
  asm.ldi(16, 0x30).add(16, 20).call("send").ret();
  asm.label("send").lds(17, UCSR0A).sbrs(17, UDRE0).rjmp("send").sts(UDR0, 16).ret();
  delayRoutine(asm);
  return asm.bytes();
}

/** Button interrupt, as an Arduino sketch. */
export const BUTTON_INTERRUPT_SKETCH = `// Button interrupt: attachInterrupt catches every press on pin 2, with debounce.
// A real contact bounces: it opens and closes a few times before it rests. Only a
// change after ${DEBOUNCE_MS} ms of quiet counts as a new press.

const byte BUTTON = 2;               // an interrupt pin of the Uno (2 or 3)
const byte LED = 13;
const unsigned long QUIET_US = ${DEBOUNCE_MS}000;  // debounce time in microseconds

volatile unsigned int presses = 0;   // volatile: changed by the interrupt
volatile unsigned int changes = 0;
volatile unsigned long pressedAt = 0;
unsigned long lastChange = 0;
unsigned int printed = 0;

void onChange() {                    // runs at once, whatever loop() is doing
  unsigned long now = micros();
  changes++;
  if (now - lastChange > QUIET_US && digitalRead(BUTTON) == LOW) {
    presses++;
    pressedAt = now;
    digitalWrite(LED, !digitalRead(LED));
  }
  lastChange = now;
}

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);     // HIGH until the button joins it to GND
  attachInterrupt(digitalPinToInterrupt(BUTTON), onChange, CHANGE);
}

void loop() {
  noInterrupts();                    // take the numbers while they cannot change
  unsigned int count = presses;
  interrupts();
  if (count == printed) return;

  delay(${DEBOUNCE_MS});                         // let the contact come to rest
  noInterrupts();
  count = presses;
  unsigned int seen = changes;
  unsigned long at = pressedAt;
  interrupts();
  printed = count;

  Serial.print("press:");
  Serial.print(count);
  Serial.print(",changes:");         // all changes of the pin so far, bounces too
  Serial.print(seen);
  Serial.print(",at_us:");           // when, in microseconds since the start
  Serial.println(at);
}
`;

/** Steps of one period in the Serial plotter sketch. */
export const PLOTTER_STEPS = 40;
/** delay() between two lines of the Serial plotter sketch, in ms. */
export const PLOTTER_DELAY_MS = 20;

/** `Serial.print(x)` of a float: two decimals, rounded by adding 0.005 (Arduino's Print.cpp). */
export function arduinoFloat(x: number): string {
  let out = "";
  let v = x;
  if (v < 0) {
    out = "-";
    v = -v;
  }
  v += 0.005;
  const whole = Math.floor(v);
  let rest = v - whole;
  out += `${whole}.`;
  for (let k = 0; k < 2; k++) {
    rest *= 10;
    const digit = Math.min(9, Math.floor(rest));
    out += String(digit);
    rest -= digit;
  }
  return out;
}

/**
 * The lines the Serial plotter sketch prints in one period, as an Uno prints them: float maths
 * (PI as a float, so sin(PI) is a tiny negative number and prints "-0.00"), two decimals.
 */
export function plotterLines(): string[] {
  const f = Math.fround;
  return Array.from({ length: PLOTTER_STEPS }, (_, i) => {
    const angle = f(f(f(2 * f(Math.PI)) * i) / PLOTTER_STEPS);
    const sine = Math.sin(angle);
    const triangle =
      i < PLOTTER_STEPS / 2 ? -1 + (4 * i) / PLOTTER_STEPS : 3 - (4 * i) / PLOTTER_STEPS;
    return `sine:${arduinoFloat(sine)},triangle:${arduinoFloat(triangle)}\r\n`;
  });
}

/**
 * Built-in Serial plotter (ADR 033 §5), our own: Serial.begin(9600), then forever the lines of
 * `plotterLines()` with a 20 ms pause after each, as the sketch prints them. The lines are
 * computed here and sent from the program (no floating point on the chip): what reaches the
 * Serial Plotter is byte for byte what the compiled sketch sends.
 */
export function serialPlotterProgram(lines = plotterLines(), delayMs = PLOTTER_DELAY_MS) {
  const asm = new AvrAssembler();
  asm.clr(1);
  asm.ldi(16, 0x08).out(SPH, 16); // stack at RAMEND = 0x08FF
  asm.ldi(16, 0xff).out(SPL, 16);
  asm.ldi(16, 0).sts(UBRR0H, 16).ldi(16, 207).sts(UBRR0L, 16);
  asm.ldi(16, 0x02).sts(UCSR0A, 16); // U2X0
  asm.ldi(16, 0x06).sts(UCSR0C, 16); // 8N1
  asm.ldi(16, 0x08).sts(UCSR0B, 16); // TXEN0: the sketch only sends
  asm.label("loop");
  for (const line of lines) {
    for (const ch of line) asm.ldi(16, ch.charCodeAt(0) & 0xff).call("send");
    asm.ldi(18, delayMs).call("delay");
  }
  asm.jmp("loop");
  // send: waits until the transmit buffer is free (UDRE0), then writes r16.
  asm.label("send").lds(17, UCSR0A).sbrs(17, UDRE0).rjmp("send").sts(UDR0, 16).ret();
  delayRoutine(asm);
  return asm.bytes();
}

/**
 * `delay`: r18 milliseconds (1–255) without interrupts, 4 cycles × 4000 = 16 000 cycles = 1 ms at
 * 16 MHz (uses r24:r25).
 */
function delayRoutine(asm: AvrAssembler) {
  asm
    .label("delay")
    .ldi(24, 4000 & 0xff)
    .ldi(25, 4000 >> 8);
  asm.label("delay-ms").sbiw(24, 1).brne("delay-ms");
  asm.dec(18).brne("delay");
  asm.ret();
}

// Timer1 (data addresses, ATmega328P datasheet 15.11) and its compare unit A on PB1 = D9.
const TCCR1A = 0x80;
const TCCR1B = 0x81;
const OCR1AL = 0x88;
const OCR1AH = 0x89;
/** TCCR1A for `analogWrite(9, …)`: 8-bit phase-correct PWM (WGM10, as `init()` sets it) + COM1A1. */
const PWM_ON = 0b1000_0001;
const PWM_OFF = 0b0000_0001;
/** The built-in fade's step (`fadeAmount`) and its pause after each step (ms). */
export const FADE_STEP = 5;
export const FADE_DELAY_MS = 30;

/**
 * Built-in Fade (ADR 034): the LED on D9 fades in and out, as the Arduino "Fade" example does.
 * Timer1 runs as the Arduino core's `init()` sets it (clk/64, 8-bit phase-correct PWM: 490.2 Hz);
 * every 30 ms `analogWrite(9, brightness)` and the brightness moves 5 (0 → 255 → 0: 3.06 s).
 * `analogWrite` is the core's: 0 and 255 switch the timer off the pin and write LOW / HIGH, any
 * other value connects compare unit A (non-inverting) with OCR1A = the value (duty value / 255).
 */
export function fadeProgram(step = FADE_STEP, delayMs = FADE_DELAY_MS): Uint8Array {
  if (!Number.isInteger(step) || step < 1 || 255 % step !== 0) {
    throw new RangeError("fade step must divide 255");
  }
  const asm = new AvrAssembler();
  asm.clr(1);
  asm.ldi(16, 0x08).out(SPH, 16); // stack at RAMEND = 0x08FF
  asm.ldi(16, 0xff).out(SPL, 16);
  asm.ldi(16, 0b011).sts(TCCR1B, 16); // clk / 64
  asm.ldi(16, PWM_OFF).sts(TCCR1A, 16); // phase-correct 8-bit, pin not connected yet
  asm.clr(20); // r20 = brightness
  asm.ldi(21, step); // r21 = fadeAmount
  asm.label("loop");
  asm.mov(16, 20).call("analog-write-9");
  asm.add(20, 21); // brightness += fadeAmount
  asm.cpi(20, 0).breq("turn");
  asm.cpi(20, 255).brne("wait");
  asm.label("turn");
  asm.clr(17).sub(17, 21).mov(21, 17); // fadeAmount = -fadeAmount
  asm.label("wait");
  asm.ldi(18, delayMs).call("delay");
  asm.rjmp("loop");
  analogWrite9Routine(asm);
  delayRoutine(asm);
  return asm.bytes();
}

/** `analog-write-9`: analogWrite(9, r16), as the Arduino core does it (pinMode OUTPUT first). */
function analogWrite9Routine(asm: AvrAssembler) {
  asm.label("analog-write-9").sbi(DDRB, 1);
  asm.cpi(16, 0).breq("pwm-low");
  asm.cpi(16, 255).breq("pwm-high");
  asm.sts(OCR1AH, 1).sts(OCR1AL, 16); // high byte first (the 16-bit TEMP register)
  asm.ldi(17, PWM_ON).sts(TCCR1A, 17);
  asm.ret();
  asm.label("pwm-low").ldi(17, PWM_OFF).sts(TCCR1A, 17).cbi(PORTB, 1).ret();
  asm.label("pwm-high").ldi(17, PWM_OFF).sts(TCCR1A, 17).sbi(PORTB, 1).ret();
}

// The ADC (data addresses, datasheet 24.9), as the Arduino core uses it.
const ADCL = 0x78;
const ADCH = 0x79;
const ADCSRA = 0x7a;
const ADMUX = 0x7c;
/** ADEN, clk / 128 (125 kHz); with ADSC it starts a conversion. */
const ADC_ON = 0b1000_0111;
const ADC_START = 0b1100_0111;
/** Pause after each reading of the built-in Potentiometer (ms). */
export const POTENTIOMETER_DELAY_MS = 50;

/**
 * Built-in Potentiometer (ADR 035 §3), our own: `analogRead(A0)` against the 5 V supply, the LED
 * on D9 at `analogWrite(9, value / 4)`, then `value:512,mV:2500` at 9600 baud and a 50 ms pause.
 * mV = value · 5000 / 1024 in whole numbers, as the sketch computes it (= value · 625 / 128).
 */
export function potentiometerProgram(delayMs = POTENTIOMETER_DELAY_MS): Uint8Array {
  return analogProgram("potentiometer", delayMs);
}

/**
 * Built-in Night light (ADR 035 §5): a light sensor on A0; the darker it gets, the brighter the LED
 * on D9 (`analogWrite(9, 255 - light / 4)`); prints `light:853,led:42` every 50 ms.
 */
export function nightLightProgram(delayMs = POTENTIOMETER_DELAY_MS): Uint8Array {
  return analogProgram("night-light", delayMs);
}

/** Reads A0, sets the LED on D9 from it and prints both numbers, over and over. */
function analogProgram(kind: "potentiometer" | "night-light", delayMs: number): Uint8Array {
  const asm = new AvrAssembler();
  const print = (text: string) => {
    for (const ch of text) asm.ldi(16, ch.charCodeAt(0)).call("send");
  };
  const printMillivolts = () => {
    print(",mV:");
    // r27:r21:r20 = value · 625 by adding; · 2 and without the low byte: · 625 / 128 = mV.
    asm.clr(20).clr(21).clr(27);
    asm.ldi(16, 625 & 0xff).mov(10, 16);
    asm.ldi(16, 625 >> 8).mov(11, 16);
    asm.movw(24, 28);
    asm.label("mv-next").cp(24, 1).cpc(25, 1).breq("mv-done");
    asm.add(20, 10).adc(21, 11).adc(27, 1).sbiw(24, 1).rjmp("mv-next");
    asm.label("mv-done").add(20, 20).adc(21, 21).adc(27, 27);
    asm.mov(22, 21).mov(23, 27).call("print-number");
  };
  asm.clr(1);
  asm.ldi(16, 0x08).out(SPH, 16); // stack at RAMEND = 0x08FF
  asm.ldi(16, 0xff).out(SPL, 16);
  asm.ldi(16, 0).sts(UBRR0H, 16).ldi(16, 207).sts(UBRR0L, 16); // Serial.begin(9600)
  asm.ldi(16, 0x02).sts(UCSR0A, 16); // U2X0
  asm.ldi(16, 0x06).sts(UCSR0C, 16); // 8N1
  asm.ldi(16, 0x08).sts(UCSR0B, 16); // TXEN0: the sketch only sends
  asm.ldi(16, 0b011).sts(TCCR1B, 16); // Timer1: clk / 64, as init() sets it
  asm.ldi(16, PWM_OFF).sts(TCCR1A, 16);
  asm.ldi(16, 0b0100_0000).sts(ADMUX, 16); // DEFAULT reference (AVCC), channel 0
  asm.ldi(16, ADC_ON).sts(ADCSRA, 16);
  asm.label("loop");
  // value (r29:r28) = analogRead(A0): start, wait until ADSC clears, low byte first.
  asm.ldi(16, ADC_START).sts(ADCSRA, 16);
  asm.label("adc-wait").lds(17, ADCSRA).sbrc(17, 6).rjmp("adc-wait");
  asm.lds(28, ADCL).lds(29, ADCH);
  // analogWrite(9, value / 4): value · 64, its high byte.
  asm.movw(20, 28);
  for (let i = 0; i < 6; i++) asm.add(20, 20).adc(21, 21);
  const night = kind === "night-light";
  if (night) asm.ldi(16, 255).sub(16, 21);
  else asm.mov(16, 21);
  asm.mov(9, 16).call("analog-write-9"); // r9 = what the LED got
  print(night ? "light:" : "value:");
  asm.movw(22, 28).call("print-number");
  if (night) {
    print(",led:");
    asm.mov(22, 9).clr(23).call("print-number");
  } else {
    printMillivolts();
  }
  print("\r\n");
  asm.ldi(18, delayMs).call("delay");
  asm.jmp("loop");

  // print-number: r23:r22 (0–9999) in decimal, no leading zeros (r19 = a digit was printed).
  asm.label("print-number").clr(19);
  for (const power of [1000, 100, 10]) {
    asm.ldi(16, 0x30);
    asm.ldi(26, power & 0xff).ldi(27, power >> 8);
    asm.label(`digit-${power}`).cp(22, 26).cpc(23, 27).brlo(`digit-${power}-done`);
    asm.sub(22, 26).sbc(23, 27).inc(16).rjmp(`digit-${power}`);
    asm.label(`digit-${power}-done`).cpi(16, 0x30).brne(`digit-${power}-print`);
    asm.cpi(19, 0).breq(`digit-${power}-skip`);
    asm.label(`digit-${power}-print`).ldi(19, 1).call("send");
    asm.label(`digit-${power}-skip`);
  }
  asm.ldi(16, 0x30).add(16, 22).call("send").ret();
  asm.label("send").lds(17, UCSR0A).sbrs(17, UDRE0).rjmp("send").sts(UDR0, 16).ret();
  analogWrite9Routine(asm);
  delayRoutine(asm);
  return asm.bytes();
}

/** Night light, as an Arduino sketch. */
export const NIGHT_LIGHT_SKETCH = `// Night light: the darker it gets, the brighter the LED on pin 9.
// The light sensor (LDR) and a 10 k resistor make a voltage on A0 that rises with the light.

const int SENSOR = A0;
const int LED = 9;        // a PWM pin (~)

void setup() {
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(SENSOR);   // 0 = dark, 1023 = very bright
  int led = 255 - light / 4;        // the other way round, 0-255 for analogWrite
  analogWrite(LED, led);
  Serial.print("light:");           // two curves in the Serial Plotter
  Serial.print(light);
  Serial.print(",led:");
  Serial.println(led);
  delay(50);
}
`;

/** Potentiometer, as an Arduino sketch. */
export const POTENTIOMETER_SKETCH = `// Potentiometer: analogRead turns the voltage on A0 into a number from 0 to 1023.
// Turn the knob: the LED on pin 9 follows, and the numbers go to the Serial Monitor / Plotter.

const int KNOB = A0;
const int LED = 9;        // a PWM pin (~)

void setup() {
  Serial.begin(9600);
}

void loop() {
  int value = analogRead(KNOB);             // 0 = 0 V, 1023 = 5 V (just under)
  analogWrite(LED, value / 4);              // 0-1023 becomes 0-255
  long millivolts = value * 5000L / 1024;   // one step is 4.88 mV
  Serial.print("value:");
  Serial.print(value);
  Serial.print(",mV:");
  Serial.println(millivolts);
  delay(50);
}
`;

// Timer2 (data addresses, datasheet 18.11) for tone().
const TCCR2A = 0xb0;
const TCCR2B = 0xb1;
const OCR2A = 0xb3;
const TIMSK2 = 0x70;
const TIMER2_COMPA_VECTOR = 7;

/**
 * Timer2 set-up for `tone(pin, frequency)` as the Arduino core computes it (Tone.cpp): the
 * smallest prescaler whose compare value fits in 8 bits, OCR = F_CPU / f / 2 / prescaler − 1 in
 * integer arithmetic; the pin toggles at each compare, so it sounds at F_CPU / (2 · prescaler ·
 * (OCR + 1)) — 440 Hz plays as 440.1 Hz, as on a real Uno.
 */
export function toneTimer2(frequency: number, clockHz = 16_000_000) {
  if (!Number.isInteger(frequency) || frequency < 31 || frequency > 65_535) {
    throw new RangeError("tone frequency must be 31–65 535 Hz");
  }
  const steps = [
    { prescaler: 1, bits: 0b001 },
    { prescaler: 8, bits: 0b010 },
    { prescaler: 32, bits: 0b011 },
    { prescaler: 64, bits: 0b100 },
    { prescaler: 128, bits: 0b101 },
    { prescaler: 256, bits: 0b110 },
    { prescaler: 1024, bits: 0b111 },
  ];
  for (const { prescaler, bits } of steps) {
    const ocr = Math.floor(Math.floor(Math.floor(clockHz / frequency) / 2) / prescaler) - 1;
    if (ocr <= 255 || prescaler === 1024) {
      return { ocr, bits, prescaler, sounds: clockHz / (2 * prescaler * (ocr + 1)) };
    }
  }
  throw new RangeError("unreachable");
}

/** The built-in Melody's notes: the C major scale C4 … C5 (Hz, as `tone` gets them). */
export const MELODY_NOTES = [262, 294, 330, 349, 392, 440, 494, 523] as const;
/** Each note plays this long (ms), then a gap of silence; after the scale, a pause. */
export const MELODY_NOTE_MS = 250;
export const MELODY_GAP_MS = 50;
export const MELODY_PAUSE_MS = 1000;
/** The pin the built-in Melody plays on (PB0). */
export const MELODY_PIN = "D8";

/**
 * Built-in Melody (ADR 034 §5): the C major scale on a passive buzzer at D8, with `tone` and
 * `noTone` as the Arduino core does them — Timer2 in CTC mode, its compare interrupt toggling the
 * pin (D8 has no timer output of its own), each note 250 ms, 50 ms apart, then 1 s of silence.
 */
export function melodyProgram(notes: readonly number[] = MELODY_NOTES): Uint8Array {
  const asm = new AvrAssembler();
  for (let vector = 0; vector < VECTORS; vector++) {
    asm.jmp(vector === 0 ? "reset" : vector === TIMER2_COMPA_VECTOR ? "timer2_compa" : "reset");
  }
  // The core's ISR: toggle the tone's pin (writing 1 to PINB0 toggles PB0; SREG is untouched).
  asm.label("timer2_compa").sbi(PINB, 0).reti();
  asm.label("reset");
  asm.clr(1);
  asm.out(SREG, 1);
  asm.ldi(16, 0x08).out(SPH, 16); // stack at RAMEND = 0x08FF
  asm.ldi(16, 0xff).out(SPL, 16);
  asm.sbi(DDRB, 0); // tone() makes the pin an output
  asm.sei();
  asm.label("loop");
  for (const note of notes) {
    const { ocr, bits } = toneTimer2(note);
    // tone(8, note): CTC, the prescaler and compare value, the compare interrupt on.
    asm.ldi(16, 0b10).sts(TCCR2A, 16);
    asm.ldi(16, bits).sts(TCCR2B, 16);
    asm.ldi(16, ocr).sts(OCR2A, 16);
    asm.ldi(16, 0b10).sts(TIMSK2, 16);
    asm.ldi(18, MELODY_NOTE_MS).call("delay");
    // noTone(8): the interrupt off, the pin LOW.
    asm.sts(TIMSK2, 1);
    asm.cbi(PORTB, 0);
    asm.ldi(18, MELODY_GAP_MS).call("delay");
  }
  for (let left = MELODY_PAUSE_MS; left > 0; left -= 250) {
    asm.ldi(18, Math.min(250, left)).call("delay");
  }
  asm.jmp("loop");
  delayRoutine(asm);
  return asm.bytes();
}

/**
 * Motor speed, as an Arduino sketch: the built-in Fade program's timing with a motor on pin 9
 * (through a MOSFET), so the example runs it as it is.
 */
export const MOTOR_SPEED_SKETCH = `// Motor speed: analogWrite on pin 9 ramps a DC motor up and down through a MOSFET.
// The motor averages the PWM pulses: its speed follows the duty (value / 255).

const int MOTOR = 9;   // a PWM pin, to the MOSFET's gate (through 220 ohms)
int speed = 0;         // 0 = stopped, 255 = full voltage
int step = 5;

void setup() {
  pinMode(MOTOR, OUTPUT);
}

void loop() {
  analogWrite(MOTOR, speed);
  speed = speed + step;
  if (speed <= 0 || speed >= 255) {
    step = -step;      // turn round at the ends
  }
  delay(30);
}
`;

/** Melody, as an Arduino sketch. */
export const MELODY_SKETCH = `// Melody: the C major scale on a passive buzzer at pin 8, with tone() and noTone().
// tone() needs a PASSIVE buzzer: it sounds at the frequency you give it.

const int BUZZER = 8;
const int NOTES[] = {262, 294, 330, 349, 392, 440, 494, 523};  // C4 D4 E4 F4 G4 A4 B4 C5 (Hz)

void setup() {
}

void loop() {
  for (int i = 0; i < 8; i++) {
    tone(BUZZER, NOTES[i]);  // a square wave at that frequency
    delay(250);
    noTone(BUZZER);          // silence between the notes
    delay(50);
  }
  delay(1000);
}
`;

/** Fade, as an Arduino sketch. */
export const FADE_SKETCH = `// Fade: the LED on pin 9 fades in and out with analogWrite (PWM).
// Pin 9 switches 490 times a second; the share of time it is HIGH sets the brightness.

const int LED = 9;        // a PWM pin (~ on the board: 3, 5, 6, 9, 10, 11)
int brightness = 0;       // 0 = off, 255 = fully on
int fadeAmount = 5;       // how much it changes each step

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  analogWrite(LED, brightness);
  brightness = brightness + fadeAmount;
  if (brightness <= 0 || brightness >= 255) {
    fadeAmount = -fadeAmount;  // turn round at the ends
  }
  delay(30);
}
`;

/** Serial plotter, as an Arduino sketch. */
export const SERIAL_PLOTTER_SKETCH = `// Serial plotter: a sine and a triangle wave, one point every line.
// Open the Serial Plotter (View > Serial Plotter, Alt+0) and press Run.

const int STEPS = 40;  // points in one period

void setup() {
  Serial.begin(9600);
}

void loop() {
  for (int i = 0; i < STEPS; i++) {
    float sine = sin(2 * PI * i / STEPS);
    float triangle = (i < STEPS / 2) ? -1 + 4.0 * i / STEPS : 3 - 4.0 * i / STEPS;
    Serial.print("sine:");       // a name, then the value: one curve each
    Serial.print(sine);          // two decimals
    Serial.print(",triangle:");
    Serial.println(triangle);    // the end of the line is the end of one point
    delay(20);
  }
}
`;

export type BuiltInProgram = {
  readonly id: string;
  readonly name: string;
  /** Plain words for the Inspector. */
  readonly description: string;
  /** Boards (board file ids) it is built for. */
  readonly boards: readonly string[];
  /** Intel HEX text for a board (default the Uno), as a compiler would write it. */
  readonly hex: (board?: string) => string;
  /**
   * The Arduino sketch that does the same (ADR 032): what an example opens in the Code panel.
   * Our own text; the built-in program itself is assembled from our own source (ADR 029).
   */
  readonly sketch: { readonly name: string; readonly content: string };
};

/** Blink, as an Arduino sketch. */
export const BLINK_SKETCH = `// Blink: the LED on pin 13 is on for one second, then off for one second.

const int LED = LED_BUILTIN;  // pin 13 on the Uno

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);  // on: 5 V through the resistor and the LED
  delay(1000);
  digitalWrite(LED, LOW);   // off
  delay(1000);
}
`;

/** What the built-in Serial echo sends first. */
export const SERIAL_GREETING =
  "Hello from the Uno! Type a message and press Send: I send it back.\r\n";

/** The greeting as a board says it: with its own name. */
const greetingFrom = (board = "arduino-uno") =>
  SERIAL_GREETING.replace(
    "Uno",
    board === "arduino-nano" ? "Nano" : board === "arduino-mega-2560" ? "Mega" : "Uno",
  );

/** Serial echo, as an Arduino sketch. */
export const SERIAL_ECHO_SKETCH = `// Serial echo: greets you, then sends back every character it receives.
// Open the Serial Monitor (9600 baud), type a message and press Send.

void setup() {
  Serial.begin(9600);
  Serial.println("Hello from the Uno! Type a message and press Send: I send it back.");
}

void loop() {
  if (Serial.available() > 0) {
    char c = Serial.read();  // one character
    Serial.write(c);         // straight back
  }
}
`;

/** Button, as an Arduino sketch. */
export const BUTTON_SKETCH = `// Button: the LED on pin 13 lights while the button on pin 2 is pressed.
// The button joins pin 2 to GND; the pull-up keeps it HIGH while it is released.

const int BUTTON = 2;
const int LED = 13;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
}

void loop() {
  if (digitalRead(BUTTON) == LOW) {  // pressed
    digitalWrite(LED, HIGH);
  } else {
    digitalWrite(LED, LOW);
  }
}
`;

/** The Uno's and Nano's chip is the same, pin for pin; the Mega has its own. */
const UNO_NANO = ["arduino-uno", "arduino-nano"] as const;
const ALL_BOARDS = [...UNO_NANO, "arduino-mega-2560"] as const;

export const BUILT_IN_PROGRAMS: readonly BuiltInProgram[] = [
  {
    id: "blink",
    name: "Blink",
    description:
      "Turns the LED on pin 13 on for one second, then off for one second, again and again.",
    boards: ALL_BOARDS,
    hex: (board) => toIntelHex(blinkProgram(1000, targetOf(board))),
    sketch: { name: "Blink.ino", content: BLINK_SKETCH },
  },
  {
    id: "button",
    name: "Button",
    description:
      "Reads a push button from pin 2 to GND (pin 2 with its pull-up on) and lights the LED on pin 13 while it is pressed.",
    boards: ALL_BOARDS,
    hex: (board) => toIntelHex(buttonProgram(targetOf(board))),
    sketch: { name: "Button.ino", content: BUTTON_SKETCH },
  },
  {
    id: "serial",
    name: "Serial echo",
    description:
      "Starts the serial port at 9600 baud, greets you in the Serial Monitor, then sends back every character you type.",
    boards: ALL_BOARDS,
    hex: (board) => toIntelHex(serialEchoProgram(greetingFrom(board), 0)),
    sketch: { name: "SerialEcho.ino", content: SERIAL_ECHO_SKETCH },
  },
  {
    id: "plotter",
    name: "Serial plotter",
    description:
      "Prints a sine and a triangle wave at 9600 baud, one point every line (sine:…,triangle:…), for the Serial Plotter.",
    boards: UNO_NANO,
    hex: () => toIntelHex(serialPlotterProgram()),
    sketch: { name: "SerialPlotter.ino", content: SERIAL_PLOTTER_SKETCH },
  },
  {
    id: "fade",
    name: "Fade",
    description:
      "Fades the LED on pin 9 in and out with analogWrite: PWM at 490 Hz, the brightness changing by 5 every 30 ms (3 s up and down).",
    boards: UNO_NANO,
    hex: () => toIntelHex(fadeProgram()),
    sketch: { name: "Fade.ino", content: FADE_SKETCH },
  },
  {
    id: "melody",
    name: "Melody",
    description:
      "Plays the C major scale (C4 to C5) on a passive buzzer at pin 8 with tone() and noTone(): each note 250 ms, then 1 s of silence.",
    boards: UNO_NANO,
    hex: () => toIntelHex(melodyProgram()),
    sketch: { name: "Melody.ino", content: MELODY_SKETCH },
  },
  {
    id: "potentiometer",
    name: "Potentiometer",
    description:
      "Reads the voltage on A0 with analogRead (0–1023), sets the LED on pin 9 to match with PWM, and prints value and millivolts at 9600 baud.",
    boards: UNO_NANO,
    hex: () => toIntelHex(potentiometerProgram()),
    sketch: { name: "Potentiometer.ino", content: POTENTIOMETER_SKETCH },
  },
  {
    id: "night-light",
    name: "Night light",
    description:
      "Reads a light sensor on A0 with analogRead and lights the LED on pin 9 the more the darker it gets (PWM); prints both numbers at 9600 baud.",
    boards: UNO_NANO,
    hex: () => toIntelHex(nightLightProgram()),
    sketch: { name: "NightLight.ino", content: NIGHT_LIGHT_SKETCH },
  },
  {
    id: "button-interrupt",
    name: "Button interrupt",
    description:
      "Counts presses of a button on pin 2 with attachInterrupt and a 20 ms debounce, toggles the LED on pin 13 at each, and prints the count and its time in µs at 9600 baud.",
    boards: UNO_NANO,
    hex: () => toIntelHex(buttonInterruptProgram()),
    sketch: { name: "ButtonInterrupt.ino", content: BUTTON_INTERRUPT_SKETCH },
  },
  {
    id: "oled",
    name: "OLED text",
    description:
      "Writes a greeting and the seconds since the start on an SSD1306 OLED at I2C address 0x3C (SDA on A4, SCL on A5, 400 kHz).",
    boards: UNO_NANO,
    hex: () => toIntelHex(oledProgram()),
    sketch: { name: "OledText.ino", content: OLED_SKETCH },
  },
  {
    id: "oled-spi",
    name: "OLED text (SPI)",
    description:
      "Writes a greeting and the seconds since the start on an SSD1306 OLED over SPI (CLK on 13, MOSI on 11, CS on 10, DC on 9, RES on 8, 8 MHz).",
    boards: UNO_NANO,
    hex: () => toIntelHex(oledProgram("spi")),
    sketch: { name: "OledLibrary.ino", content: OLED_LIBRARY_SKETCH },
  },
  {
    id: "servo-knob",
    name: "Servo knob",
    description:
      "Reads a potentiometer on A0 with analogRead and turns a servo on pin 9 to match, 0° to 180° (a 544 to 2400 µs pulse every 20 ms).",
    boards: UNO_NANO,
    hex: () => toIntelHex(servoKnobProgram()),
    sketch: { name: "ServoKnob.ino", content: SERVO_KNOB_SKETCH },
  },
  {
    id: "lcd",
    name: "LCD text",
    description:
      "Writes a greeting and the seconds since the start on a 16×2 text display at I2C address 0x27 (SDA on A4, SCL on A5, 100 kHz).",
    boards: UNO_NANO,
    hex: () => toIntelHex(lcdProgram()),
    sketch: { name: "LcdText.ino", content: LCD_SKETCH },
  },
];

export function builtInProgram(id: string): BuiltInProgram | undefined {
  return BUILT_IN_PROGRAMS.find((program) => program.id === id);
}
