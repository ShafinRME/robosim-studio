import { describe, expect, it } from "vitest";
import { screenPixel, screenPixels } from "./device";
import { OLED_FULL_CURRENT, OLED_IDLE_CURRENT, createSsd1306, type Ssd1306 } from "./ssd1306";

/** The SSD1306's commands and memory, against its datasheet (ADR 037 §3). */

const commands = (oled: Ssd1306, ...bytes: number[]) => bytes.forEach((b) => oled.send(b, false));
const pixels = (oled: Ssd1306, ...bytes: number[]) => bytes.forEach((b) => oled.send(b, true));

/** Set up as every 128 × 64 module is, memory cleared, display on. */
function ready(): Ssd1306 {
  const oled = createSsd1306();
  commands(oled, 0xa1, 0xc8, 0x8d, 0x14, 0x20, 0x00, 0x21, 0, 127, 0x22, 0, 7);
  pixels(oled, ...new Array<number>(1024).fill(0));
  commands(oled, 0xaf);
  return oled;
}
/** Lit pixels as "x,y". */
function lit(oled: Ssd1306): string[] {
  const screen = oled.screen();
  const out: string[] = [];
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++) if (screenPixel(screen, x, y)) out.push(`${x},${y}`);
  return out;
}

describe("SSD1306", () => {
  it("is off with noise in its memory after power-up; needs the charge pump and display on", () => {
    const oled = createSsd1306();
    expect(oled.screen().level).toBe(0);
    commands(oled, 0xaf);
    expect(oled.screen().level).toBe(0); // no charge pump
    commands(oled, 0x8d, 0x14);
    expect(oled.screen().level).toBeGreaterThan(0);
    expect(screenPixels(oled.screen())).toBeGreaterThan(3000);
    commands(oled, 0xae);
    expect(oled.screen().level).toBe(0);
  });

  it("bit 0 of a byte is the top pixel; horizontal mode goes on to the next page", () => {
    const oled = ready();
    commands(oled, 0x21, 126, 127, 0x22, 2, 3);
    pixels(oled, 0x01, 0x80, 0x03);
    expect(lit(oled)).toEqual(["126,16", "127,23", "126,24", "126,25"]);
    pixels(oled, 0, 0x01); // round the window, back to its start
    expect(lit(oled)).toContain("126,16");
  });

  it("vertical and page addressing", () => {
    const oled = ready();
    commands(oled, 0x20, 0x01, 0x21, 5, 6, 0x22, 0, 1);
    pixels(oled, 1, 1, 1);
    expect(lit(oled)).toEqual(["5,0", "6,0", "5,8"]);
    const paged = ready();
    commands(paged, 0x20, 0x02, 0xb3, 0x0f, 0x17); // page 3, column 0x7F
    pixels(paged, 1, 1);
    expect(lit(paged)).toEqual(["0,24", "127,24"]); // the page does not change
  });

  it("without segment remap and COM reversal the picture is upside down", () => {
    const oled = createSsd1306();
    commands(oled, 0x8d, 0x14, 0x20, 0x00);
    pixels(oled, ...new Array<number>(1024).fill(0));
    pixels(oled, 0x01);
    commands(oled, 0xaf);
    expect(lit(oled)).toEqual(["127,63"]);
  });

  it("inverse, all pixels on, start line, offset", () => {
    const oled = ready();
    pixels(oled, 0x01);
    commands(oled, 0xa7);
    expect(screenPixels(oled.screen())).toBe(8191);
    commands(oled, 0xa6, 0xa5);
    expect(screenPixels(oled.screen())).toBe(8192);
    commands(oled, 0xa4, 0x40 | 8);
    expect(lit(oled)).toEqual(["0,56"]);
    commands(oled, 0x40, 0xd3, 4);
    expect(lit(oled)).toEqual(["0,60"]);
  });

  it("set up for 32 rows it shows every other line, as on the real glass", () => {
    const oled = ready();
    pixels(oled, 0xff);
    commands(oled, 0xa8, 31, 0xda, 0x02);
    expect(lit(oled)).toEqual([1, 3, 5, 7, 9, 11, 13, 15].map((y) => `0,${y}`));
  });

  it("scrolls one column every 5 frames, until stopped", () => {
    const oled = ready();
    pixels(oled, 0x01);
    commands(oled, 0x26, 0, 0, 0, 0, 0, 0xff, 0x2f);
    const step = (5 * 54 * 64) / 370e3; // 5 frames of 64 rows of 54 clocks
    oled.advance(10.5 * step);
    expect(lit(oled)).toEqual(["10,0"]);
    commands(oled, 0x2e);
    oled.advance(1);
    expect(lit(oled)).toEqual(["10,0"]);
    commands(oled, 0x27, 0, 0, 0, 0, 0, 0xff, 0x2f);
    oled.advance(1 + 12.5 * step);
    expect(lit(oled)).toEqual(["126,0"]);
  });

  it("I2C control bytes: one command, a run of them, pixels", () => {
    const oled = ready();
    const send = (...bytes: number[]) => {
      oled.i2c!.begin(false);
      for (const b of bytes) expect(oled.i2c!.write(b)).toBe(true);
      oled.i2c!.end();
    };
    send(0x80, 0x21, 0x80, 3, 0x80, 127, 0xc0, 0x01, 0x40, 0x02, 0x04);
    expect(lit(oled)).toEqual(["3,0", "4,1", "5,2"]);
    send(0x00, 0x81); // a command may get its argument in the next message
    send(0x00, 0xff);
    expect(oled.screen().level).toBe(1);
    oled.i2c!.begin(true);
    expect(oled.i2c!.read() & 0x40).toBe(0); // status: the display is on
  });

  it("draws 1 mA dark, 20 mA with every pixel lit at full contrast", () => {
    const oled = ready();
    expect(oled.current()).toBe(OLED_IDLE_CURRENT);
    commands(oled, 0xa5, 0x81, 0xff);
    expect(oled.current()).toBeCloseTo(OLED_FULL_CURRENT, 9);
  });
});
