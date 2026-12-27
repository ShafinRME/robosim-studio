import { describe, expect, it } from "vitest";
import type { DcPart } from "../circuit/dc";
import { circuit } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { accuracyFor, createCosim, startBoards } from "./cosim";
import { screenPixel } from "./devices/device";
import { createLcd, LCD_BACKLIGHT_CURRENT, LCD_LOGIC_CURRENT, type Lcd } from "./devices/hd44780";
import { LCD_COUNTER, LCD_GREETING } from "./lcd-program";

/** The 16 × 2 text display with its I2C backpack (ADR 038 §3), against the HD44780's datasheet. */

const RS = 1;
const RW = 2;
const E = 4;
const LIGHT = 8;

/** Four bits through the backpack, as every library sends them. */
const nibble = (lcd: Lcd, bits: number, rs = 0) => {
  lcd.i2c!.write((bits & 0xf0) | LIGHT | rs | E);
  lcd.i2c!.write((bits & 0xf0) | LIGHT | rs);
};
const send = (lcd: Lcd, byte: number, rs = 0) => {
  nibble(lcd, byte, rs);
  nibble(lcd, byte << 4, rs);
};
const print = (lcd: Lcd, text: string) => {
  for (const c of text) send(lcd, c.charCodeAt(0), RS);
};
function ready(functionSet = 0x28): Lcd {
  const lcd = createLcd(0x27);
  lcd.i2c!.write(LIGHT);
  for (const bits of [0x30, 0x30, 0x30, 0x20]) nibble(lcd, bits);
  for (const byte of [functionSet, 0x0c, 0x06, 0x01]) send(lcd, byte);
  return lcd;
}
const text = (lcd: Lcd) => lcd.screen().text!.map((l) => l.trimEnd());
/** The dots of one character cell, a row per line. */
const cell = (lcd: Lcd, column: number, row = 0) => {
  const screen = lcd.screen();
  return Array.from({ length: 8 }, (_, y) =>
    [0, 1, 2, 3, 4]
      .map((x) => (screenPixel(screen, column * 6 + x, row * 9 + y) ? "#" : "."))
      .join(""),
  );
};

describe("the HD44780 behind its I2C backpack", () => {
  it("writes text on both lines, with the letters' dots", () => {
    const lcd = ready();
    print(lcd, "Hi");
    send(lcd, 0x80 | 0x45);
    print(lcd, "there");
    expect(text(lcd)).toEqual(["Hi", "     there"]);
    expect(cell(lcd, 0)).toEqual([
      "#...#",
      "#...#",
      "#...#",
      "#####",
      "#...#",
      "#...#",
      "#...#",
      ".....",
    ]);
    expect(lcd.screen()).toMatchObject({ width: 96, height: 18, level: 1 });
  });

  it("shows nothing until it is set up, and forgets everything with its supply", () => {
    const lcd = createLcd(0x27);
    print(lcd, "Hi");
    expect(text(lcd)).toEqual(["", ""]);
    const used = ready();
    print(used, "Hi");
    used.powerOn();
    expect(text(used)).toEqual(["", ""]);
  });

  it("clears, goes home, and writes from right to left", () => {
    const lcd = ready();
    print(lcd, "abc");
    send(lcd, 0x02);
    print(lcd, "X");
    expect(text(lcd)[0]).toBe("Xbc");
    send(lcd, 0x01);
    expect(text(lcd)[0]).toBe("");
    send(lcd, 0x04);
    send(lcd, 0x80 | 4);
    print(lcd, "abc");
    expect(text(lcd)[0]).toBe("  cba");
  });

  it("scrolls the picture, and keeps 40 characters a line", () => {
    const lcd = ready();
    print(lcd, "0123456789abcdefghij");
    expect(text(lcd)[0]).toBe("0123456789abcdef");
    send(lcd, 0x18);
    expect(text(lcd)[0]).toBe("123456789abcdefg");
    send(lcd, 0x1c);
    send(lcd, 0x1c);
    expect(text(lcd)[0]).toBe(" 0123456789abcde");
    // After column 40 the first line goes on in the second.
    send(lcd, 0x02);
    send(lcd, 0x80 | 39);
    print(lcd, "YZ");
    expect(text(lcd)[1]).toBe("Z");
  });

  it("autoscroll moves the text left as it is written", () => {
    const lcd = ready();
    send(lcd, 0x07);
    send(lcd, 0x80 | 16);
    print(lcd, "abc");
    expect(text(lcd)[0]).toBe("             abc");
  });

  it("shows a character of one's own", () => {
    const lcd = ready();
    send(lcd, 0x40 | 8);
    for (const row of [0, 10, 31, 31, 14, 4, 0, 0]) send(lcd, row, RS);
    send(lcd, 0x80);
    send(lcd, 1, RS);
    expect(cell(lcd, 0)).toEqual([
      ".....",
      ".#.#.",
      "#####",
      "#####",
      ".###.",
      "..#..",
      ".....",
      ".....",
    ]);
  });

  it("has a cursor line and a blinking block where the next character goes", () => {
    const lcd = ready();
    send(lcd, 0x0e);
    print(lcd, "A");
    expect(cell(lcd, 1)[7]).toBe("#####");
    send(lcd, 0x0d);
    lcd.advance!(0.1);
    expect(cell(lcd, 1)[0]).toBe(".....");
    lcd.advance!(0.5);
    expect(cell(lcd, 1)[0]).toBe("#####");
  });

  it("one-line mode leaves the second line empty", () => {
    const lcd = ready(0x20);
    print(lcd, "one");
    send(lcd, 0x80 | 0x40);
    print(lcd, "two");
    expect(text(lcd)).toEqual(["one", ""]);
  });

  it("gives its text back when read, and is never busy", () => {
    const lcd = ready();
    print(lcd, "K");
    send(lcd, 0x80);
    const half = (rs: number) => {
      lcd.i2c!.write(0xf0 | LIGHT | RW | rs | E);
      const bits = lcd.i2c!.read() & 0xf0;
      lcd.i2c!.write(0xf0 | LIGHT | RW | rs);
      return bits;
    };
    const read = (rs: number) => half(rs) | (half(rs) >> 4);
    expect(read(0)).toBe(0x00);
    expect(read(RS)).toBe("K".charCodeAt(0));
    expect(read(0)).toBe(0x01);
  });

  it("knows the signs that differ from ASCII", () => {
    const lcd = ready();
    for (const code of [0x32, 0x35, 0xdf, 0x43, 0x7e, 0x5c]) send(lcd, code, RS);
    expect(text(lcd)[0]).toBe("25°C→¥");
  });

  it("draws less with the backlight off", () => {
    const lcd = ready();
    expect(lcd.current()).toBeCloseTo(LCD_LOGIC_CURRENT + LCD_BACKLIGHT_CURRENT, 9);
    lcd.i2c!.write(0);
    expect(lcd.current()).toBeCloseTo(LCD_LOGIC_CURRENT, 9);
    expect(lcd.screen().level).toBe(0);
  });
});

