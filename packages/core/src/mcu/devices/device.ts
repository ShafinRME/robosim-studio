/**
 * Virtual devices (ADR 037 §1): chips that talk to a microcontroller over a bus. Each is a model of
 * its registers and commands, written from its datasheet, that sees whole bytes at the time they
 * are on the wires. Its supply and its bus pins are part of the circuit (`parts/library`): the
 * co-simulation lets a device answer only while it is wired and powered there.
 */

/** A picture a device shows (an OLED, a text display), as its pixels light up. */
export type DeviceScreen = {
  readonly width: number;
  readonly height: number;
  /** One character (0–255) for 8 pixels, the leftmost in bit 7; row after row from the top. */
  readonly bits: string;
  /** How bright a lit pixel is, 0–1; 0 while the display is off. */
  readonly level: number;
  /** A text display's lines, as characters. */
  readonly text?: readonly string[] | undefined;
};

/** The I2C side of a device. */
export type I2cTarget = {
  /** Its 7-bit address. */
  readonly address: number;
  /** It was addressed (a START and its address): a new message begins. */
  begin(read: boolean): void;
  /** A byte from the master; false = not acknowledged. */
  write(byte: number): boolean;
  read(): number;
  end(): void;
};

/** The SPI side of a display: the wiring looks after CS (chip select) and clocks in whole bytes. */
export type SpiTarget = {
  /** A byte while CS is LOW; `data`: the D/C line was HIGH at its last bit. */
  write(byte: number, data: boolean): void;
  /** The RES line is LOW: registers as after power-up, the memory keeps its contents. */
  reset(): void;
};

export type VirtualDevice = {
  readonly i2c?: I2cTarget;
  readonly spi?: SpiTarget;
  /** The supply came on (or came back): registers as after power-up. */
  powerOn(): void;
  /** Time goes on to `time` (s): what the device does by itself (scrolling). */
  advance(time: number): void;
  /** Supply current now (A). */
  current(): number;
  screen?(): DeviceScreen;
};

/** Pixel (`x`, `y`) of a picture. */
export function screenPixel(screen: DeviceScreen, x: number, y: number): boolean {
  const byte = screen.bits.charCodeAt(y * (screen.width / 8) + (x >> 3));
  return ((byte >> (7 - (x & 7))) & 1) === 1;
}

/** How many pixels of a picture are lit. */
export function screenPixels(screen: DeviceScreen): number {
  let count = 0;
  for (let i = 0; i < screen.bits.length; i++) {
    for (let b = screen.bits.charCodeAt(i); b; b &= b - 1) count++;
  }
  return count;
}
