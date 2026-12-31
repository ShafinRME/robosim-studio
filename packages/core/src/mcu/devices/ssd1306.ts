/**
 * SSD1306 OLED controller with a 128 × 64 panel (ADR 037 §3), from the Solomon Systech datasheet
 * (rev 1.1): its display memory (GDDRAM), every command of table 9-1, the three addressing modes,
 * and how the module's glass is joined to the controller — so a wrong set-up (upside down, every
 * other line missing, charge pump off) looks as it does on the real module.
 */
import { screenPixels, type DeviceScreen, type VirtualDevice } from "./device";

export const OLED_WIDTH = 128;
export const OLED_HEIGHT = 64;
const PAGES = OLED_HEIGHT / 8;

/** Typical supply currents of a 0.96" module (A): asleep, on and dark, and every pixel lit. */
export const OLED_SLEEP_CURRENT = 10e-6;
export const OLED_IDLE_CURRENT = 1e-3;
export const OLED_FULL_CURRENT = 20e-3;

/** Argument bytes of each command that has some. */
const ARGUMENTS: Readonly<Record<number, number>> = {
  0x20: 1, // memory addressing mode
  0x21: 2, // column address
  0x22: 2, // page address
  0x26: 6, // horizontal scroll right / left
  0x27: 6,
  0x29: 5, // vertical and horizontal scroll right / left
  0x2a: 5,
  0x81: 1, // contrast
  0x8d: 1, // charge pump
  0xa3: 2, // vertical scroll area
  0xa8: 1, // multiplex ratio
  0xd3: 1, // display offset
  0xd5: 1, // clock divide ratio, oscillator frequency
  0xd9: 1, // pre-charge period
  0xda: 1, // COM pins configuration
  0xdb: 1, // VCOMH deselect level
};
/** Frames between two scroll steps, by the command's 3-bit code. */
const SCROLL_FRAMES = [5, 64, 128, 256, 3, 4, 25, 2] as const;

type Scroll = {
  readonly left: boolean;
  readonly startPage: number;
  readonly endPage: number;
  readonly frames: number;
  /** Rows up per step (diagonal scroll only). */
  readonly rows: number;
};

/** What the memory holds when the supply comes on: noise, as in the real chip (same every time). */
function powerUpNoise(ram: Uint8Array) {
  let seed = 0x1306;
  for (let i = 0; i < ram.length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    ram[i] = seed >>> 16;
  }
}

export type Ssd1306 = VirtualDevice & {
  /** One byte with the D/C# line as given (how the SPI version is written). */
  send(byte: number, data: boolean): void;
  screen(): DeviceScreen;
};

