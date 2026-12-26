/**
 * OLED display modules, 0.96", 128 × 64 pixels, SSD1306 controller (ADR 037 §3): the four-pin I2C
 * and the seven-pin SPI one. In the circuit a module is its supply current (`load`, set by the
 * running simulation from what the picture shows) and the pull-up resistors on it; what it shows
 * comes from the controller's model (`mcu/devices/ssd1306.ts`).
 */
import { numberProp, type PropertyDefinition } from "../circuit/component";
import type { Solution } from "../circuit/mna";
import { OLED_SLEEP_CURRENT } from "../mcu/devices/ssd1306";
import type { PinText, Primitive } from "../schematic/symbols";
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

/** Below about this (V) the module's regulator no longer feeds the display. */
const KNEE_VOLTS = 0.5;
/** A signal input: a leak far below any real one, so a pin without a wire does not float. */
const LEAK_OHMS = 1e9;

type ModulePin = {
  readonly id: string;
  readonly y: number;
  readonly text: string;
  readonly name: string;
  /** A resistor to VCC on the module (Ω). */
  readonly pullUp?: number;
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
    model: {
      pins: pins.map((p, i) => ({
        id: p.id,
        name: p.name,
        type: i < 2 ? ("power-in" as const) : ("bidirectional" as const),
      })),
      properties: [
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
      create({ props, nodes }) {
        const [gnd = 0, vcc = 0] = nodes;
        const load = numberProp(props, "load");
        void numberProp(props, "maxVoltage"); // a rating only (checked after the solve)
        const pullUps = pins.map((p, i) => ({
          node: nodes[i] ?? 0,
          g: p.pullUp === undefined ? 0 : 1 / p.pullUp,
        }));
        const supply = (s: Solution) => s.voltage(vcc) - s.voltage(gnd);
        const loadAt = (v: number) => load * Math.tanh(v / KNEE_VOLTS);
        const pulled = (s: Solution) =>
          pullUps.map(({ node, g }) => (g === 0 ? 0 : g * (s.voltage(vcc) - s.voltage(node))));
        const total = (currents: readonly number[]) => currents.reduce((a, b) => a + b, 0);
        return {
          stamp(ctx) {
            for (const { node, g } of pullUps) if (g > 0) ctx.conductance(vcc, node, g);
            for (const node of nodes.slice(2)) ctx.conductance(node, gnd, 1 / LEAK_OHMS);
          },
          stampNonlinear(ctx, guess) {
            const v = supply(guess);
            const slope = (load / KNEE_VOLTS) * (1 - Math.tanh(v / KNEE_VOLTS) ** 2);
            ctx.conductance(vcc, gnd, slope);
            ctx.current(vcc, gnd, loadAt(v) - slope * v);
          },
          report(solution) {
            const voltage = supply(solution);
            const current = loadAt(voltage) + total(pulled(solution));
            return [
              { key: "voltage", label: "Supply voltage", quantity: "voltage", value: voltage },
              { key: "current", label: "Supply current", quantity: "current", value: current },
              { key: "power", label: "Power", quantity: "power", value: voltage * loadAt(voltage) },
            ];
          },
          pinCurrents(solution) {
            const own = loadAt(supply(solution));
            const up = pulled(solution);
            return [-own, own + total(up), ...up.slice(2).map((i) => -i)];
          },
        };
      },
    },
  });
}