type Join = Parameters<typeof circuit>[1][number];
const WIRED: Join[] = [
  ["A1.V5", "DS1.vcc"],
  ["A1.GND", "DS1.gnd"],
  ["A1.A4", "DS1.sda"],
  ["A1.A5", "DS1.scl"],
];
function start(joins: Join[] = WIRED, props = {}) {
  const input = circuit(
    [
      ["A1", "board.arduino-uno", { program: "lcd" }],
      ["DS1", "display.lcd-1602-i2c", props],
    ],
    joins,
  );
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input, new Map());
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  const to = (time: number) => {
    const moved = cosim.advanceTo(time);
    if (!moved.ok) throw new Error(moved.message);
    const parts: readonly DcPart[] = cosim.withChipReadouts(started.run.sample().parts);
    const part = parts.find((p) => p.designator === "DS1")!;
    return {
      text: (part.screen!.text ?? ["", ""]).map((l) => l.trimEnd()),
      current: part.readouts.find((r) => r.key === "current")!.value,
    };
  };
  return { cosim, to };
}

describe("the LCD program in a circuit", { timeout: 20_000 }, () => {
  it("greets and counts the seconds; the display draws 21.5 mA", () => {
    const { to, cosim } = start();
    const first = to(0.3);
    expect(first.text).toEqual([LCD_GREETING, `${LCD_COUNTER}0`]);
    expect(first.current).toBeCloseTo(21.5e-3, 3);
    expect(to(1.3).text[1]).toBe(`${LCD_COUNTER}1`);
    expect(cosim.warnings()).toEqual([]);
  });

  it("stays empty and says why: another address, a 3.3 V supply", () => {
    const cases: [Join[], object, RegExp][] = [
      [WIRED, { address: "0x3F" }, /calls 0x27 .* DS1 is at 0x3F/],
      [[["A1.V3V3", "DS1.vcc"], ...WIRED.slice(1)], {}, /DS1/],
    ];
    for (const [joins, props, message] of cases) {
      const { to, cosim } = start(joins, props);
      expect(to(0.3).text, String(message)).toEqual(["", ""]);
      expect(
        cosim
          .warnings()
          .map((w) => w.message)
          .join("\n"),
      ).toMatch(message);
    }
  });
});
