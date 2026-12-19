/**
 * The Arduino language words the Code panel highlights and completes (ADR 032 §1): the core API of
 * the Arduino reference (functions, constants, types, the Serial object). Plain data, written in
 * our own words; the editor turns it into highlighting and completion.
 */

export type ArduinoWordKind = "function" | "constant" | "type" | "object";

export type ArduinoWord = {
  readonly name: string;
  readonly kind: ArduinoWordKind;
  /** How it is called ("digitalWrite(pin, value)"); for constants and types the name. */
  readonly signature: string;
  /** One plain sentence. */
  readonly doc: string;
};

const fn = (signature: string, doc: string): ArduinoWord => ({
  name: signature.slice(0, signature.indexOf("(")),
  kind: "function",
  signature,
  doc,
});
const constant = (name: string, doc: string): ArduinoWord => ({
  name,
  kind: "constant",
  signature: name,
  doc,
});
const type = (name: string, doc: string): ArduinoWord => ({
  name,
  kind: "type",
  signature: name,
  doc,
});

export const ARDUINO_WORDS: readonly ArduinoWord[] = [
  // Sketch
  fn("setup()", "Runs once when the board starts or is reset."),
  fn("loop()", "Runs again and again after setup()."),
  // Digital and analog I/O
  fn("pinMode(pin, mode)", "Makes a pin an INPUT, OUTPUT or INPUT_PULLUP."),
  fn("digitalWrite(pin, value)", "Sets an output pin HIGH (5 V) or LOW (0 V)."),
  fn("digitalRead(pin)", "Reads a pin: HIGH or LOW."),
  fn("analogRead(pin)", "Reads an analog pin (A0–A5): 0–1023 for 0–5 V."),
  fn("analogWrite(pin, value)", "PWM on a ~ pin: 0 (always off) to 255 (always on)."),
  fn("analogReference(type)", "Chooses the analog reference: DEFAULT, INTERNAL or EXTERNAL."),
  // Time
  fn("delay(ms)", "Waits this many milliseconds."),
  fn("delayMicroseconds(us)", "Waits this many microseconds."),
  fn("millis()", "Milliseconds since the board started (unsigned long)."),
  fn("micros()", "Microseconds since the board started (unsigned long)."),
  // Advanced I/O
  fn("tone(pin, frequency, duration)", "A square wave of this frequency (Hz) on a pin."),
  fn("noTone(pin)", "Stops the tone on a pin."),
  fn("pulseIn(pin, value, timeout)", "Measures how long a pulse lasts, in microseconds."),
  fn("pulseInLong(pin, value, timeout)", "Like pulseIn, for long pulses (uses micros())."),
  fn("shiftOut(dataPin, clockPin, bitOrder, value)", "Sends a byte one bit at a time."),
  fn("shiftIn(dataPin, clockPin, bitOrder)", "Reads a byte one bit at a time."),
  // Math
  fn(
    "map(value, fromLow, fromHigh, toLow, toHigh)",
    "Re-scales a number from one range to another.",
  ),
  fn("constrain(x, a, b)", "Keeps x between a and b."),
  fn("min(x, y)", "The smaller of two numbers."),
  fn("max(x, y)", "The larger of two numbers."),
  fn("abs(x)", "The absolute value of a number."),
  fn("sq(x)", "The square of x (x × x)."),
  fn("random(min, max)", "A pseudo-random number from min to max − 1."),
  fn("randomSeed(seed)", "Starts the random numbers from a seed."),
  // Bits and bytes
  fn("bitRead(x, n)", "Bit n of x (0 or 1)."),
  fn("bitWrite(x, n, b)", "Sets bit n of x to b."),
  fn("bitSet(x, n)", "Sets bit n of x to 1."),
  fn("bitClear(x, n)", "Sets bit n of x to 0."),
  fn("bit(n)", "The value of bit n (1, 2, 4, 8…)."),
  fn("lowByte(x)", "The low byte of a word."),
  fn("highByte(x)", "The high byte of a word."),
  // Interrupts
  fn("attachInterrupt(interrupt, function, mode)", "Calls a function when a pin changes."),
  fn("detachInterrupt(interrupt)", "Stops calling the interrupt function."),
  fn("digitalPinToInterrupt(pin)", "The interrupt number of a pin (2 → 0, 3 → 1 on the Uno)."),
  fn("interrupts()", "Turns interrupts back on."),
  fn("noInterrupts()", "Turns interrupts off."),
  // Constants
  constant("HIGH", "A pin at 5 V (logic 1)."),
  constant("LOW", "A pin at 0 V (logic 0)."),
  constant("INPUT", "Pin mode: reads a voltage, drives nothing."),
  constant("OUTPUT", "Pin mode: drives the pin HIGH or LOW."),
  constant("INPUT_PULLUP", "Pin mode: input with the internal pull-up to 5 V."),
  constant("LED_BUILTIN", "The pin of the board's own LED (13 on the Uno)."),
  ...[0, 1, 2, 3, 4, 5].map((n) => constant(`A${n}`, `Analog pin ${n} (digital ${14 + n}).`)),
  constant("CHANGE", "Interrupt on any change of the pin."),
  constant("RISING", "Interrupt when the pin goes from LOW to HIGH."),
  constant("FALLING", "Interrupt when the pin goes from HIGH to LOW."),
  constant("LSBFIRST", "Bit order: least significant bit first."),
  constant("MSBFIRST", "Bit order: most significant bit first."),
  constant("DEFAULT", "Analog reference: the 5 V supply."),
  constant("INTERNAL", "Analog reference: the chip's 1.1 V reference."),
  constant("EXTERNAL", "Analog reference: the voltage on AREF."),
  // Types
  type("String", "A text object that can grow (uses RAM; char arrays use less)."),
  type("byte", "A number 0–255 (8 bits)."),
  type("word", "A number 0–65535 (16 bits)."),
  type("boolean", "True or false (same as bool)."),
  // Objects
  { name: "Serial", kind: "object", signature: "Serial", doc: "The USB serial port." },
];

/** The members completed after `Serial.`. */
export const SERIAL_MEMBERS: readonly ArduinoWord[] = [
  fn("begin(speed)", "Opens the serial port at this speed (baud), e.g. 9600."),
  fn("end()", "Closes the serial port."),
  fn("print(value)", "Sends a value as text."),
  fn("println(value)", "Sends a value as text, then a new line."),
  fn("write(value)", "Sends bytes as they are."),
  fn("available()", "Bytes received and waiting to be read."),
  fn("read()", "Reads one received byte (−1 if none)."),
  fn("peek()", "The next received byte, without taking it."),
  fn("flush()", "Waits until everything is sent."),
  fn("parseInt()", "Reads the next whole number from the received text."),
  fn("parseFloat()", "Reads the next decimal number from the received text."),
  fn("readString()", "Reads received text into a String."),
  fn("readStringUntil(terminator)", "Reads received text up to a character."),
  fn("setTimeout(ms)", "How long the read functions wait."),
];

/** Arduino words by name, for highlighting. */
export const ARDUINO_WORD_NAMES: ReadonlyMap<string, ArduinoWord> = new Map(
  ARDUINO_WORDS.map((word) => [word.name, word]),
);
