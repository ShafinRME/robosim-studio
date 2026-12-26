/**
 * The built-in OLED program (ADR 037 §4) and the Arduino sketch that does the same: a greeting and
 * the seconds since the start on an SSD1306, over the chip's I2C hardware at 400 kHz. No library:
 * the sketch shows what one does. Our own code and letters (ADR 029).
 */
import { AvrAssembler } from "./avr-asm";
import { millisClock, startUp, vectorTable } from "./avr-runtime";

/** TWI registers (data addresses). */
const TWBR = 0xb8;
const TWDR = 0xbb;
const TWCR = 0xbc;
/** TWCR values: clear TWINT and go on; with START; with STOP. */
const GO = 0x84;
const GO_START = 0xa4;
const GO_STOP = 0x94;
const PORTC = 0x08;

export const OLED_GREETING = "Hello from RoboSim";
export const OLED_COUNTER = "Seconds: ";
const LEFT = 10;
const GREETING_PAGE = 1;
const COUNTER_PAGE = 4;
/** A letter is 5 columns wide, with one empty column after it. */
const LETTER = 6;

/** The letters used, 5 columns each, the top pixel in bit 0. */
export const OLED_LETTERS: Readonly<Record<string, readonly number[]>> = {
  "0": [0x3e, 0x51, 0x49, 0x45, 0x3e],
  "1": [0x00, 0x42, 0x7f, 0x40, 0x00],
  "2": [0x42, 0x61, 0x51, 0x49, 0x46],
  "3": [0x22, 0x41, 0x49, 0x49, 0x36],
  "4": [0x18, 0x14, 0x12, 0x7f, 0x10],
  "5": [0x27, 0x45, 0x45, 0x45, 0x39],
  "6": [0x3e, 0x49, 0x49, 0x49, 0x32],
  "7": [0x01, 0x71, 0x09, 0x05, 0x03],
  "8": [0x36, 0x49, 0x49, 0x49, 0x36],
  "9": [0x26, 0x49, 0x49, 0x49, 0x3e],
  " ": [0x00, 0x00, 0x00, 0x00, 0x00],
  ":": [0x00, 0x36, 0x36, 0x00, 0x00],
  H: [0x7f, 0x08, 0x08, 0x08, 0x7f],
  R: [0x7f, 0x09, 0x19, 0x29, 0x46],
  S: [0x26, 0x49, 0x49, 0x49, 0x32],
  b: [0x7f, 0x44, 0x44, 0x44, 0x38],
  c: [0x38, 0x44, 0x44, 0x44, 0x28],
  d: [0x38, 0x44, 0x44, 0x44, 0x7f],
  e: [0x38, 0x54, 0x54, 0x54, 0x18],
  f: [0x08, 0x7e, 0x09, 0x01, 0x02],
  i: [0x00, 0x44, 0x7d, 0x40, 0x00],
  l: [0x00, 0x41, 0x7f, 0x40, 0x00],
  m: [0x7c, 0x04, 0x78, 0x04, 0x78],
  n: [0x7c, 0x08, 0x04, 0x04, 0x78],
  o: [0x38, 0x44, 0x44, 0x44, 0x38],
  r: [0x7c, 0x08, 0x04, 0x04, 0x08],
  s: [0x48, 0x54, 0x54, 0x54, 0x24],
};

/** Set-up commands (SSD1306 datasheet, application note §3), the display still off. */
export const OLED_SETUP = [
  0xae, // display off
  0xa8,
  0x3f, // 64 rows
  0xda,
  0x12, // COM pins as the 128 x 64 glass is wired
  0xa1,
  0xc8, // column and row order: the pins at the top edge
  0x81,
  0xcf, // contrast
  0x8d,
  0x14, // charge pump on: the pixels' 7.5 V
  0x20,
  0x00, // memory: column by column, then the next page
] as const;

const columnsOf = (text: string) =>
  [...text].flatMap((letter) => [...(OLED_LETTERS[letter] ?? []), 0x00]);
/** Commands: write from column `x` of `page` on. */
const at = (x: number, page: number) => [0x21, x, 127, 0x22, page, 7];

