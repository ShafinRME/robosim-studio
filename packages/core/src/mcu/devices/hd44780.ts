/**
 * A character display with an HD44780 controller and the usual I2C "backpack" on it (ADR 038 §3).
 *
 * The backpack is a PCF8574: eight output pins set by one I2C byte. They are joined to the display's
 * RS, RW, E, backlight and its data lines D4–D7, so the display's own 4-bit protocol runs over I2C:
 * a value counts when E falls. The controller follows the datasheet's instruction table: 80 bytes of
 * text memory, eight characters of one's own, cursor, shifting, both entry modes.
 *
 * Not modelled: the busy times (37 µs, 1.52 ms for clear and home): a real display loses what comes
 * too early; the contrast screw; the katakana of the character ROM (blank here).
 */
import { OLED_LETTERS } from "../oled-program";
import type { DeviceScreen, VirtualDevice } from "./device";

/** The backpack's pins. */
const RS = 0x01;
const RW = 0x02;
const E = 0x04;
const BACKLIGHT = 0x08;

/** A character is 5 dots wide and 8 high; the picture leaves one dot between characters. */
const CELL_WIDTH = 6;
const CELL_HEIGHT = 9;
const DDRAM_SIZE = 0x80;
const LINE = 40;

export const LCD_LOGIC_CURRENT = 1.5e-3;
export const LCD_BACKLIGHT_CURRENT = 20e-3;
/** The blinking block changes this often (s): 409.6 ms at the usual 250 kHz oscillator. */
const BLINK_SECONDS = 0.4096;

/** Characters that differ from ASCII in the usual ROM (A00), and the few signs sketches use. */
const ROM: Readonly<Record<number, readonly number[]>> = {
  0x5c: [0x15, 0x16, 0x7c, 0x16, 0x15], // ¥
  0x7e: [0x08, 0x08, 0x2a, 0x1c, 0x08], // →
  0x7f: [0x08, 0x1c, 0x2a, 0x08, 0x08], // ←
  0xdf: [0x07, 0x05, 0x07, 0x00, 0x00], // °
  0xe4: [0x7c, 0x20, 0x20, 0x10, 0x3c], // µ
  0xf4: [0x5c, 0x62, 0x02, 0x62, 0x5c], // Ω
  0xff: [0xff, 0xff, 0xff, 0xff, 0xff], // a full block
};
const SIGNS: Readonly<Record<number, string>> = {
  0x5c: "¥",
  0x7e: "→",
  0x7f: "←",
  0xdf: "°",
  0xe4: "µ",
  0xf4: "Ω",
  0xff: "█",
};
const glyph = (code: number): readonly number[] =>
  ROM[code] ?? OLED_LETTERS[String.fromCharCode(code)] ?? [0, 0, 0, 0, 0];
const sign = (code: number) => {
  if (code < 0x10) return "□"; // one of the sketch's own characters
  return SIGNS[code] ?? (code >= 0x20 && code < 0x7f ? String.fromCharCode(code) : " ");
};

export type Lcd = VirtualDevice & {
  screen(): DeviceScreen;
};