export function createSsd1306(address = 0x3c): Ssd1306 {
  /** By segment line (0–127) and page: `ram[page * 128 + segment]`, bit 0 on top. */
  const ram = new Uint8Array(OLED_WIDTH * PAGES);
  let on = false;
  let allOn = false;
  let inverse = false;
  let pump = false;
  let contrast = 0x7f;
  let mode = 2; // 0 horizontal, 1 vertical, 2 page
  let column = 0;
  let page = 0;
  let columns: [number, number] = [0, 127];
  let pages: [number, number] = [0, 7];
  let startLine = 0;
  let remap = false;
  let comReversed = false;
  let multiplex = 63;
  let offset = 0;
  let clockDivide = 0x80;
  let precharge = 0x22;
  let comPins = 0x12;
  let scrollTop = 0;
  let scrollRows = 64;
  let scroll: Scroll | null = null;
  let scrolling = false;
  let scrolledRows = 0;
  let nextScroll = 0;
  let now = 0;

  /** The command waiting for its arguments. */
  let command: number[] = [];
  /** I2C: the next byte is a control byte; after one, whether data or commands follow. */
  let expectControl = true;
  let single = false;
  let isData = false;

  let shown: DeviceScreen | null = null;

  const reset = () => {
    on = allOn = inverse = pump = remap = comReversed = scrolling = false;
    contrast = 0x7f;
    mode = 2;
    column = page = startLine = offset = scrollTop = scrolledRows = 0;
    columns = [0, 127];
    pages = [0, 7];
    multiplex = 63;
    clockDivide = 0x80;
    precharge = 0x22;
    comPins = 0x12;
    scrollRows = 64;
    scroll = null;
    command = [];
    expectControl = true;
    shown = null;
  };
  const powerOn = () => {
    powerUpNoise(ram);
    reset();
  };

  /** Seconds per frame (datasheet 8.3): F = F_osc / (D · K · MUX), F_osc ≈ 370 kHz at code 8. */
  const framePeriod = () => {
    const oscillator = 370e3 * (1 + ((clockDivide >> 4) - 8) * 0.05);
    const divide = (clockDivide & 15) + 1;
    const clocks = (precharge & 15) + (precharge >> 4) + 50;
    return (divide * clocks * (multiplex + 1)) / oscillator;
  };

  const run = ([code = 0, a = 0, b = 0, c = 0, d = 0, e = 0]: readonly number[]) => {
    shown = null;
    if (code <= 0x0f) column = (column & 0x70) | code;
    else if (code <= 0x1f) column = ((code & 7) << 4) | (column & 0x0f);
    else if (code >= 0x40 && code <= 0x7f) startLine = code & 63;
    else if (code >= 0xb0 && code <= 0xb7) page = code & 7;
    else if (code >= 0xc0 && code <= 0xcf) comReversed = (code & 8) !== 0;
    else
      switch (code) {
        case 0x20:
          mode = (a & 3) === 3 ? 2 : a & 3;
          break;
        case 0x21:
          columns = [a & 127, b & 127];
          column = a & 127;
          break;
        case 0x22:
          pages = [a & 7, b & 7];
          page = a & 7;
          break;
        case 0x26:
        case 0x27:
        case 0x29:
        case 0x2a:
          scroll = {
            left: code === 0x27 || code === 0x2a,
            startPage: b & 7,
            endPage: d & 7,
            frames: SCROLL_FRAMES[c & 7] ?? 5,
            rows: code >= 0x29 ? e & 63 : 0,
          };
          break;
        case 0x2e:
          scrolling = false;
          scrolledRows = 0;
          break;
        case 0x2f:
          scrolling = scroll !== null;
          if (scroll) nextScroll = now + scroll.frames * framePeriod();
          break;
        case 0x81:
          contrast = a;
          break;
        case 0x8d:
          pump = (a & 4) !== 0;
          break;
        case 0xa0:
        case 0xa1:
          remap = code === 0xa1; // for bytes written from now on (table 9-1)
          break;
        case 0xa3:
          scrollTop = a & 63;
          scrollRows = b & 127;
          break;
        case 0xa4:
        case 0xa5:
          allOn = code === 0xa5;
          break;
        case 0xa6:
        case 0xa7:
          inverse = code === 0xa7;
          break;
        case 0xa8:
          if ((a & 63) >= 15) multiplex = a & 63; // 0–14 are invalid
          break;
        case 0xae:
        case 0xaf:
          on = code === 0xaf;
          break;
        case 0xd3:
          offset = a & 63;
          break;
        case 0xd5:
          clockDivide = a;
          break;
        case 0xd9:
          precharge = a;
          break;
        case 0xda:
          comPins = a;
          break;
        default: // 0xDB (VCOMH: a small brightness change), 0xE3 (NOP), unknown codes
      }
  };

  const store = (byte: number) => {
    ram[page * OLED_WIDTH + (remap ? 127 - column : column)] = byte;
    shown = null;
    if (mode === 2) {
      column = (column + 1) & 127;
      return;
    }
    const nextColumn = () => {
      const wraps = column === columns[1];
      column = wraps ? columns[0] : (column + 1) & 127;
      return wraps;
    };
    const nextPage = () => {
      const wraps = page === pages[1];
      page = wraps ? pages[0] : (page + 1) & 7;
      return wraps;
    };
    if (mode === 0) {
      if (nextColumn()) nextPage();
    } else if (nextPage()) nextColumn();
  };

  const send = (byte: number, data: boolean) => {
    if (data) {
      store(byte);
      return;
    }
    command.push(byte);
    if (command.length > (ARGUMENTS[command[0]!] ?? 0)) {
      run(command);
      command = [];
    }
  };

  /** One scroll step: the pages' bytes one column on, in the direction seen on the glass. */
  const scrollStep = ({ left, startPage, endPage, rows }: Scroll) => {
    shown = null;
    for (let p = startPage; p <= endPage; p++) {
      const line = ram.subarray(p * OLED_WIDTH, (p + 1) * OLED_WIDTH);
      // The glass counts its columns against the segment lines (see `screen`).
      if (left) {
        const last = line[127]!;
        line.copyWithin(1, 0, 127);
        line[0] = last;
      } else {
        const first = line[0]!;
        line.copyWithin(0, 1);
        line[127] = first;
      }
    }
    if (scrollRows > 0) scrolledRows = (scrolledRows + rows) % scrollRows;
  };

  const lit = () => on && pump;

  const draw = (): DeviceScreen => {
    const level = lit() ? 0.25 + 0.75 * (contrast / 255) : 0;
    const bytes = new Uint8Array((OLED_WIDTH / 8) * OLED_HEIGHT);
    if (level > 0) {
      for (let y = 0; y < OLED_HEIGHT; y++) {
        // COM0 is the bottom row. The glass joins its rows to the two sides of the controller in
        // turn, which is what "alternative" COM pins (0xDA bit 4) expects; sequential ones land on
        // every other row.
        const line = OLED_HEIGHT - 1 - y;
        const side = comPins & 0x20 ? (line ^ 1) & 1 : line & 1;
        const com = comPins & 0x10 ? (line & ~1) | side : (line >> 1) + 32 * side;
        const k = comReversed ? multiplex - com : com;
        if (k < 0 || k > multiplex) continue; // not driven
        let row = (k + offset) & 63;
        if (scrolling && row >= scrollTop && row < scrollTop + scrollRows) {
          row = scrollTop + ((row - scrollTop + scrolledRows) % scrollRows);
        }
        row = (row + startLine) & 63;
        const start = (row >> 3) * OLED_WIDTH;
        const bit = row & 7;
        for (let x = 0; x < OLED_WIDTH; x++) {
          const stored = (ram[start + 127 - x]! >> bit) & 1;
          if (allOn || (stored === 1) !== inverse) bytes[y * 16 + (x >> 3)]! |= 0x80 >> (x & 7);
        }
      }
    }
    return {
      width: OLED_WIDTH,
      height: OLED_HEIGHT,
      bits: String.fromCharCode(...bytes),
      level,
    };
  };
  const screen = () => (shown ??= draw());

  powerOn();

  return {
    i2c: {
      address,
      begin() {
        expectControl = true;
        single = false;
      },
      write(byte) {
        // Control byte (datasheet 8.1.5.2): Co = one byte follows, D/C# = data or command.
        if (expectControl) {
          single = (byte & 0x80) !== 0;
          isData = (byte & 0x40) !== 0;
          expectControl = false;
          return true;
        }
        send(byte, isData);
        if (single) expectControl = true;
        return true;
      },
      // The status register: bit 6 = display off.
      read: () => (on ? 0x03 : 0x43),
      end: () => undefined,
    },
    spi: { write: send, reset },
    send,
    powerOn,
    advance(time) {
      now = time;
      if (!scrolling || !scroll) return;
      const step = scroll.frames * framePeriod();
      if (time - nextScroll > 256 * step) nextScroll = time; // a long pause: no catching up
      while (nextScroll <= time) {
        scrollStep(scroll);
        nextScroll += step;
      }
    },
    current() {
      if (!on) return OLED_SLEEP_CURRENT;
      const picture = screen();
      if (picture.level === 0) return OLED_IDLE_CURRENT;
      const share = screenPixels(picture) / (OLED_WIDTH * OLED_HEIGHT);
      return (
        OLED_IDLE_CURRENT + (OLED_FULL_CURRENT - OLED_IDLE_CURRENT) * share * ((contrast + 1) / 256)
      );
    },
    screen,
  };
}
