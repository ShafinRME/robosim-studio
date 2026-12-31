/**
 * Which parts are virtual devices (ADR 037 §1): their pins on the bus and the supply, the supply
 * they work from, and the model that answers for them. A new device is one entry here, its model
 * beside this file and its part in `parts/library`.
 */
import type { PropValue } from "../../circuit/component";
import type { VirtualDevice } from "./device";
import { createLcd } from "./hd44780";
import { createSsd1306 } from "./ssd1306";

export type DevicePart = {
  readonly supply: { readonly plus: string; readonly minus: string };
  readonly i2c?: { readonly sda: string; readonly scl: string };
  readonly spi?: {
    readonly sck: string;
    readonly mosi: string;
    readonly cs: string;
    readonly dc: string;
    readonly reset: string;
  };
  /** Works with a supply of `min` to `max` volts. */
  readonly volts: { readonly min: number; readonly max: number };
  create(props: Readonly<Record<string, PropValue>>): VirtualDevice;
};

/** The I2C address a part's `address` property names ("0x3C"). */
const addressOf = (value: PropValue | undefined, fallback: number) => {
  const address = typeof value === "string" ? Number.parseInt(value, 16) : Number.NaN;
  return address >= 0x08 && address <= 0x77 ? address : fallback;
};

export const DEVICE_PARTS: Readonly<Record<string, DevicePart>> = {
  "display.oled-ssd1306": {
    supply: { plus: "vcc", minus: "gnd" },
    i2c: { sda: "sda", scl: "scl" },
    volts: { min: 3, max: 5.5 },
    create: (props) => createSsd1306(addressOf(props.address, 0x3c)),
  },
  "display.oled-ssd1306-spi": {
    supply: { plus: "vcc", minus: "gnd" },
    spi: { sck: "clk", mosi: "mosi", cs: "cs", dc: "dc", reset: "res" },
    volts: { min: 3, max: 5.5 },
    create: () => createSsd1306(),
  },
  "display.lcd-1602-i2c": {
    supply: { plus: "vcc", minus: "gnd" },
    i2c: { sda: "sda", scl: "scl" },
    volts: { min: 4.5, max: 5.5 },
    create: (props) => createLcd(addressOf(props.address, 0x27)),
  },
};
