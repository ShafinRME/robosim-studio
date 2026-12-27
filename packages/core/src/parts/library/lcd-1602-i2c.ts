/**
 * Text display, 16 × 2 characters, HD44780 controller with an I2C backpack (ADR 038 §3). In the
 * circuit it is its supply current (backlight and logic) and the backpack's 4.7 kΩ pull-ups.
 */
import type { Primitive } from "../../schematic/symbols";
import { LCD_LOGIC_CURRENT } from "../../mcu/devices/hd44780";
import { displayModel, type ModulePin } from "../display-module";
import { line } from "../draw";
import { definePart } from "../part";

export const LCD_COLORS = ["blue", "green"] as const;
export type LcdColor = (typeof LCD_COLORS)[number];

const TYPE = "display.lcd-1602-i2c";
/** Where the glass is drawn (mils, rotation 0): 12 mils a dot, 40 around the characters. */
export const LCD_SCREENS: Readonly<
  Record<string, { x: number; y: number; width: number; height: number }>
> = {
  [TYPE]: { x: -800, y: -158, width: 1220, height: 296 },
};

const PINS: readonly [ModulePin, ModulePin, ...ModulePin[]] = [
  { id: "gnd", y: -200, text: "GND", name: "Ground (GND)" },
  { id: "vcc", y: -100, text: "VCC", name: "Supply, 5 V (VCC)" },
  { id: "scl", y: 0, text: "SCL", name: "I2C clock (SCL)", pullUp: 4700 },
  { id: "sda", y: 100, text: "SDA", name: "I2C data (SDA)", pullUp: 4700 },
];
const screen = LCD_SCREENS[TYPE]!;
const BODY: Primitive[] = [
  { kind: "rect", x: -900, y: -300, width: 1600, height: 500 },
  { kind: "rect", x: screen.x, y: screen.y, width: screen.width, height: screen.height },
  ...PINS.map((p) => line(700, p.y, 800, p.y)),
];

export default definePart({
  type: TYPE,
  name: "LCD 16×2 (I2C)",
  description:
    "A text display with two lines of 16 characters on two wires, SDA and SCL. The LiquidCrystal_I2C library writes on it.",
  category: "output",
  keywords: [
    "lcd",
    "1602",
    "hd44780",
    "liquidcrystal",
    "display",
    "screen",
    "text",
    "i2c",
    "pcf8574",
    "backpack",
  ],
  designatorPrefix: "DS",
  symbol: {
    bounds: { minX: -900, minY: -300, maxX: 800, maxY: 200 },
    pins: PINS.map((p) => ({ id: p.id, x: 800, y: p.y })),
    body: { iec: BODY, ansi: BODY },
    labels: { designator: { x: -100, y: -380 }, value: { x: -100, y: 280 } },
    pinText: PINS.map((p) => ({ text: p.text, x: 645, y: p.y })),
  },
  model: displayModel(
    PINS,
    [
      {
        kind: "choice",
        key: "address",
        label: "I2C address",
        options: ["0x27", "0x3F"],
        default: "0x27",
      },
      {
        kind: "choice",
        key: "color",
        label: "Backlight",
        options: LCD_COLORS,
        optionLabels: { blue: "Blue, white letters", green: "Green, dark letters" },
        default: "blue",
        display: true,
      },
    ],
    LCD_LOGIC_CURRENT,
  ),
});
