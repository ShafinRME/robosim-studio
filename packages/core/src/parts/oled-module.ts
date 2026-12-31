/**
 * OLED display modules, 0.96", 128 × 64 pixels, SSD1306 controller (ADR 037 §3): the four-pin I2C
 * and the seven-pin SPI one. In the circuit a module is its supply current (`load`, set by the
 * running simulation from what the picture shows) and the pull-up resistors on it; what it shows
 * comes from the controller's model (`mcu/devices/ssd1306.ts`).
 */
import type { PropertyDefinition } from "../circuit/component";
import { OLED_SLEEP_CURRENT } from "../mcu/devices/ssd1306";
import type { PinText, Primitive } from "../schematic/symbols";
import { displayModel, type ModulePin } from "./display-module";
import { line } from "./draw";
import { definePart } from "./part";

export const OLED_COLORS = ["white", "blue", "yellow-blue"] as const;
export type OledColor = (typeof OLED_COLORS)[number];

const SCREEN = { width: 1024, height: 512 } as const;
/** Where the lit area is drawn (mils, rotation 0): 8 mils a pixel, so text can be read. */
export const OLED_SCREENS: Readonly<
  Record<string, { x: number; y: number; width: number; height: number }>
> = {
  "display.oled-ssd1306": { x: -660, y: -306, ...SCREEN },
  "display.oled-ssd1306-spi": { x: -364, y: -256, ...SCREEN },
};

/** `pins`: GND first, then VCC, then the signals. */
export function oledModule(options: {
  readonly type: string;
  readonly name: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly pins: readonly [ModulePin, ModulePin, ...ModulePin[]];
  /** The side the pins are on, and the body's top and bottom. */
  readonly side: "left" | "right";
  readonly top: number;
  readonly bottom: number;
  readonly properties?: readonly PropertyDefinition[];
}) {
  const { pins, top, bottom } = options;
  const out = options.side === "right" ? 1 : -1;
  const pinX = 600 * out;
  const bodyX = 500 * out;
  const farX = -700 * out;
  const left = Math.min(bodyX, farX);
  const screen = OLED_SCREENS[options.type]!;
  const body: Primitive[] = [
    { kind: "rect", x: left, y: top, width: 1200, height: bottom - top },
    {
      kind: "rect",
      x: screen.x - 20,
      y: screen.y - 20,
      width: screen.width + 40,
      height: screen.height + 40,
    },
    ...pins.map((p) => line(bodyX, p.y, pinX, p.y)),
  ];
  const pinText: PinText[] = pins.map((p) => ({ text: p.text, x: 445 * out, y: p.y }));
  return definePart({
    type: options.type,
    name: options.name,
    description: options.description,
    category: "output",
    keywords: [
      "oled",
      "ssd1306",
      "display",
      "screen",
      "128x64",
      "0.96",
      "graphic",
      ...options.keywords,
    ],
    designatorPrefix: "DS",
    symbol: {
      bounds: {
        minX: Math.min(pinX, farX),
        minY: top,
        maxX: Math.max(pinX, farX),
        maxY: bottom,
      },
      pins: pins.map((p) => ({ id: p.id, x: pinX, y: p.y })),
      body: { iec: body, ansi: body },
      labels: {
        designator: { x: -100 * out, y: top - 80 },
        value: { x: -100 * out, y: bottom + 80 },
      },
      pinText,
    },
    model: displayModel(
      pins,
      [
        ...(options.properties ?? []),
        {
          kind: "choice",
          key: "color",
          label: "Pixel colour",
          options: OLED_COLORS,
          optionLabels: { white: "White", blue: "Blue", "yellow-blue": "Yellow and blue" },
          default: "white",
          display: true,
        },
      ],
      OLED_SLEEP_CURRENT,
    ),
  });
}