export function oledProgram(): Uint8Array {
  const asm = new AvrAssembler();
  vectorTable(asm);
  millisClock(asm);
  const blocks: { label: string; bytes: readonly number[] }[] = [];
  /** One message: the control byte (0x00 commands, 0x40 pixels), then `bytes` from flash. */
  const message = (control: number, bytes: readonly number[]) => {
    const label = `block-${blocks.length}`;
    blocks.push({ label, bytes });
    asm.ldi(16, control).ldi(18, bytes.length).ldiZ(label).call("message");
  };

  startUp(asm);
  asm.sbi(PORTC, 4).sbi(PORTC, 5); // Wire.begin(): the pull-ups of A4 and A5
  asm.ldi(16, 12).sts(TWBR, 16); // Wire.setClock(400000)
  asm.sei();
  message(0x00, OLED_SETUP);
  // Clear the display's memory: 1024 bytes in one message.
  message(0x00, at(0, 0));
  asm.call("start").ldi(16, 0x40).call("send").ldi(24, 0x00).ldi(25, 0x04);
  asm.label("clear").clr(16).call("send").sbiw(24, 1).brne("clear").call("stop");
  message(0x00, at(LEFT, GREETING_PAGE));
  message(0x40, columnsOf(OLED_GREETING));
  message(0x00, at(LEFT, COUNTER_PAGE));
  message(0x40, columnsOf(OLED_COUNTER));
  message(0x00, [0xaf]); // display on
  asm.clr(4).clr(5).clr(6).clr(7); // the seconds' digits, ones first
  asm.clr(28).clr(29); // when the next second is counted from (ms)

  asm.label("show");
  message(0x00, at(LEFT + OLED_COUNTER.length * LETTER, COUNTER_PAGE));
  asm.call("start").ldi(16, 0x40).call("send").clr(19); // r19: a digit was written
  for (const r of [7, 6, 5, 4]) {
    asm.add(19, r); // no zeros in front
    if (r !== 4) asm.cpi(19, 0).breq(`skip-${r}`);
    asm.mov(16, r).call("digit");
    asm.label(`skip-${r}`);
  }
  asm.call("stop");
  asm.label("wait").cli().movw(16, 26).sei(); // millis()
  asm.sub(16, 28).sbc(17, 29);
  asm
    .cpi(16, 1000 & 0xff)
    .ldi(18, 1000 >> 8)
    .cpc(17, 18)
    .brlo("wait");
  asm.subi(28, -1000 & 0xff).sbci(29, (-1000 >> 8) & 0xff); // no drift
  asm.ldi(18, 10);
  for (const r of [4, 5, 6, 7]) asm.inc(r).cp(r, 18).brne("again").clr(r);
  asm.label("again").jmp("show");

  // The digit r16 (0–9): its six columns.
  asm.label("digit").add(16, 16).mov(17, 16).add(17, 17).add(16, 17); // · 6
  asm.ldiZ("digits").add(30, 16).adc(31, 1).ldi(18, LETTER).rjmp("bytes");
  // START, the display's address, r16, then r18 bytes from Z, STOP.
  asm.label("message").push(16).call("start").pop(16).call("send").call("bytes").jmp("stop");
  asm.label("bytes").lpmZ(16).call("send").dec(18).brne("bytes").ret();
  asm
    .label("start")
    .ldi(17, GO_START)
    .sts(TWCR, 17)
    .call("done")
    .ldi(16, 0x3c << 1);
  asm.label("send").sts(TWDR, 16).ldi(17, GO).sts(TWCR, 17);
  asm.label("done").lds(17, TWCR).sbrs(17, 7).rjmp("done").ret(); // until TWINT
  asm.label("stop").ldi(17, GO_STOP).sts(TWCR, 17);
  asm.label("stopping").lds(17, TWCR).sbrc(17, 4).rjmp("stopping").ret();
  asm.label("digits").data(columnsOf("0123456789"));
  for (const { label, bytes } of blocks) asm.label(label).data(bytes);
  return asm.bytes();
}

const hex = (byte: number) => `0x${byte.toString(16).toUpperCase().padStart(2, "0")}`;
const LETTER_ORDER = Object.keys(OLED_LETTERS);

/** OLED text, as an Arduino sketch (only `Wire`, which comes with the Arduino core). */
export const OLED_SKETCH = `// OLED text: a greeting and the seconds since the start on an SSD1306 display (I2C).
// SDA goes to A4, SCL to A5. This is what a display library does for you.

#include <Wire.h>

const byte OLED = 0x3C;  // the display's I2C address

// The letters used, 5 columns each (bit 0 = top pixel).
const char LETTERS[] = "${LETTER_ORDER.join("")}";
const byte FONT[][5] = {
${LETTER_ORDER.map((l) => `  {${OLED_LETTERS[l]!.map(hex).join(", ")}},  // ${l === " " ? "space" : l}`).join("\n")}
};

const byte SETUP[] = {
  0xAE,        // display off
  0xA8, 0x3F,  // 64 rows
  0xDA, 0x12,  // how the glass is wired
  0xA1, 0xC8,  // column and row order
  0x81, 0xCF,  // contrast
  0x8D, 0x14,  // charge pump on: the pixels' voltage
  0x20, 0x00   // fill column by column, then the next page
};

void command(byte value) {
  Wire.beginTransmission(OLED);
  Wire.write(0x00);  // a command follows
  Wire.write(value);
  Wire.endTransmission();
}

// Write from column x of a page (a row of 8 pixels, 0 to 7) on.
void moveTo(byte x, byte page) {
  command(0x21); command(x); command(127);
  command(0x22); command(page); command(7);
}

void print(const char *text) {
  for (; *text; text++) {
    const char *found = strchr(LETTERS, *text);
    if (!found) continue;  // a letter this sketch does not have
    Wire.beginTransmission(OLED);
    Wire.write(0x40);      // pixels follow
    Wire.write(FONT[found - LETTERS], 5);
    Wire.write(0);         // the gap after the letter
    Wire.endTransmission();
  }
}

void setup() {
  Wire.begin();
  Wire.setClock(400000);
  for (byte value : SETUP) command(value);

  moveTo(0, 0);  // clear all 1024 bytes (8 pixels each)
  for (int i = 0; i < 64; i++) {
    Wire.beginTransmission(OLED);
    Wire.write(0x40);
    for (int k = 0; k < 16; k++) Wire.write(0);
    Wire.endTransmission();
  }

  moveTo(${LEFT}, ${GREETING_PAGE});
  print("${OLED_GREETING}");
  moveTo(${LEFT}, ${COUNTER_PAGE});
  print("${OLED_COUNTER}");
  command(0xAF);  // display on
}

void loop() {
  char number[12];
  ultoa(millis() / 1000, number, 10);
  moveTo(${LEFT + OLED_COUNTER.length * LETTER}, ${COUNTER_PAGE});
  print(number);
  delay(50);
}
`;
