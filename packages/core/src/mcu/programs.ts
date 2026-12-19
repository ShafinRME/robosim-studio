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
import { toIntelHex } from "./hex";

/** ATmega328P I/O addresses (for `in` / `out` / `sbi`; data address − 0x20). */
const PINB = 0x03;
const PIND = 0x09;
const PORTD = 0x0b;
const DDRB = 0x04;
const PORTB = 0x05;
const TCCR0A = 0x24;
const TCCR0B = 0x25;
const SPL = 0x3d;
const SPH = 0x3e;
const SREG = 0x3f;
/** Data-space addresses (`sts`). */
const TIMSK0 = 0x6e;
/** Interrupt vectors of the ATmega328P: 26, two words each (`jmp`). */
const VECTORS = 26;
const TIMER0_OVF_VECTOR = 16;

/**
 * Registers the millis clock keeps for itself (the interrupt never saves them):
 * r26:r27 (X) = millis (low 16 bits; differences stay right across the wrap), r20 = fraction,
 * r22 = SREG copy inside the interrupt.
 */
function millisClock(asm: AvrAssembler) {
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
function vectorTable(asm: AvrAssembler) {
  for (let vector = 0; vector < VECTORS; vector++) {
    asm.jmp(vector === 0 ? "reset" : vector === TIMER0_OVF_VECTOR ? "timer0_ovf" : "reset");
  }
}

/** Stack, zero register, Timer0 like the Arduino core's `init()`, interrupts on. */
function startUp(asm: AvrAssembler) {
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

/** Built-in Blink: D13 on for 1 s, off for 1 s, forever. */
export function blinkProgram(periodMs = 1000): Uint8Array {
  if (!Number.isInteger(periodMs) || periodMs < 1 || periodMs > 30_000) {
    throw new RangeError("blink period must be 1–30 000 ms");
  }
  const asm = new AvrAssembler();
  vectorTable(asm);
  millisClock(asm);
  startUp(asm);
  asm.sbi(DDRB, 5); // pinMode(13, OUTPUT)
  asm.sbi(PORTB, 5); // digitalWrite(13, HIGH)
  asm.sei();
  asm.cli().movw(24, 26).sei(); // start = millis()
  asm.label("wait");
  asm.cli().movw(16, 26).sei(); // now = millis() (read with interrupts off: two bytes)
  asm.sub(16, 24).sbc(17, 25); // elapsed = now − start
  asm.cpi(16, periodMs & 0xff);
  asm.ldi(18, periodMs >> 8);
  asm.cpc(17, 18);
  asm.brlo("wait"); // until elapsed ≥ period
  asm.sbi(PINB, 5); // writing 1 to PINB5 toggles the pin (ATmega328P datasheet §14.2.2)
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
export function buttonProgram(): Uint8Array {
  const asm = new AvrAssembler();
  vectorTable(asm);
  millisClock(asm);
  startUp(asm);
  asm.sbi(PORTD, 2); // pinMode(2, INPUT_PULLUP): DDRD2 stays 0, PORTD2 = 1
  asm.sbi(DDRB, 5); // pinMode(13, OUTPUT)
  asm.sei();
  asm.label("loop");
  asm.sbic(PIND, 2); // if (digitalRead(2) == LOW) …
  asm.rjmp("released");
  asm.sbi(PORTB, 5); //   digitalWrite(13, HIGH)
  asm.rjmp("loop");
  asm.label("released");
  asm.cbi(PORTB, 5); // else digitalWrite(13, LOW)
  asm.rjmp("loop");
  return asm.bytes();
}

export type BuiltInProgram = {
  readonly id: string;
  readonly name: string;
  /** Plain words for the Inspector. */
  readonly description: string;
  /** Board types it is built for. */
  readonly boards: readonly string[];
  /** Intel HEX text, as a compiler would write it. */
  readonly hex: () => string;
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

export const BUILT_IN_PROGRAMS: readonly BuiltInProgram[] = [
  {
    id: "blink",
    name: "Blink",
    description:
      "Turns the LED on pin 13 on for one second, then off for one second, again and again.",
    boards: ["arduino-uno"],
    hex: () => toIntelHex(blinkProgram(1000)),
    sketch: { name: "Blink.ino", content: BLINK_SKETCH },
  },
  {
    id: "button",
    name: "Button",
    description:
      "Reads a push button from pin 2 to GND (pin 2 with its pull-up on) and lights the LED on pin 13 while it is pressed.",
    boards: ["arduino-uno"],
    hex: () => toIntelHex(buttonProgram()),
    sketch: { name: "Button.ino", content: BUTTON_SKETCH },
  },
  {
    id: "serial",
    name: "Serial echo",
    description:
      "Starts the serial port at 9600 baud, greets you in the Serial Monitor, then sends back every character you type.",
    boards: ["arduino-uno"],
    hex: () => toIntelHex(serialEchoProgram(SERIAL_GREETING, 0)),
    sketch: { name: "SerialEcho.ino", content: SERIAL_ECHO_SKETCH },
  },
];

export function builtInProgram(id: string): BuiltInProgram | undefined {
  return BUILT_IN_PROGRAMS.find((program) => program.id === id);
}
