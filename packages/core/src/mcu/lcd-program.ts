/**
 * The built-in text display program (ADR 038 §3) and the sketch that does the same with the
 * LiquidCrystal_I2C library: a greeting and the seconds since the start on a 16 × 2 display with an
 * I2C backpack. Our own code (ADR 029).
 */
import { AvrAssembler } from "./avr-asm";
import { i2cRoutines, millisClock, startUp, vectorTable, waitRoutine } from "./avr-runtime";

const TWBR = 0xb8;
const PORTC = 0x08;
const ADDRESS = 0x27;
/** The backpack's pins (see `devices/hd44780.ts`). */
const RS = 0x01;
const E = 0x04;
const BACKLIGHT = 0x08;

export const LCD_GREETING = "Hello, RoboSim!";
export const LCD_COUNTER = "Seconds: ";

/** Half a byte on D4–D7: with E HIGH, then LOW. */
const nibble = (bits: number, rs = 0) => {
  const pins = (bits & 0xf0) | BACKLIGHT | rs;
  return [pins | E, pins];
};
const command = (byte: number) => [...nibble(byte), ...nibble(byte << 4)];
const letter = (char: string) => {
  const code = char.charCodeAt(0);
  return [...nibble(code, RS), ...nibble(code << 4, RS)];
};
const text = (words: string) => [...words].flatMap(letter);
/** Go to a column of a row (0 or 1). */
const at = (column: number, row: number) => command(0x80 | (0x40 * row + column));

export function lcdProgram(): Uint8Array {
  const asm = new AvrAssembler();
  vectorTable(asm);
  millisClock(asm);
  const blocks: { label: string; bytes: readonly number[] }[] = [];
  const message = (bytes: readonly number[]) => {
    const label = `block-${blocks.length}`;
    blocks.push({ label, bytes });
    asm.ldi(18, bytes.length).ldiZ(label).call("message");
  };
  const wait = (ms: number) => asm.ldi(18, ms).call("wait");

  startUp(asm);
  asm.sbi(PORTC, 4).sbi(PORTC, 5); // Wire.begin(): the pull-ups of A4 and A5
  asm.ldi(16, 72).sts(TWBR, 16); // 100 kHz, as fast as the backpack may go
  asm.sei();
  wait(50); // the display starts up
  // To 4 bits from any state (datasheet figure 24).
  for (let i = 0; i < 3; i++) {
    message(nibble(0x30));
    wait(5);
  }
  message(nibble(0x20));
  message([...command(0x28), ...command(0x0c), ...command(0x06), ...command(0x01)]);
  wait(2); // clearing takes 1.5 ms
  message([...text(LCD_GREETING), ...at(0, 1), ...text(LCD_COUNTER)]);
  asm.clr(4).clr(5).clr(6).clr(7); // the seconds' digits, ones first
  asm.clr(28).clr(29); // when the next second is counted from (ms)

  asm.label("show");
  message(at(LCD_COUNTER.length, 1));
  asm.call("start").clr(19); // r19: a digit was written
  for (const r of [7, 6, 5, 4]) {
    asm.add(19, r); // no zeros in front
    if (r !== 4) asm.cpi(19, 0).breq(`skip-${r}`);
    asm.mov(16, r).call("digit");
    asm.label(`skip-${r}`);
  }
  asm.call("stop");
  asm.label("next").cli().movw(16, 26).sei(); // millis()
  asm.sub(16, 28).sbc(17, 29);
  asm
    .cpi(16, 1000 & 0xff)
    .ldi(18, 1000 >> 8)
    .cpc(17, 18)
    .brlo("next");
  asm.subi(28, -1000 & 0xff).sbci(29, (-1000 >> 8) & 0xff); // no drift
  asm.ldi(18, 10);
  for (const r of [4, 5, 6, 7]) asm.inc(r).cp(r, 18).brne("again").clr(r);
  asm.label("again").jmp("show");

  // The digit r16 (0–9): its four bytes.
  asm.label("digit").add(16, 16).add(16, 16);
  asm.ldiZ("digits").add(30, 16).adc(31, 1).ldi(18, 4).rjmp("bytes");
  // One message: r18 bytes from Z.
  asm.label("message").call("start").call("bytes").jmp("stop");
  asm.label("bytes").lpmZ(16).call("send").dec(18).brne("bytes").ret();
  i2cRoutines(asm, ADDRESS);
  waitRoutine(asm);
  asm.label("digits").data(text("0123456789"));
  for (const { label, bytes } of blocks) asm.label(label).data(bytes);
  return asm.bytes();
}

export const LCD_SKETCH = `// LCD text: a greeting and the seconds since the start on a 16 x 2 text display (I2C).
// SDA goes to A4, SCL to A5 (on a Mega: 20 and 21).

#include <Wire.h>
#include <LiquidCrystal_I2C.h>  // this display

LiquidCrystal_I2C lcd(0x27, 16, 2);  // its I2C address, 16 characters, 2 lines

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);          // first character of the first line
  lcd.print("${LCD_GREETING}");
}

void loop() {
  lcd.setCursor(0, 1);          // the second line
  lcd.print("${LCD_COUNTER}");
  lcd.print(millis() / 1000);
  delay(100);
}
`;
