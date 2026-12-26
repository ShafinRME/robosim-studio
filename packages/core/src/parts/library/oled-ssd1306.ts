/**
 * OLED display module, 0.96", 128 × 64 pixels, SSD1306 controller, I2C (ADR 037 §3): the usual
 * four-pin module. In the circuit it is its supply current (`load`, set by the running simulation
 * from what the picture shows) and the module's own 4.7 kΩ pull-ups on SDA and SCL; what it shows
 * comes from the controller's model (`mcu/devices/ssd1306.ts`).
 */
import { numberProp } from "../../circuit/component";
import type { Solution } from "../../circuit/mna";
import { OLED_SLEEP_CURRENT } from "../../mcu/devices/ssd1306";
import type { PinText, Primitive } from "../../schematic/symbols";
import { line } from "../draw";
import { definePart } from "../part";

export const OLED_COLORS = ["white", "blue", "yellow-blue"] as const;
export type OledColor = (typeof OLED_COLORS)[number];

/** Where the lit area is drawn (mils, rotation 0): 8 mils a pixel, so text can be read. */
export const OLED_SCREEN = { x: -660, y: -306, width: 1024, height: 512 } as const;

const PULL_UP_OHMS = 4700;
/** Below about this (V) the module's regulator no longer feeds the display. */
const KNEE_VOLTS = 0.5;

const PINS = [
  { id: "gnd", y: -200, text: "GND" },
  { id: "vcc", y: -100, text: "VCC" },
  { id: "scl", y: 0, text: "SCL" },
  { id: "sda", y: 100, text: "SDA" },
] as const;
/** Pins on the right: the I2C pins of an Uno are on its left side. */
const PIN_X = 600;
const BODY_X = 500;

const BODY: Primitive[] = [
  { kind: "rect", x: -700, y: -400, width: 1200, height: 700 },
  {
    kind: "rect",
    x: OLED_SCREEN.x - 20,
    y: OLED_SCREEN.y - 20,
    width: OLED_SCREEN.width + 40,
    height: OLED_SCREEN.height + 40,
  },
  ...PINS.map((p) => line(BODY_X, p.y, PIN_X, p.y)),
];
const PIN_TEXT: PinText[] = PINS.map((p) => ({ text: p.text, x: 445, y: p.y }));

export default definePart({
  type: "display.oled-ssd1306",
  name: "OLED display 128×64 (I2C)",
  description:
    "A small graphic display (SSD1306) on two wires: SDA and SCL. An Arduino draws text and pictures on it.",
  category: "output",
  keywords: ["oled", "ssd1306", "display", "screen", "i2c", "128x64", "0.96", "graphic", "wire"],
  designatorPrefix: "DS",
  symbol: {
    bounds: { minX: -700, minY: -400, maxX: PIN_X, maxY: 300 },
    pins: PINS.map((p) => ({ id: p.id, x: PIN_X, y: p.y })),
    body: { iec: BODY, ansi: BODY },
    labels: { designator: { x: -100, y: -480 }, value: { x: -100, y: 380 } },
    pinText: PIN_TEXT,
  },
  model: {
    pins: [
      { id: "gnd", name: "Ground (GND)", type: "power-in" },
      { id: "vcc", name: "Supply, 3.3–5 V (VCC)", type: "power-in" },
      { id: "scl", name: "I2C clock (SCL)", type: "bidirectional" },
      { id: "sda", name: "I2C data (SDA)", type: "bidirectional" },
    ],
    properties: [
      {
        kind: "choice",
        key: "address",
        label: "I2C address",
        options: ["0x3C", "0x3D"],
        default: "0x3C",
      },
      {
        kind: "choice",
        key: "color",
        label: "Pixel colour",
        options: OLED_COLORS,
        optionLabels: { white: "White", blue: "Blue", "yellow-blue": "Yellow and blue" },
        default: "white",
        display: true,
      },
      {
        kind: "number",
        key: "maxVoltage",
        label: "Max voltage",
        quantity: "voltage",
        default: 5.5,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
      // What the display draws now: set by the running simulation (ADR 037 §3).
      {
        kind: "number",
        key: "load",
        label: "Supply current",
        quantity: "current",
        default: OLED_SLEEP_CURRENT,
        min: 0,
        max: 1,
        live: true,
        driven: true,
      },
    ],
    branches: 0,
    stateSize: 0,
    create({ props, nodes: [gnd = 0, vcc = 0, scl = 0, sda = 0] }) {
      const load = numberProp(props, "load");
      void numberProp(props, "maxVoltage"); // a rating only (checked after the solve)
      const g = 1 / PULL_UP_OHMS;
      const supply = (s: Solution) => s.voltage(vcc) - s.voltage(gnd);
      const loadAt = (v: number) => load * Math.tanh(v / KNEE_VOLTS);
      const pullUp = (s: Solution, node: number) => g * (s.voltage(vcc) - s.voltage(node));
      return {
        stamp(ctx) {
          ctx.conductance(vcc, scl, g);
          ctx.conductance(vcc, sda, g);
        },
        stampNonlinear(ctx, guess) {
          const v = supply(guess);
          const slope = (load / KNEE_VOLTS) * (1 - Math.tanh(v / KNEE_VOLTS) ** 2);
          ctx.conductance(vcc, gnd, slope);
          ctx.current(vcc, gnd, loadAt(v) - slope * v);
        },
        report(solution) {
          const voltage = supply(solution);
          const current = loadAt(voltage) + pullUp(solution, scl) + pullUp(solution, sda);
          return [
            { key: "voltage", label: "Supply voltage", quantity: "voltage", value: voltage },
            { key: "current", label: "Supply current", quantity: "current", value: current },
            { key: "power", label: "Power", quantity: "power", value: voltage * loadAt(voltage) },
          ];
        },
        pinCurrents(solution) {
          const own = loadAt(supply(solution));
          const up = pullUp(solution, scl);
          const down = pullUp(solution, sda);
          return [-own, own + up + down, -up, -down];
        },
      };
    },
  },
});