export function createLcd(address: number, columns = 16, rows = 2): Lcd {
  const ddram = new Uint8Array(DDRAM_SIZE);
  const cgram = new Uint8Array(64);
  let port = 0xff;
  let fourBit = false;
  /** 4-bit mode: the high half waits for the low one. */
  let half: number | null = null;
  /** 4-bit mode, reading: the low half comes next. */
  let lowNext = false;
  let twoLines = false;
  let counter = 0;
  let toCgram = false;
  let forward = true;
  let shiftOnWrite = false;
  let on = false;
  let cursor = false;
  let blink = false;
  let shift = 0;
  let now = 0;

  const powerOn = () => {
    port = 0xff; // every pin HIGH: the backlight is on
    fourBit = twoLines = false;
    half = null;
    lowNext = false;
    ddram.fill(0x20);
    cgram.fill(0);
    counter = 0;
    toCgram = false;
    forward = true;
    shiftOnWrite = on = cursor = blink = false;
    shift = 0;
  };

  /** Text memory: one line of 80, or two of 40 at 0x00 and 0x40. */
  const step = (at: number, by: 1 | -1) => {
    if (!twoLines) return (at + by + 80) % 80;
    const line = at >= 0x40 ? 1 : 0;
    const place = (line * LINE + (at & 0x3f) + by + 2 * LINE) % (2 * LINE);
    return place >= LINE ? 0x40 + place - LINE : place;
  };
  const shiftBy = (by: 1 | -1) => {
    const length = twoLines ? LINE : 2 * LINE;
    shift = (shift + by + length) % length;
  };

  const move = () => {
    const by = forward ? 1 : -1;
    if (toCgram) counter = (counter + by) & 0x3f;
    else counter = step(counter, by);
  };

  const instruction = (byte: number) => {
    if (byte & 0x80) {
      counter = byte & 0x7f;
      toCgram = false;
    } else if (byte & 0x40) {
      counter = byte & 0x3f;
      toCgram = true;
    } else if (byte & 0x20) {
      fourBit = !(byte & 0x10);
      twoLines = (byte & 0x08) !== 0;
    } else if (byte & 0x10) {
      const by = byte & 0x04 ? 1 : -1;
      if (byte & 0x08) shiftBy(by === 1 ? -1 : 1);
      else counter = step(counter, by);
    } else if (byte & 0x08) {
      on = (byte & 0x04) !== 0;
      cursor = (byte & 0x02) !== 0;
      blink = (byte & 0x01) !== 0;
    } else if (byte & 0x04) {
      forward = (byte & 0x02) !== 0;
      shiftOnWrite = (byte & 0x01) !== 0;
    } else if (byte & 0x02) {
      counter = shift = 0;
      toCgram = false;
    } else if (byte & 0x01) {
      ddram.fill(0x20);
      counter = shift = 0;
      toCgram = false;
      forward = true;
    }
  };
  const store = (byte: number) => {
    if (toCgram) cgram[counter & 0x3f] = byte & 0x1f;
    else {
      ddram[counter & 0x7f] = byte;
      if (shiftOnWrite) shiftBy(forward ? 1 : -1);
    }
    move();
  };

  /** E fell while the pins were at `pins`: the display takes (or has given) four bits. */
  const latch = (pins: number) => {
    if (pins & RW) {
      if (fourBit) {
        if (lowNext && pins & RS) move();
        lowNext = !lowNext;
      } else if (pins & RS) move();
      return;
    }
    const bits = pins & 0xf0;
    if (!fourBit) {
      // D0–D3 are not wired on the backpack: they read LOW.
      if (pins & RS) store(bits);
      else instruction(bits);
      half = null;
      return;
    }
    if (half === null) half = bits;
    else {
      const byte = half | (bits >> 4);
      half = null;
      if (pins & RS) store(byte);
      else instruction(byte);
    }
  };

  /** What the display puts on D4–D7 while it is read (never busy). */
  const given = () => {
    if (!(port & RW) || !(port & E)) return port & 0xf0;
    const byte = port & RS ? ((toCgram ? cgram[counter & 0x3f] : ddram[counter]) ?? 0) : counter;
    return fourBit && lowNext ? (byte << 4) & 0xf0 : byte & 0xf0;
  };

  /** The character memory address shown at a place on the glass. */
  const addressAt = (row: number, column: number) => {
    const length = twoLines ? LINE : 2 * LINE;
    return (row === 1 ? 0x40 : 0) + ((column + shift) % length);
  };

  powerOn();
  const width = columns * CELL_WIDTH;
  const height = rows * CELL_HEIGHT;
  const stride = Math.ceil(width / 8);

  return {
    i2c: {
      address,
      begin() {},
      write(byte) {
        const before = port;
        port = byte;
        if (before & E && !(byte & E)) latch(before);
        return true;
      },
      read: () => (port & 0x0f) | given(),
      end() {},
    },
    powerOn,
    advance(time) {
      now = time;
    },
    current: () => LCD_LOGIC_CURRENT + (port & BACKLIGHT ? LCD_BACKLIGHT_CURRENT : 0),
    screen() {
      const bytes = new Uint8Array(stride * height);
      const text: string[] = [];
      const block = blink && Math.floor(now / BLINK_SECONDS) % 2 === 1;
      for (let row = 0; row < rows; row++) {
        let line = "";
        for (let column = 0; column < columns; column++) {
          // In one-line mode the second row of the glass is not driven.
          const at = row > 0 && !twoLines ? null : addressAt(row, column);
          if (!on || at === null) {
            line += " ";
            continue;
          }
          const code = ddram[at] ?? 0x20;
          line += sign(code);
          const here = !toCgram && at === counter;
          for (let y = 0; y < 8; y++) {
            let dots = 0;
            if (code < 0x10) dots = cgram[(code & 7) * 8 + y] ?? 0;
            else glyph(code).forEach((c, x) => (dots |= ((c >> y) & 1) << (4 - x)));
            if (here && ((cursor && y === 7) || block)) dots = 0x1f;
            for (let x = 0; x < 5; x++) {
              if (!((dots >> (4 - x)) & 1)) continue;
              const px = column * CELL_WIDTH + x;
              const i = (row * CELL_HEIGHT + y) * stride + (px >> 3);
              bytes[i] = (bytes[i] ?? 0) | (0x80 >> (px & 7));
            }
          }
        }
        text.push(line);
      }
      return {
        width,
        height,
        bits: String.fromCharCode(...bytes),
        level: port & BACKLIGHT ? 1 : 0,
        text,
      };
    },
  };
}
