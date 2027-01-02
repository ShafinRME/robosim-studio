/**
 * The example gallery (ADR 026): circuits as a learning path, from Ohm's law to an active filter
 * and a first Arduino sketch. Each is a compact spec, built through the real file loader, with the textbook values it
 * must show (`checks`); `examples.test.ts` runs every check in CI.
 */
import type { PartValue, Project } from "../project";
import { buildProject, type NetLabelSpec, type PlacedPartSpec, type PlacedWireSpec } from "./build";
import {
  BLINK_SKETCH,
  BUTTON_INTERRUPT_SKETCH,
  BUTTON_SKETCH,
  FADE_SKETCH,
  MELODY_SKETCH,
  MOTOR_SPEED_SKETCH,
  NIGHT_LIGHT_SKETCH,
  POTENTIOMETER_SKETCH,
  SERIAL_ECHO_SKETCH,
  SERIAL_PLOTTER_SKETCH,
} from "../mcu/programs";
import { LCD_SKETCH } from "../mcu/lcd-program";
import { SERVO_KNOB_SKETCH } from "../mcu/servo-program";
import { OLED_LIBRARY_SKETCH, OLED_SKETCH } from "../mcu/oled-program";
import type { SketchFile } from "../mcu/sketch";
import type { BlockProgram } from "../blocks/program";
import { SKETCH_EXAMPLES } from "./sketch-examples";
import { blockExamples } from "./block-examples";
import { libraryExampleById } from "./library-examples";
import { PICO_EXAMPLES } from "./pico-examples";
import { ESP32_EXAMPLES } from "./esp32-examples";

export const EXAMPLE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type ExampleLevel = (typeof EXAMPLE_LEVELS)[number];

/** Settings to change before a check: part name → property → value (a pressed button, a pot…). */
export type ExampleSettings = Readonly<Record<string, Readonly<Record<string, PartValue>>>>;

/** What a check reads: a part's readout ("R1" "current") or a net's voltage ("OUT"). */
export type ExampleProbe =
  { readonly part: string; readonly readout: string } | { readonly net: string };

/** Pass when |actual − expected| ≤ max(tolerance × |expected|, absolute). */
export interface ExampleTolerance {
  /** Relative, e.g. 0.01 = 1 %. */
  readonly relative?: number;
  /** In the probe's unit. */
  readonly absolute?: number;
}

export type ExampleCheck = ExampleTolerance & {
  /** What is being checked and why that value, in words ("I = V / R = 9 V / 1 kΩ"). */
  readonly label: string;
  readonly expected: number;
  readonly set?: ExampleSettings;
} & (
    | ({ readonly kind: "dc" } & ExampleProbe)
    | ({
        readonly kind: "transient";
        /** One instant (s), or the lowest / highest value over [from, to]. */
        readonly at?: number;
        readonly window?: {
          readonly from: number;
          readonly to: number;
          readonly take: "min" | "max";
        };
      } & ExampleProbe)
    | {
        readonly kind: "ac";
        /** Source that drives the circuit (part name). */
        readonly input: string;
        readonly net: string;
        readonly frequency: number;
        readonly quantity: "gain-db" | "phase-deg";
      }
  );

export interface ExampleSpec {
  /** Stable slug, also the project id seed. */
  readonly id: string;
  readonly title: string;
  readonly level: ExampleLevel;
  readonly topic: string;
  /** One line for the gallery card. */
  readonly summary: string;
  /** The idea it teaches. */
  readonly learn: string;
  /** Two or three things to change, and what to expect. */
  readonly tryThis: readonly string[];
  readonly parts: readonly PlacedPartSpec[];
  readonly wires: readonly PlacedWireSpec[];
  readonly labels?: readonly NetLabelSpec[];
  readonly checks: readonly ExampleCheck[];
  /**
   * Its sketch has no built-in program beside it: the first Run compiles and uploads it. Its checks run
   * where the compile service does (ADR 044 §5).
   */
  readonly needsUpload?: true;
  /** Arduino sketches (ADR 032, 043) or Python files (ADR 041) that come with it, in the Code panel. */
  readonly sketches?: readonly {
    readonly part: string;
    readonly files: readonly SketchFile[];
    readonly blocks?: BlockProgram;
  }[];
}

const V = "source.dc-voltage";
const R = "resistor";
const GND = "ground";
const ground = (id: number, x: number, y: number): PlacedPartSpec => ({
  id: `g${id}`,
  type: GND,
  name: `GND${id}`,
  x,
  y,
});

const OTHERS: readonly ExampleSpec[] = [
  {
    id: "ohms-law",
    title: "Ohm's law",
    level: "beginner",
    topic: "Basics",
    summary: "A 9 V source, one resistor and an ammeter: I = V / R.",
    learn: "Current is voltage divided by resistance: 9 V across 1 kΩ drives 9 mA.",
    tryThis: [
      "Select R1 and change it to 2.2 kΩ: the meter falls to 4.09 mA (9 V ÷ 2.2 kΩ).",
      "Change V1 to 4.5 V: the current halves.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 9 } },
      { id: "r1", type: R, name: "R1", x: -300, y: -400, props: { resistance: 1000 } },
      {
        id: "xmm1",
        type: "instrument.multimeter",
        name: "XMM1",
        x: 300,
        y: 0,
        rotation: 90,
        props: { mode: "current" },
      },
      ground(1, -800, 500),
      ground(2, 300, 500),
    ],
    wires: [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "XMM1.+"],
      ["XMM1.com", "GND2.1"],
      ["V1.-", "GND1.1"],
    ],
    checks: [
      {
        kind: "dc",
        label: "Meter reads I = 9 V / 1 kΩ = 9 mA",
        part: "XMM1",
        readout: "current",
        expected: 0.009,
        relative: 0.001,
      },
      {
        kind: "dc",
        label: "Same current through R1",
        part: "R1",
        readout: "current",
        expected: 0.009,
        relative: 0.001,
      },
    ],
  },
  {
    id: "voltage-divider",
    title: "Voltage divider",
    level: "beginner",
    topic: "Basics",
    summary: "Two resistors share 12 V: Vout = Vin · R2 / (R1 + R2).",
    learn: "In series, each resistor takes a share of the voltage in proportion to its resistance.",
    tryThis: [
      "Make R2 10 kΩ, the same as R1: OUT goes to 6 V, half the supply.",
      "Set the meter to resistance mode and measure R2 out of the circuit.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 200, props: { voltage: 12 } },
      { id: "r1", type: R, name: "R1", x: 0, y: -200, rotation: 90, props: { resistance: 10_000 } },
      { id: "r2", type: R, name: "R2", x: 0, y: 400, rotation: 90, props: { resistance: 4700 } },
      {
        id: "xmm1",
        type: "instrument.multimeter",
        name: "XMM1",
        x: 600,
        y: 300,
        rotation: 90,
        props: { mode: "voltage" },
      },
      ground(1, -800, 800),
      ground(2, 0, 800),
      ground(3, 600, 800),
    ],
    wires: [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "R2.1"],
      ["XMM1.+", [0, 100]],
      ["R2.2", "GND2.1"],
      ["XMM1.com", "GND3.1"],
      ["V1.-", "GND1.1"],
    ],
    labels: [{ id: "l1", name: "OUT", x: 500, y: 100 }],
    checks: [
      {
        kind: "dc",
        label: "OUT = 12 V · 4.7 k / 14.7 k = 3.837 V",
        net: "OUT",
        expected: (12 * 4700) / 14_700,
        relative: 0.001,
      },
      {
        kind: "dc",
        label: "The meter shows the same voltage",
        part: "XMM1",
        readout: "voltage",
        expected: (12 * 4700) / 14_700,
        relative: 0.001,
      },
    ],
  },
  {
    id: "series-parallel",
    title: "Series and parallel",
    level: "beginner",
    topic: "Basics",
    summary: "1 kΩ in series with two 2 kΩ in parallel: currents split at a junction.",
    learn:
      "Two equal resistors in parallel act as half of one (2 kΩ ∥ 2 kΩ = 1 kΩ), and the current splits equally between them (Kirchhoff's current law).",
    tryThis: [
      "Change R3 to 1 kΩ: it now takes twice the current of R2.",
      "Delete R3: the total current falls to 10 V ÷ 3 kΩ = 3.33 mA.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 10 } },
      { id: "r1", type: R, name: "R1", x: -300, y: -400, props: { resistance: 1000 } },
      { id: "r2", type: R, name: "R2", x: 200, y: 0, rotation: 90, props: { resistance: 2000 } },
      { id: "r3", type: R, name: "R3", x: 700, y: 0, rotation: 90, props: { resistance: 2000 } },
      ground(1, -800, 500),
      ground(2, 200, 500),
      ground(3, 700, 500),
    ],
    wires: [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "R2.1"],
      ["R2.1", "R3.1"],
      ["R2.2", "GND2.1"],
      ["R3.2", "GND3.1"],
      ["V1.-", "GND1.1"],
    ],
    checks: [
      {
        kind: "dc",
        label: "Total I = 10 V / (1 k + 1 k) = 5 mA",
        part: "R1",
        readout: "current",
        expected: 0.005,
        relative: 0.001,
      },
      {
        kind: "dc",
        label: "Each branch takes half: 2.5 mA",
        part: "R2",
        readout: "current",
        expected: 0.0025,
        relative: 0.001,
      },
      {
        kind: "dc",
        label: "Each branch takes half: 2.5 mA",
        part: "R3",
        readout: "current",
        expected: 0.0025,
        relative: 0.001,
      },
    ],
  },
  {
    id: "led-resistor",
    title: "LED and its resistor",
    level: "beginner",
    topic: "Diodes",
    summary: "A red LED from a 9 V battery through 470 Ω: about 15 mA.",
    learn:
      "An LED drops about 2 V and needs a series resistor to set its current: I ≈ (9 V − 2 V) / 470 Ω ≈ 15 mA.",
    tryThis: [
      "Make R1 220 Ω: the current rises past 30 mA and the LED warns it is over its rating.",
      "Change the LED colour to blue: it drops more voltage, so less current flows.",
    ],
    parts: [
      { id: "bt1", type: "source.battery", name: "BT1", x: -800, y: 0 },
      { id: "r1", type: R, name: "R1", x: -300, y: -400, props: { resistance: 470 } },
      {
        id: "led1",
        type: "led",
        name: "LED1",
        x: 300,
        y: 0,
        rotation: 90,
        props: { color: "red" },
      },
      ground(1, -800, 500),
      ground(2, 300, 500),
    ],
    wires: [
      ["BT1.+", "R1.1", "vh"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1"],
      ["BT1.-", "GND1.1"],
    ],
    checks: [
      {
        kind: "dc",
        label: "I ≈ (9 V − 2 V) / 470 Ω ≈ 15 mA",
        part: "LED1",
        readout: "current",
        expected: 0.015,
        relative: 0.06,
      },
      {
        kind: "dc",
        label: "A red LED drops about 1.9 V",
        part: "LED1",
        readout: "voltage",
        expected: 1.9,
        absolute: 0.15,
      },
    ],
  },
  {
    id: "push-button",
    title: "Push button",
    level: "beginner",
    topic: "Switches",
    summary: "An LED that lights only while you hold the button.",
    learn: "A switch is a resistor of almost zero (closed) or almost infinity (open).",
    tryThis: [
      "Press and hold SW1 on the canvas: the LED lights with about 13.6 mA.",
      "Replace SW1 with a normally-closed button: the LED is on until you press.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 5 } },
      { id: "sw1", type: "switch.push-button", name: "SW1", x: -300, y: -400 },
      { id: "r1", type: R, name: "R1", x: 300, y: -400, props: { resistance: 220 } },
      {
        id: "led1",
        type: "led",
        name: "LED1",
        x: 900,
        y: 0,
        rotation: 90,
        props: { color: "green" },
      },
      ground(1, -800, 500),
      ground(2, 900, 500),
    ],
    wires: [
      ["V1.+", "SW1.1", "vh"],
      ["SW1.2", "R1.1"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1"],
      ["V1.-", "GND1.1"],
    ],
    checks: [
      {
        kind: "dc",
        label: "Released: no current",
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "dc",
        label: "Pressed: I ≈ (5 V − 2 V) / 220 Ω ≈ 13 mA",
        set: { SW1: { pressed: true } },
        part: "LED1",
        readout: "current",
        expected: 0.013,
        relative: 0.08,
      },
    ],
  },
  {
    id: "pot-dimmer",
    title: "Potentiometer dimmer",
    level: "beginner",
    topic: "Controls",
    summary: "Turn the knob to set the LED's brightness.",
    learn:
      "A potentiometer wired as a variable resistor (rheostat) changes the current, and so the brightness.",
    tryThis: [
      "Drag RV1's slider up: the LED gets brighter; down: dimmer.",
      "Turn it all the way up: R1 alone limits the current to a safe 21 mA.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 9 } },
      {
        id: "rv1",
        type: "resistor.potentiometer",
        name: "RV1",
        x: -300,
        y: -400,
        rotation: 180,
        props: { resistance: 10_000, position: 0.5 },
      },
      { id: "r1", type: R, name: "R1", x: 300, y: -200, props: { resistance: 330 } },
      {
        id: "led1",
        type: "led",
        name: "LED1",
        x: 900,
        y: 0,
        rotation: 90,
        props: { color: "yellow" },
      },
      ground(1, -800, 500),
      ground(2, 900, 500),
    ],
    wires: [
      ["V1.+", "RV1.2", "vh"],
      ["RV1.w", "R1.1"],
      ["RV1.1", [-100, -200], "vh"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1"],
      ["V1.-", "GND1.1"],
    ],
    checks: [
      {
        kind: "dc",
        label: "Half way: I ≈ (9 − 2) V / (5 k + 330 Ω) ≈ 1.3 mA",
        part: "LED1",
        readout: "current",
        expected: 0.0013,
        relative: 0.08,
      },
      {
        kind: "dc",
        label: "Turned up (95 %): I ≈ 7 V / (500 + 330) Ω ≈ 8.4 mA",
        set: { RV1: { position: 0.95 } },
        part: "LED1",
        readout: "current",
        expected: 0.0084,
        relative: 0.08,
      },
    ],
  },
  {
    id: "light-sensor",
    title: "Light sensor (LDR)",
    level: "beginner",
    topic: "Sensors",
    summary: "An LDR and a resistor make a voltage that rises with light.",
    learn:
      "A light-dependent resistor falls in resistance as light grows; in a divider that becomes a voltage a microcontroller can read.",
    tryThis: [
      "Drag LDR1's light slider down to 1 lx: OUT falls below 1 V.",
      "Swap LDR1 and R1: now OUT rises in the dark — a night-light sensor.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 200, props: { voltage: 5 } },
      {
        id: "ldr1",
        type: "sensor.ldr",
        name: "LDR1",
        x: 0,
        y: -200,
        rotation: 90,
        props: { light: 100 },
      },
      { id: "r1", type: R, name: "R1", x: 0, y: 400, rotation: 90, props: { resistance: 10_000 } },
      {
        id: "xmm1",
        type: "instrument.multimeter",
        name: "XMM1",
        x: 600,
        y: 300,
        rotation: 90,
        props: { mode: "voltage" },
      },
      ground(1, -800, 800),
      ground(2, 0, 800),
      ground(3, 600, 800),
    ],
    wires: [
      ["V1.+", "LDR1.1", "vh"],
      ["LDR1.2", "R1.1"],
      ["XMM1.+", [0, 100]],
      ["R1.2", "GND2.1"],
      ["XMM1.com", "GND3.1"],
      ["V1.-", "GND1.1"],
    ],
    labels: [{ id: "l1", name: "OUT", x: 500, y: 100 }],
    checks: [
      {
        kind: "dc",
        label: "100 lx: LDR ≈ 2.0 kΩ, OUT = 5 V · 10 k / 12.0 k ≈ 4.17 V",
        net: "OUT",
        expected: (5 * 10_000) / (10_000 + 10_000 * 10 ** -0.7),
        relative: 0.002,
      },
      {
        kind: "dc",
        label: "1 lx: LDR ≈ 50 kΩ, OUT ≈ 0.83 V",
        set: { LDR1: { light: 1 } },
        net: "OUT",
        expected: (5 * 10_000) / (10_000 + 10_000 * 10 ** 0.7),
        relative: 0.002,
      },
    ],
  },
  {
    id: "arduino-blink",
    title: "Arduino: Blink",
    level: "beginner",
    topic: "Microcontroller",
    summary: "The first Arduino program: the LED on pin 13 blinks once a second.",
    learn:
      "A program switches an output pin between HIGH (5 V) and LOW (0 V); a resistor limits the LED's current to about 12.6 mA.",
    tryThis: [
      "Press Run: LED1 is on for one second, then off for one second (D13 at 4.68 V, then 0 V).",
      "Open the Code panel (or select A1 ▸ Edit sketch): Blink.ino is the sketch that does the same. Change both delay(1000) to delay(200) and press Upload: it blinks five times faster.",
      "Make R1 1 kΩ: the LED is dimmer, about 2.9 mA.",
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "blink" } },
      { id: "r1", type: R, name: "R1", x: 1300, y: 600, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 900, rotation: 90 },
      ground(1, 2100, 1300),
      ground(2, -1000, 1000),
    ],
    wires: [
      ["A1.D13", "R1.1"],
      ["R1.2", "LED1.a", "hv"],
      ["LED1.k", "GND1.1"],
      ["A1.GND", "GND2.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "Blink.ino", content: BLINK_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "First second: D13 HIGH, I ≈ (5 V − 2 V) / (220 Ω + 25 Ω) ≈ 12.6 mA",
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0.0126,
        relative: 0.05,
      },
      {
        kind: "transient",
        label: "Just after one second: D13 LOW, the LED is off",
        at: 1.05,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
    ],
  },
  {
    id: "arduino-serial",
    title: "Arduino: Serial Monitor",
    level: "beginner",
    topic: "Microcontroller",
    summary: "The Uno greets you in the Serial Monitor and sends back what you type.",
    learn:
      "Serial.begin(9600) starts the board's serial port; Serial.println sends text to the computer and Serial.read reads what you send. Both sides must use the same baud rate.",
    tryThis: [
      "Press Run and open the Serial Monitor (the tab beside the Console): Hello from the Uno! … appears.",
      "Type hi in the box at the bottom and press Send: hi comes back.",
      "Set the monitor to 115200 baud: the text turns into garbage, as on a real board, because the sketch sends at 9600. Press Use 9600.",
      "Open the Code panel: SerialEcho.ino is the sketch that does the same. Change the greeting and press Upload.",
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "serial" } },
      ground(1, -1000, 1000),
    ],
    wires: [["A1.GND", "GND1.1", "hv"]],
    sketches: [{ part: "a1", files: [{ name: "SerialEcho.ino", content: SERIAL_ECHO_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "Serial.begin has run: the TX pin (D1) idles HIGH at 5 V",
        at: 0.05,
        part: "A1",
        readout: "v_D1",
        expected: 5,
        absolute: 0.01,
      },
    ],
  },
  {
    id: "arduino-plotter",
    title: "Arduino: Serial Plotter",
    level: "beginner",
    topic: "Microcontroller",
    summary: "The Uno prints a sine and a triangle wave; the Serial Plotter draws them live.",
    learn:
      "The Serial Plotter reads numbers from the lines a sketch prints: name:value pairs (sine:0.71,triangle:0.40) become named curves, one point per line. It is the quickest way to watch a sensor or a control loop change over time.",
    tryThis: [
      "Press Run and open the Serial Plotter (the tab beside the Serial Monitor, Alt+0): two curves, sine and triangle, from -1 to 1.",
      "Click triangle in the legend to hide it, and again to show it.",
      "Press Pause: the curves stop while new points are kept; press it again to see them live.",
      "Open the Serial Monitor: the same lines as text, sine:0.00,triangle:-1.00 and so on.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-uno",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "plotter" },
      },
      ground(1, -1000, 1000),
    ],
    wires: [["A1.GND", "GND1.1", "hv"]],
    sketches: [
      { part: "a1", files: [{ name: "SerialPlotter.ino", content: SERIAL_PLOTTER_SKETCH }] },
    ],
    checks: [
      {
        kind: "transient",
        label: "Between two lines (in delay(20)) the TX pin D1 idles HIGH at 5 V",
        at: 0.04,
        part: "A1",
        readout: "v_D1",
        expected: 5,
        absolute: 0.01,
      },
    ],
  },
  {
    id: "arduino-fade",
    title: "Arduino: LED fade (PWM)",
    level: "beginner",
    topic: "Microcontroller",
    summary: "analogWrite fades the LED on pin 9 in and out: PWM, 490 times a second.",
    learn:
      "analogWrite(pin, value) does not make a voltage between 0 and 5 V: the pin switches fully on and off 490 times a second, HIGH for value / 255 of each period (the duty). The LED gets short pulses of its full current; your eye, a multimeter and a motor average them.",
    tryThis: [
      "Press Run: LED1 fades in and out, about 3 s a round.",
      "Add an Oscilloscope (Parts ▸ Instruments), channel A on D9 and COM on GND: a square wave at 490 Hz whose HIGH part grows and shrinks.",
      "Open the Code panel: Fade.ino is the sketch. Change fadeAmount to 15 and delay(30) to delay(10), press Upload: it fades much faster.",
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "fade" } },
      { id: "r1", type: R, name: "R1", x: 1300, y: 200, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 500, rotation: 90 },
      ground(1, 2100, 900),
      ground(2, -1000, 1000),
    ],
    wires: [
      ["A1.D9", "R1.1"],
      ["R1.2", "LED1.a", "hv"],
      ["LED1.k", "GND1.1"],
      ["A1.GND", "GND2.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "Fade.ino", content: FADE_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "First 30 ms: analogWrite(9, 0), D9 LOW, the LED is off",
        at: 0.015,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label:
          "At brightness 125 the pulses still reach the full ≈ 12.6 mA (PWM switches, it does not dim)",
        window: { from: 0.755, to: 0.775, take: "max" },
        part: "LED1",
        readout: "current",
        expected: 0.0126,
        relative: 0.05,
      },
      {
        kind: "transient",
        label: "…and between the pulses the LED is off",
        window: { from: 0.755, to: 0.775, take: "min" },
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
    ],
  },
  {
    id: "arduino-melody",
    title: "Arduino: Melody (tone)",
    level: "beginner",
    topic: "Microcontroller",
    summary: "tone() plays the C major scale on a passive buzzer at pin 8.",
    learn:
      "tone(pin, frequency) makes a square wave of that frequency on any pin (Timer2 toggles it); a passive buzzer has no oscillator of its own, so it sounds at exactly that pitch. noTone(pin) stops it. An active buzzer would only beep at its own fixed tone.",
    tryThis: [
      "Press Run with your sound on (View ▸ Play buzzer sound): eight rising notes, C4 to C5, then a pause.",
      "Select BZ1: Sounds at shows the note's frequency — 262.6 Hz for C4, 440.1 Hz for A4 (the timer's nearest step to 262 and 440).",
      "Open the Code panel: Melody.ino is the sketch. Change the numbers in NOTES and press Upload to play your own tune.",
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "melody" } },
      { id: "r1", type: R, name: "R1", x: 1300, y: 100, props: { resistance: 100 } },
      { id: "bz1", type: "buzzer.passive", name: "BZ1", x: 2100, y: 0 },
      ground(1, 2400, 500),
      ground(2, -1000, 1000),
    ],
    wires: [
      ["A1.D8", "R1.1"],
      ["R1.2", "BZ1.+"],
      ["BZ1.-", "GND1.1", "hv"],
      ["A1.GND", "GND2.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "Melody.ino", content: MELODY_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "First note C4: tone(8, 262) plays 262.6 Hz (16 MHz / (2 × 128 × 238))",
        at: 0.2,
        part: "BZ1",
        readout: "pitch",
        expected: 16e6 / (2 * 128 * 238),
        relative: 0.005,
      },
      {
        kind: "transient",
        label: "In the 50 ms after noTone(8) the buzzer gets 0 V",
        at: 0.275,
        part: "BZ1",
        readout: "voltage",
        expected: 0,
        absolute: 1e-6,
      },
    ],
  },
  {
    id: "arduino-potentiometer",
    title: "Arduino: Potentiometer (analogRead)",
    level: "beginner",
    topic: "Microcontroller",
    summary:
      "analogRead turns a knob's voltage into a number; the LED and the serial tools follow.",
    learn:
      "analogRead(A0) compares the pin's voltage with the 5 V supply and returns 0 to 1023: value = V / 5 V × 1024, so one step is 4.88 mV. The meter on the same wire shows the voltage the Arduino reads.",
    tryThis: [
      "Press Run and select A1: A0 analogRead and A0 voltage; M1 shows the same voltage. Drag RV1's slider: all three follow.",
      "Open the Serial Plotter (Alt+0): value and mV as curves, live, while you move the slider.",
      "Set M1's Input resistance to 10M, like a real multimeter: half way the Arduino now reads 511 instead of 512, because the meter loads the potentiometer a little.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-uno",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "potentiometer" },
      },
      {
        id: "rv1",
        type: "resistor.potentiometer",
        name: "RV1",
        x: -2300, // room for its slider and the meter's display
        y: 0,
        // Slider up = more volts: end 2 (top) at 5 V, end 1 at GND.
        rotation: 90,
        flip: true,
        props: { resistance: 10_000, position: 0.5 },
      },
      {
        id: "m1",
        type: "instrument.multimeter",
        name: "M1",
        x: -1300,
        y: 200,
        rotation: 90,
        props: { mode: "voltage" },
      },
      { id: "r1", type: R, name: "R1", x: 1300, y: 200, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 500, rotation: 90 },
      ground(1, 2100, 900),
      ground(2, -700, 1000),
      ground(3, -2300, 500),
      ground(4, -1300, 700),
    ],
    wires: [
      ["A1.V5", "RV1.2", "hv"],
      ["RV1.w", "M1.+"],
      ["M1.+", "A1.A0"],
      ["RV1.1", "GND3.1"],
      ["M1.com", "GND4.1"],
      ["A1.D9", "R1.1"],
      ["R1.2", "LED1.a", "hv"],
      ["LED1.k", "GND1.1"],
      ["A1.GND", "GND2.1"],
    ],
    sketches: [
      { part: "a1", files: [{ name: "Potentiometer.ino", content: POTENTIOMETER_SKETCH }] },
    ],
    checks: [
      {
        kind: "transient",
        label: "Knob at 25 %: analogRead = 1024 / 4 = 256",
        set: { RV1: { position: 0.25 } },
        at: 0.1,
        part: "A1",
        readout: "analogRead_A0",
        expected: 256,
        absolute: 0,
      },
      {
        kind: "transient",
        label: "Knob at 80 %: ≈ 0.8 × 1024 = 819",
        set: { RV1: { position: 0.8 } },
        at: 0.1,
        part: "A1",
        readout: "analogRead_A0",
        expected: 819,
        absolute: 1,
      },
      {
        kind: "transient",
        label: "The meter reads the same 4 V (80 % of 5 V)",
        set: { RV1: { position: 0.8 } },
        at: 0.1,
        part: "M1",
        readout: "voltage",
        expected: 4,
        absolute: 0.005,
      },
    ],
  },
  {
    id: "arduino-night-light",
    title: "Arduino: Night light (LDR)",
    level: "beginner",
    topic: "Sensors",
    summary: "A light sensor on A0: the darker it gets, the brighter the LED.",
    learn:
      "The LDR's resistance falls as light grows; with R1 it makes a voltage that analogRead turns into a number. 255 - light / 4 turns that round, so darkness lights the LED. Sensor in, decision, output: the pattern of every robot.",
    tryThis: [
      "Press Run and drag LDR1's light slider: 100 lx (a room) leaves the LED faint, 1 lx (dusk) lights it up.",
      "Open the Serial Plotter (Alt+0): light and led move against each other.",
      "Open the Code panel and make it a switch: if (light < 300) digitalWrite(LED, HIGH); else digitalWrite(LED, LOW); then press Upload.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-uno",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "night-light" },
      },
      {
        id: "ldr1",
        type: "sensor.ldr",
        name: "LDR1",
        x: -1700,
        y: -1000, // room for its light slider above the 5 V wire
        props: { light: 100 },
      },
      {
        id: "r1",
        type: R,
        name: "R1",
        x: -1900,
        y: 400,
        rotation: 90,
        props: { resistance: 10_000 },
      },
      { id: "r2", type: R, name: "R2", x: 1300, y: 200, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 500, rotation: 90 },
      ground(1, 2100, 900),
      ground(2, -700, 1000),
      ground(3, -1900, 800),
    ],
    wires: [
      ["A1.V5", "LDR1.2", "hv"],
      ["LDR1.1", "R1.1"],
      ["A1.A0", [-1900, 0]],
      ["R1.2", "GND3.1"],
      ["A1.D9", "R2.1"],
      ["R2.2", "LED1.a", "hv"],
      ["LED1.k", "GND1.1"],
      ["A1.GND", "GND2.1"],
    ],
    sketches: [{ part: "a1", files: [{ name: "NightLight.ino", content: NIGHT_LIGHT_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "100 lx: LDR ≈ 2 kΩ, A0 ≈ 4.17 V, analogRead ≈ 853",
        at: 0.1,
        part: "A1",
        readout: "analogRead_A0",
        expected: 853,
        absolute: 1,
      },
      {
        kind: "transient",
        label: "1 lx: LDR ≈ 50 kΩ, A0 ≈ 0.83 V, analogRead ≈ 170",
        set: { LDR1: { light: 1 } },
        at: 0.1,
        part: "A1",
        readout: "analogRead_A0",
        expected: 170,
        absolute: 1,
      },
      {
        kind: "transient",
        label: "…and the LED gets 255 − 170 / 4 = 213",
        set: { LDR1: { light: 1 } },
        at: 0.1,
        part: "A1",
        readout: "analogWrite_D9",
        expected: 213,
        absolute: 1,
      },
    ],
  },
  {
    id: "arduino-servo",
    title: "Arduino: Servo and knob",
    level: "beginner",
    topic: "Microcontroller",
    summary: "Turn a knob and a servo motor turns to the same angle, 0° to 180°.",
    learn:
      "A servo listens to the length of a pulse that comes 50 times a second: 544 µs means 0°, 2400 µs means 180°, and lengths between mean angles between. The Servo library makes the pulses; you write servo.write(angle).",
    tryThis: [
      "Press Run and drag RV1's slider: the servo's arm follows. Select M1: it shows its angle and the length of the pulse.",
      "Open the Code panel and press Upload: now the sketch with Arduino's Servo library does the same.",
      "Select M1 while the arm turns: it draws about 160 mA, and only 6 mA when it stands still. That is why big servos need their own supply.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-uno",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "servo-knob" },
      },
      {
        id: "rv1",
        type: "resistor.potentiometer",
        name: "RV1",
        x: -1900,
        y: 0,
        // Slider up = more volts: end 2 (top) at 5 V, end 1 at GND.
        rotation: 90,
        flip: true,
        props: { resistance: 10_000, position: 0.25 },
      },
      { id: "m1", type: "motor.servo", name: "M1", x: 1800, y: 300 },
      ground(1, 1300, 900),
      ground(2, -700, 1000),
      ground(3, -1900, 500),
    ],
    wires: [
      ["A1.V5", "RV1.2", "hv"],
      ["RV1.w", "A1.A0"],
      ["RV1.1", "GND3.1"],
      ["A1.D9", "M1.sig"],
      [
        "M1.vcc",
        "A1.V5",
        [
          [1200, 300],
          [1200, -1100],
          [-900, -1100],
          [-900, -300],
        ],
      ],
      ["M1.gnd", "GND1.1", "hv"],
      ["A1.GND", "GND2.1"],
    ],
    sketches: [{ part: "a1", files: [{ name: "ServoKnob.ino", content: SERVO_KNOB_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "Knob at 25 %: a pulse of 544 + 256 / 1023 · 1856 = 1008 µs",
        at: 0.4,
        part: "M1",
        readout: "pulse",
        expected: 1008.5e-6,
        absolute: 1.5e-6,
      },
      {
        kind: "transient",
        label: "The arm stands at 256 / 1023 · 180° = 45°",
        at: 0.4,
        part: "M1",
        readout: "angle",
        expected: Math.PI / 4,
        absolute: 0.005,
      },
    ],
  },
  {
    id: "arduino-lcd",
    title: "Arduino: LCD text (I2C)",
    level: "beginner",
    topic: "Microcontroller",
    summary: "An Arduino writes two lines of text on a 16×2 display with only two signal wires.",
    learn:
      "The display draws the letters itself: the Arduino sends one byte for each character. A small chip on its back (the I2C backpack, address 0x27) turns the two I2C wires into the display's own six.",
    tryThis: [
      "Press Run: DS1 greets you and counts the seconds.",
      "Open the Code panel and press Upload: the LiquidCrystal_I2C library writes the same text. Change the words inside lcd.print (up to 16 letters) and upload again.",
      "Stop, set DS1's I2C address to 0x3F and press Run: the display stays empty, and the Console says who is called and who is there.",
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "lcd" } },
      { id: "ds1", type: "display.lcd-1602-i2c", name: "DS1", x: -1900, y: 400 },
      ground(1, -1000, -100),
      ground(2, -800, 1000),
    ],
    wires: [
      [
        "DS1.gnd",
        "GND1.1",
        [
          [-1100, 200],
          [-1100, -100],
        ],
      ],
      [
        "DS1.vcc",
        "A1.V5",
        [
          [-900, 300],
          [-900, -300],
        ],
      ],
      [
        "DS1.scl",
        "A1.A5",
        [
          [-1000, 400],
          [-1000, 600],
          [-800, 600],
          [-800, 500],
        ],
      ],
      [
        "DS1.sda",
        "A1.A4",
        [
          [-900, 500],
          [-900, 400],
        ],
      ],
      ["A1.GND", "GND2.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "LcdText.ino", content: LCD_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "The display draws 1.5 mA and 20 mA for its backlight",
        at: 0.3,
        part: "DS1",
        readout: "current",
        expected: 21.5e-3,
        relative: 0.02,
      },
      {
        kind: "transient",
        label: "Bus clock: 16 MHz / (16 + 2 · 72) = 100 kHz",
        at: 0.3,
        part: "A1",
        readout: "i2c_frequency",
        expected: 100_000,
      },
    ],
  },
  {
    id: "rc-charging",
    title: "RC charging",
    level: "intermediate",
    topic: "Capacitors",
    summary: "Press Run: the capacitor charges to 63 % in one time constant, τ = R·C.",
    learn:
      "A capacitor charges through a resistor along an exponential: V = Vs · (1 − e^(−t/RC)). With 1 kΩ and 1 µF, τ = 1 ms.",
    tryThis: [
      "Press Run and watch C1's voltage climb: 3.16 V at 1 ms, 4.97 V at 5 ms.",
      "Make C1 10 µF: it charges ten times more slowly.",
      "Add an oscilloscope on C1 to see the curve.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 5 } },
      { id: "r1", type: R, name: "R1", x: -300, y: -400, props: { resistance: 1000 } },
      {
        id: "c1",
        type: "capacitor",
        name: "C1",
        x: 300,
        y: 0,
        rotation: 90,
        props: { capacitance: 1e-6 },
      },
      ground(1, -800, 500),
      ground(2, 300, 500),
    ],
    wires: [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "C1.1"],
      ["C1.2", "GND2.1"],
      ["V1.-", "GND1.1"],
    ],
    checks: [
      {
        kind: "transient",
        label: "At t = τ = 1 ms: 5 V · (1 − 1/e) = 3.161 V",
        at: 0.001,
        part: "C1",
        readout: "voltage",
        expected: 5 * (1 - Math.exp(-1)),
        relative: 0.005,
      },
      {
        kind: "transient",
        label: "At t = 5τ: 5 V · (1 − e⁻⁵) = 4.966 V",
        at: 0.005,
        part: "C1",
        readout: "voltage",
        expected: 5 * (1 - Math.exp(-5)),
        relative: 0.005,
      },
    ],
  },
  {
    id: "rc-low-pass",
    title: "RC low-pass filter",
    level: "intermediate",
    topic: "Filters",
    summary: "1 kΩ and 100 nF pass low frequencies; the corner is at 1.59 kHz.",
    learn:
      "An RC filter's corner frequency is f = 1 / (2π·R·C). There the output is −3 dB (0.707×) and 45° behind; above it, it falls 20 dB for every ×10 in frequency.",
    tryThis: [
      "Open Analysis ▸ AC · Bode, Input V1, From 10 Hz To 100 kHz, Run: −3 dB at 1.59 kHz.",
      "Make C1 10 nF: the corner moves up to 15.9 kHz.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 1 } },
      { id: "r1", type: R, name: "R1", x: -300, y: -400, props: { resistance: 1000 } },
      {
        id: "c1",
        type: "capacitor",
        name: "C1",
        x: 300,
        y: 0,
        rotation: 90,
        props: { capacitance: 100e-9 },
      },
      ground(1, -800, 500),
      ground(2, 300, 500),
    ],
    wires: [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "C1.1"],
      ["C1.2", "GND2.1"],
      ["V1.-", "GND1.1"],
    ],
    labels: [{ id: "l1", name: "OUT", x: 100, y: -400 }],
    checks: [
      {
        kind: "ac",
        label: "At 1 / (2π · 1 kΩ · 100 nF) = 1.592 kHz: −3.01 dB",
        input: "V1",
        net: "OUT",
        frequency: 1 / (2 * Math.PI * 1000 * 100e-9),
        quantity: "gain-db",
        expected: -10 * Math.log10(2),
        absolute: 0.02,
      },
      {
        kind: "ac",
        label: "…and −45°",
        input: "V1",
        net: "OUT",
        frequency: 1 / (2 * Math.PI * 1000 * 100e-9),
        quantity: "phase-deg",
        expected: -45,
        absolute: 0.2,
      },
      {
        kind: "ac",
        label: "At 15.9 kHz (×10): about −20 dB",
        input: "V1",
        net: "OUT",
        frequency: 10 / (2 * Math.PI * 1000 * 100e-9),
        quantity: "gain-db",
        expected: -10 * Math.log10(101),
        absolute: 0.02,
      },
    ],
  },
  {
    id: "half-wave-rectifier",
    title: "Half-wave rectifier",
    level: "intermediate",
    topic: "Power",
    summary: "A diode and a capacitor turn a 50 Hz sine into a smoothed DC.",
    learn:
      "The diode lets only the positive half through; the capacitor holds the peak (10 V minus one diode drop) and sags a little between peaks: the ripple ≈ I / (f·C).",
    tryThis: [
      "Press Run and put an oscilloscope on XFG1.+ and on C1 to see the sine and the smoothed DC.",
      "Make C1 470 µF: the ripple shrinks to about 0.4 V.",
      "Delete C1: the output becomes bare half-sine bumps.",
    ],
    parts: [
      {
        id: "xfg1",
        type: "source.function-generator",
        name: "XFG1",
        x: -800,
        y: 0,
        props: { waveform: "sine", frequency: 50, amplitude: 10, offset: 0 },
      },
      { id: "d1", type: "diode.1n4007", name: "D1", x: -300, y: -400 },
      {
        id: "c1",
        type: "capacitor",
        name: "C1",
        x: 300,
        y: 0,
        rotation: 90,
        props: { capacitance: 100e-6 },
      },
      { id: "rl", type: R, name: "RL", x: 1100, y: 0, rotation: 90, props: { resistance: 1000 } },
      ground(1, -800, 500),
      ground(2, 300, 500),
      ground(3, 1100, 500),
    ],
    wires: [
      ["XFG1.+", "D1.a", "vh"],
      ["D1.k", "C1.1"],
      ["C1.1", "RL.1"],
      ["C1.2", "GND2.1"],
      ["RL.2", "GND3.1"],
      ["XFG1.-", "GND1.1"],
    ],
    labels: [{ id: "l1", name: "OUT", x: 100, y: -400 }],
    checks: [
      {
        kind: "transient",
        label: "Peak ≈ 10 V − one diode drop (≈ 0.8 V) ≈ 9.2 V",
        window: { from: 0.18, to: 0.2, take: "max" },
        net: "OUT",
        expected: 9.2,
        absolute: 0.25,
      },
      {
        kind: "transient",
        label: "Valley ≈ peak − I/(f·C) = 9.2 − 9.2 mA / (50 Hz · 100 µF) ≈ 7.5 V",
        window: { from: 0.18, to: 0.2, take: "min" },
        net: "OUT",
        expected: 7.5,
        absolute: 0.35,
      },
    ],
  },
  {
    id: "zener-regulator",
    title: "Zener regulator",
    level: "intermediate",
    topic: "Power",
    summary: "A 5.1 V Zener holds the output steady from a 12 V supply.",
    learn:
      "Reverse-biased past its breakdown, a Zener keeps a nearly constant voltage; the series resistor takes the rest.",
    tryThis: [
      "Change V1 to 9 V or 15 V: OUT stays near 5.1 V.",
      "Make RL 100 Ω: too much load, and OUT falls below 5.1 V (the Zener drops out).",
      "Analysis ▸ DC sweep of V1 from 0 to 15 V shows where regulation starts.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 12 } },
      { id: "r1", type: R, name: "R1", x: -300, y: -400, props: { resistance: 470 } },
      {
        id: "dz1",
        type: "diode.zener",
        name: "DZ1",
        x: 300,
        y: 0,
        rotation: 270,
        props: { zenerVoltage: 5.1 },
      },
      { id: "rl", type: R, name: "RL", x: 1100, y: 0, rotation: 90, props: { resistance: 1000 } },
      ground(1, -800, 500),
      ground(2, 300, 500),
      ground(3, 1100, 500),
    ],
    wires: [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "DZ1.k"],
      ["RL.1", [300, -400], "vh"],
      ["DZ1.a", "GND2.1"],
      ["RL.2", "GND3.1"],
      ["V1.-", "GND1.1"],
    ],
    labels: [{ id: "l1", name: "OUT", x: 100, y: -400 }],
    checks: [
      {
        kind: "dc",
        label: "OUT held near the Zener voltage, 5.1 V",
        net: "OUT",
        expected: 5.1,
        absolute: 0.12,
      },
      {
        kind: "dc",
        label: "Still near 5.1 V from 15 V",
        set: { V1: { voltage: 15 } },
        net: "OUT",
        expected: 5.1,
        absolute: 0.15,
      },
    ],
  },
  {
    id: "transistor-switch",
    title: "Transistor switch",
    level: "intermediate",
    topic: "Transistors",
    summary: "A small base current through SW1 switches a larger LED current.",
    learn:
      "A BJT used as a switch: about 0.43 mA into the base saturates it (Vce < 0.2 V), so the collector can carry about 9 mA for the LED.",
    tryThis: [
      "Click SW1 to open it: no base current, so the LED goes off.",
      "Make RB 1 MΩ: the base current is too small to saturate Q1 and the LED dims.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -1200, y: 200, props: { voltage: 5 } },
      { id: "led1", type: "led", name: "LED1", x: -300, y: -300 },
      { id: "r1", type: R, name: "R1", x: 300, y: -300, props: { resistance: 330 } },
      {
        id: "sw1",
        type: "switch.spst",
        name: "SW1",
        x: -700,
        y: 100,
        rotation: 90,
        props: { closed: true },
      },
      { id: "rb", type: R, name: "RB", x: -400, y: 400, props: { resistance: 10_000 } },
      { id: "q1", type: "transistor.2n3904", name: "Q1", x: 100, y: 400 },
      ground(1, -1200, 800),
      ground(2, 200, 800),
    ],
    wires: [
      ["V1.+", "LED1.a", "vh"],
      ["LED1.k", "R1.1"],
      [
        "R1.2",
        "Q1.c",
        [
          [700, -300],
          [700, 200],
        ],
      ],
      ["SW1.1", [-700, -300]],
      ["SW1.2", "RB.1", "vh"],
      ["RB.2", "Q1.b"],
      ["V1.-", "GND1.1"],
      ["Q1.e", "GND2.1"],
    ],
    checks: [
      {
        kind: "dc",
        label: "Base current ≈ (5 − 0.7) V / 10 kΩ ≈ 0.43 mA",
        part: "Q1",
        readout: "ib",
        expected: 0.00043,
        relative: 0.06,
      },
      {
        kind: "dc",
        label: "Saturated: LED current ≈ (5 − 1.9 − 0.1) V / 330 Ω ≈ 9.1 mA",
        part: "LED1",
        readout: "current",
        expected: 0.0091,
        relative: 0.08,
      },
      {
        kind: "dc",
        label: "SW1 open: the LED is off",
        set: { SW1: { closed: false } },
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
    ],
  },
  {
    id: "regulator-5v",
    title: "5 V regulator",
    level: "intermediate",
    topic: "Power",
    summary: "A 7805 turns a 9 V battery into a steady 5 V rail.",
    learn:
      "A linear regulator holds its output at 5 V whatever the input (above about 7 V) and the load; the difference is burnt as heat: (9 − 5) V × 50 mA = 0.2 W.",
    tryThis: [
      "Make RL 50 Ω: 100 mA, and the 7805 still gives 5.0 V.",
      "Change BT1's voltage to 6 V: below the 2 V dropout, the rail sags and U1 warns.",
    ],
    parts: [
      { id: "bt1", type: "source.battery", name: "BT1", x: -1000, y: 0 },
      { id: "u1", type: "regulator.7805", name: "U1", x: -300, y: -200 },
      { id: "rl", type: R, name: "RL", x: 400, y: 0, rotation: 90, props: { resistance: 100 } },
      ground(1, -300, 400),
    ],
    wires: [
      ["BT1.+", "U1.in"],
      ["U1.out", "RL.1"],
      ["BT1.-", "GND1.1", "vh"],
      ["U1.gnd", "GND1.1"],
      ["RL.2", [400, 400]],
      ["GND1.1", [400, 400]],
    ],
    labels: [{ id: "l1", name: "5V", x: 200, y: -200 }],
    checks: [
      {
        kind: "dc",
        label: "Output 5.0 V",
        net: "5V",
        expected: 5,
        absolute: 0.1,
      },
      {
        kind: "dc",
        label: "Load current 5 V / 100 Ω = 50 mA",
        part: "RL",
        readout: "current",
        expected: 0.05,
        relative: 0.02,
      },
    ],
  },
  {
    id: "arduino-button",
    title: "Arduino: button and LED",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "An Arduino reads a push button and lights an LED while you hold it.",
    learn:
      "A program reads an input pin (INPUT_PULLUP: HIGH until the button joins it to GND) and drives an output pin through a resistor to an LED.",
    tryThis: [
      "Press Run, then press and hold SW1: D2 drops to 0 V, the program sees LOW and D13 lights LED1 with about 12.6 mA.",
      "Select A1 and choose Program ▸ Blink (built-in): the LED blinks and the button does nothing.",
      "Make R1 100 Ω and hold the button: D13 gives 23.6 mA, above the 20 mA a pin should carry for long, and the Console warns.",
      "Open the Code panel: Button.ino is the sketch that does the same as the built-in program. Press Upload to compile it and run it instead (Program changes to Sketch).",
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "button" } },
      { id: "sw1", type: "switch.push-button", name: "SW1", x: 1300, y: -500 },
      { id: "r1", type: R, name: "R1", x: 1300, y: 600, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 900, rotation: 90 },
      ground(1, 1900, -200),
      ground(2, 2100, 1300),
      ground(3, -1000, 1000),
    ],
    wires: [
      ["A1.D2", "SW1.1"],
      ["SW1.2", "GND1.1", "hv"],
      ["A1.D13", "R1.1"],
      ["R1.2", "LED1.a", "hv"],
      ["LED1.k", "GND2.1"],
      ["A1.GND", "GND3.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "Button.ino", content: BUTTON_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "Released: the 35 kΩ pull-up holds D2 at 5 V (HIGH)",
        at: 0.05,
        part: "A1",
        readout: "v_D2",
        expected: 5,
        absolute: 0.01,
      },
      {
        kind: "transient",
        label: "Released: the program keeps D13 LOW, the LED is off",
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "Pressed: D2 is joined to GND (LOW)",
        set: { SW1: { pressed: true } },
        at: 0.05,
        part: "A1",
        readout: "v_D2",
        expected: 0,
        absolute: 0.01,
      },
      {
        kind: "transient",
        label: "Pressed: I ≈ (5 V − 2 V) / (220 Ω + 25 Ω inside the pin) ≈ 12.6 mA",
        set: { SW1: { pressed: true } },
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0.0126,
        relative: 0.05,
      },
    ],
  },
  {
    id: "arduino-interrupt",
    title: "Arduino: Button interrupt (debounce)",
    level: "intermediate",
    topic: "Microcontroller",
    summary:
      "attachInterrupt counts button presses, ignores the contact's bounce and times each one.",
    learn:
      "An interrupt stops the program for a moment and runs a function as soon as a pin changes, so no press is missed whatever loop() is doing. A real contact bounces for a few milliseconds; SW1 is set to 5 ms. Only a change after 20 ms of quiet counts as a press: that is debouncing.",
    tryThis: [
      "Press Run, open the Serial Monitor (Alt+9) and press SW1: every press toggles LED1 and prints one line. changes grows by 7 at each press and by 7 more when you let go: the bounces.",
      "Open the Code panel, change QUIET_US to 0 and press Upload: one press now counts several times, and letting go counts too.",
      "Put QUIET_US back to 20000, select SW1 and set Contact bounce to 0: an ideal button, changes grows by 1.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-uno",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "button-interrupt" },
      },
      {
        id: "sw1",
        type: "switch.push-button",
        name: "SW1",
        x: 1300,
        y: -500,
        props: { bounce: 0.005 },
      },
      { id: "r1", type: R, name: "R1", x: 1300, y: 600, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 900, rotation: 90 },
      ground(1, 1900, -200),
      ground(2, 2100, 1300),
      ground(3, -1000, 1000),
    ],
    wires: [
      ["A1.D2", "SW1.1"],
      ["SW1.2", "GND1.1", "hv"],
      ["A1.D13", "R1.1"],
      ["R1.2", "LED1.a", "hv"],
      ["LED1.k", "GND2.1"],
      ["A1.GND", "GND3.1", "hv"],
    ],
    sketches: [
      { part: "a1", files: [{ name: "ButtonInterrupt.ino", content: BUTTON_INTERRUPT_SKETCH }] },
    ],
    checks: [
      {
        kind: "transient",
        label: "Not pressed: the pull-up holds D2 at 5 V",
        at: 0.05,
        part: "A1",
        readout: "v_D2",
        expected: 5,
        absolute: 0.01,
      },
      {
        kind: "transient",
        label: "Not pressed: no interrupt, the LED stays off",
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
    ],
  },
  {
    id: "arduino-motor-pwm",
    title: "Arduino: Motor speed (PWM)",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "analogWrite on pin 9 sets a DC motor's speed through a MOSFET.",
    learn:
      "A pin cannot power a motor (≈ 20 mA): it switches a MOSFET, and the MOSFET switches the motor's own 6 V supply 490 times a second. The motor's inertia averages the pulses, so its speed follows the duty — above a dead zone, where the duty is too small to turn the load. The diode across the motor (flyback) carries the coil's current when the MOSFET turns off; without it that current would make a voltage spike.",
    tryThis: [
      "Press Run: M1 speeds up and slows down with the duty, a round every 3 s of circuit time (the status bar's Speed shows that the simulation runs slower than real time here: every PWM edge is solved through the motor's coil and the diode).",
      "Select A1: D9 PWM duty shows the duty; select M1: its speed follows it about 20 ms behind (the motor's inertia).",
      "Set M1's shaft load to 0 %: the free motor runs near full speed at almost any duty — it hardly needs current, so short pulses keep it going.",
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "fade" } },
      { id: "r1", type: R, name: "R1", x: 1300, y: 200, props: { resistance: 220 } },
      { id: "q1", type: "mosfet.2n7000", name: "Q1", x: 1900, y: 200 },
      {
        id: "m1",
        type: "motor.dc",
        name: "M1",
        x: 2000,
        y: -800, // room below for the shaft-load slider, clear of Q1
        // A small gear motor a 2N7000 can switch: 180 mA stalled, 30 mA free; a light load.
        props: { stallCurrent: 0.18, noLoadCurrent: 0.03, load: 0.1 },
      },
      { id: "d1", type: "diode.1n4007", name: "D1", x: 2700, y: -800, rotation: 270 },
      { id: "v1", type: "source.dc-voltage", name: "V1", x: 3400, y: -800, props: { voltage: 6 } },
      ground(1, 2000, 600),
      ground(2, -1000, 1000),
      ground(3, 3400, -400),
    ],
    wires: [
      ["A1.D9", "R1.1"],
      ["R1.2", "Q1.g"],
      ["M1.-", "Q1.d"],
      ["Q1.s", "GND1.1"],
      ["V1.+", "D1.k"],
      ["D1.k", "M1.+"],
      ["D1.a", "M1.-"],
      ["V1.-", "GND3.1"],
      ["A1.GND", "GND2.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "MotorSpeed.ino", content: MOTOR_SPEED_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "First 30 ms: analogWrite(9, 0), the motor stands still",
        at: 0.025,
        part: "M1",
        readout: "speed",
        expected: 0,
        absolute: 1e-3,
      },
      {
        kind: "transient",
        label:
          "At duty 125/255 (49 %) the loaded motor turns at ≈ 5180 rpm, about 58 % of full speed",
        at: 0.77,
        part: "M1",
        readout: "speed",
        expected: (5180 * 2 * Math.PI) / 60,
        relative: 0.03,
      },
    ],
  },
  {
    id: "arduino-oled",
    title: "Arduino: OLED text (I2C)",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "An Arduino writes text on an SSD1306 OLED over two wires, SDA and SCL.",
    learn:
      "On an I2C bus every device has an address. The Arduino (the master) calls 0x3C, the display acknowledges, and then takes commands and pixels byte by byte: 8 pixels a byte, 400,000 bits a second. Many devices can share the same two wires.",
    tryThis: [
      "Press Run: DS1 shows a greeting and counts the seconds. Select DS1: its supply current grows with the pixels that are lit.",
      "Stop, set DS1's I2C address to 0x3D and press Run: the screen stays dark, and the Console says who is called and who is there.",
      'Open the Code panel, change "Hello from RoboSim" to your own words (up to 19 letters) and press Upload.',
    ],
    parts: [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program: "oled" } },
      { id: "ds1", type: "display.oled-ssd1306", name: "DS1", x: -1800, y: 400 },
      ground(1, -1000, -100),
      ground(2, -800, 1000),
    ],
    wires: [
      [
        "DS1.gnd",
        "GND1.1",
        [
          [-1100, 200],
          [-1100, -100],
        ],
      ],
      [
        "DS1.vcc",
        "A1.V5",
        [
          [-900, 300],
          [-900, -300],
        ],
      ],
      [
        "DS1.scl",
        "A1.A5",
        [
          [-1000, 400],
          [-1000, 600],
          [-800, 600],
          [-800, 500],
        ],
      ],
      [
        "DS1.sda",
        "A1.A4",
        [
          [-900, 500],
          [-900, 400],
        ],
      ],
      ["A1.GND", "GND2.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "OledText.ino", content: OLED_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "The text is there: 327 pixels lit (greeting, Seconds: 0)",
        at: 0.2,
        part: "DS1",
        readout: "pixels",
        expected: 327,
      },
      {
        kind: "transient",
        label: "Bus clock: 16 MHz / (16 + 2 · 12) = 400 kHz",
        at: 0.2,
        part: "A1",
        readout: "i2c_frequency",
        expected: 400_000,
      },
    ],
  },
  {
    id: "arduino-oled-spi",
    title: "Arduino: OLED with a library (SPI)",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "The same OLED on SPI, and a sketch that draws with Adafruit's display library.",
    learn:
      "SPI has one wire for the clock and one for the data, and a chip-select wire (CS) for each device instead of an address. It is 20 times faster than I2C here: 8 million bits a second. A library hides the display's commands: you write print(), it sends the bytes.",
    tryThis: [
      "Press Run: the built-in program shows the text. Select A1: the SPI clock is 8 MHz.",
      "Open the Code panel and press Upload: now Adafruit's library draws it. Add display.drawCircle(100, 50, 10, SSD1306_WHITE); above display.display(); and upload again.",
      "Delete the wire at CS and press Run: the screen stays dark, and the Console says why.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-uno",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "oled-spi" },
      },
      { id: "ds1", type: "display.oled-ssd1306-spi", name: "DS1", x: 2100, y: 300 },
      ground(1, 1400, 1000),
      ground(2, -800, 1000),
    ],
    wires: [
      [
        "DS1.vcc",
        "A1.V5",
        [
          [1300, 0],
          [1300, -1100],
          [-900, -1100],
          [-900, -300],
        ],
      ],
      ["A1.D8", "DS1.res"],
      ["A1.D9", "DS1.dc"],
      ["A1.D10", "DS1.cs"],
      ["A1.D11", "DS1.mosi"],
      [
        "A1.D13",
        "DS1.clk",
        [
          [1000, 600],
          [1000, 500],
        ],
      ],
      ["DS1.gnd", "GND1.1", "hv"],
      ["A1.GND", "GND2.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "OledLibrary.ino", content: OLED_LIBRARY_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "The text is there: 327 pixels lit (greeting, Seconds: 0)",
        at: 0.2,
        part: "DS1",
        readout: "pixels",
        expected: 327,
      },
      {
        kind: "transient",
        label: "SPI clock: 16 MHz / 2 = 8 MHz",
        at: 0.2,
        part: "A1",
        readout: "spi_frequency",
        expected: 8_000_000,
      },
    ],
  },
  {
    id: "arduino-nano",
    title: "Arduino Nano: button and LED",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "The Uno's button sketch on a Nano, a small board that plugs into the breadboard.",
    learn:
      "The Nano has the same chip as the Uno (ATmega328P), so the same program runs on it unchanged. It has two more analog pins, A6 and A7, which only analogRead can use.",
    tryThis: [
      "Press Run, then press and hold SW1: LED1 lights with about 12.6 mA, exactly as on the Uno.",
      "Open the Breadboard tab: the Nano sits across the middle channel, and each of its pins has its own column of holes.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-nano",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "button" },
        board: { x: 500, y: 1200, rotation: 0 },
      },
      { id: "sw1", type: "switch.push-button", name: "SW1", x: 1200, y: -500 },
      { id: "r1", type: R, name: "R1", x: 1200, y: 600, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 1900, y: 600 },
      ground(1, 1800, -200),
      ground(2, 2300, 800),
      ground(3, -900, 800),
    ],
    wires: [
      ["A1.D2", "SW1.1"],
      ["SW1.2", "GND1.1", "hv"],
      ["A1.D13", "R1.1"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1", "hv"],
      ["A1.GND", "GND3.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "Button.ino", content: BUTTON_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "Released: the pull-up holds D2 at 5 V, the LED is off",
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "Pressed: the same 12.6 mA as on the Uno",
        set: { SW1: { pressed: true } },
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0.0126,
        relative: 0.05,
      },
    ],
  },
  {
    id: "arduino-mega",
    title: "Arduino Mega 2560: button and LED",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "The Uno's button sketch on a Mega 2560, with 54 digital and 16 analog pins.",
    learn:
      "The Mega's chip (ATmega2560) has more of everything: 256 KB of program memory, 8 KB of RAM, 15 PWM pins and 4 serial ports. Pins 0 to 13 do what they do on the Uno, so a sketch that names its pins by number runs unchanged; I2C moves to 20 and 21, SPI to 50, 51 and 52.",
    tryThis: [
      "Press Run, then press and hold SW1: LED1 lights with about 12.6 mA, exactly as on the Uno.",
      "Select A1 and choose Program ▸ Serial echo: the Mega greets you in the Serial Monitor (Alt+9) and sends back what you type.",
    ],
    parts: [
      {
        id: "a1",
        type: "board.arduino-mega-2560",
        name: "A1",
        x: 0,
        y: 0,
        props: { program: "button" },
      },
      { id: "sw1", type: "switch.push-button", name: "SW1", x: 2500, y: -500 },
      { id: "r1", type: R, name: "R1", x: 2500, y: 600, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 3200, y: 600 },
      ground(1, 3100, -200),
      ground(2, 3600, 800),
      ground(3, -2200, 800),
    ],
    wires: [
      ["A1.D2", "SW1.1"],
      ["SW1.2", "GND1.1", "hv"],
      ["A1.D13", "R1.1"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1", "hv"],
      ["A1.GND", "GND3.1", "hv"],
    ],
    sketches: [{ part: "a1", files: [{ name: "Button.ino", content: BUTTON_SKETCH }] }],
    checks: [
      {
        kind: "transient",
        label: "Released: the pull-up holds D2 at 5 V, the LED is off",
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "Pressed: the same 12.6 mA as on the Uno",
        set: { SW1: { pressed: true } },
        at: 0.05,
        part: "LED1",
        readout: "current",
        expected: 0.0126,
        relative: 0.05,
      },
    ],
  },
  ...PICO_EXAMPLES,
  ...ESP32_EXAMPLES,
  {
    id: "non-inverting-amplifier",
    title: "Non-inverting amplifier",
    level: "advanced",
    topic: "Op-amps",
    summary: "An LM358 multiplies 0.5 V by 1 + RF / RG = 11.",
    learn:
      "Negative feedback makes the op-amp hold its two inputs equal, so the gain is set by two resistors alone: 1 + 100 k / 10 k = 11.",
    tryThis: [
      "Change V2 to 0.8 V: OUT = 8.8 V.",
      "Change V2 to 1.2 V: 13.2 V is above what a 12 V LM358 can give, so OUT clips near 10.5 V.",
    ],
    parts: [
      { id: "v2", type: V, name: "V2", x: -1200, y: 600, props: { voltage: 0.5 } },
      { id: "u1", type: "opamp.lm358", name: "U1", x: 0, y: 0 },
      { id: "rf", type: R, name: "RF", x: 0, y: -500, props: { resistance: 100_000 } },
      {
        id: "rg",
        type: R,
        name: "RG",
        x: -700,
        y: 500,
        rotation: 90,
        props: { resistance: 10_000 },
      },
      { id: "v1", type: V, name: "V1", x: 900, y: 0, props: { voltage: 12 } },
      ground(1, -1200, 900),
      ground(2, -700, 900),
      ground(3, 0, 500),
      ground(4, 900, 400),
    ],
    wires: [
      ["V2.+", "U1.+", "vh"],
      [
        "U1.-",
        "RF.1",
        [
          [-700, -100],
          [-700, -500],
        ],
      ],
      [
        "RF.2",
        "U1.out",
        [
          [400, -500],
          [400, 0],
        ],
      ],
      ["RG.1", [-700, -100], "vh"],
      ["RG.2", "GND2.1"],
      ["V2.-", "GND1.1"],
      ["U1.v-", "GND3.1"],
      ["U1.v+", [0, -300]],
      ["V1.+", [900, -400]],
      ["V1.-", "GND4.1"],
    ],
    labels: [
      { id: "l1", name: "OUT", x: 400, y: -400 },
      { id: "l2", name: "VCC", x: 0, y: -300 },
      { id: "l3", name: "VCC", x: 900, y: -400 },
    ],
    checks: [
      {
        kind: "dc",
        label: "OUT = 0.5 V × 11 = 5.5 V",
        net: "OUT",
        expected: 5.5,
        relative: 0.005,
      },
      {
        kind: "dc",
        label: "V2 = 0.8 V: OUT = 8.8 V",
        set: { V2: { voltage: 0.8 } },
        net: "OUT",
        expected: 8.8,
        relative: 0.005,
      },
      {
        kind: "dc",
        label: "V2 = 1.2 V: 13.2 V is out of reach, so OUT clips about 1.5 V below the 12 V supply",
        set: { V2: { voltage: 1.2 } },
        net: "OUT",
        expected: 10.5,
        absolute: 0.3,
      },
    ],
  },
  {
    id: "active-low-pass",
    title: "Active low-pass filter",
    level: "advanced",
    topic: "Filters",
    summary: "An inverting op-amp stage with gain 10 and a corner at 1.59 kHz.",
    learn:
      "With a capacitor across the feedback resistor, the gain is −RF/RIN = −10 (20 dB) at low frequencies and falls above f = 1 / (2π·RF·CF) = 1.59 kHz.",
    tryThis: [
      "Analysis ▸ AC · Bode, Input V1, 10 Hz to 100 kHz: flat 20 dB, then −3 dB (17 dB) at 1.59 kHz.",
      "Make CF 10 nF: the corner moves down to 159 Hz.",
      "Make RIN 1 kΩ: the gain rises to 100 (40 dB) with the same corner.",
    ],
    parts: [
      { id: "v1", type: V, name: "V1", x: -1200, y: 100, props: { voltage: 0.1 } },
      { id: "rin", type: R, name: "RIN", x: -700, y: -100, props: { resistance: 10_000 } },
      { id: "u1", type: "opamp.ideal", name: "U1", x: 0, y: 0 },
      { id: "rf", type: R, name: "RF", x: 0, y: -500, props: { resistance: 100_000 } },
      { id: "cf", type: "capacitor", name: "CF", x: 0, y: -900, props: { capacitance: 1e-9 } },
      ground(1, -1200, 500),
      ground(2, -300, 400),
    ],
    wires: [
      ["V1.+", "RIN.1"],
      ["RIN.2", "U1.-"],
      ["RF.1", [-400, -100], [[-400, -500]]],
      ["CF.1", "RF.1"],
      ["CF.2", "RF.2"],
      [
        "RF.2",
        "U1.out",
        [
          [400, -500],
          [400, 0],
        ],
      ],
      ["U1.+", "GND2.1"],
      ["V1.-", "GND1.1"],
    ],
    labels: [{ id: "l1", name: "OUT", x: 400, y: -400 }],
    checks: [
      {
        kind: "dc",
        label: "DC: OUT = −0.1 V × 10 = −1 V (inverting)",
        net: "OUT",
        expected: -1,
        relative: 0.001,
      },
      {
        kind: "ac",
        label: "Pass band (10 Hz): 20·log₁₀(10) = 20 dB",
        input: "V1",
        net: "OUT",
        frequency: 10,
        quantity: "gain-db",
        expected: 20,
        absolute: 0.02,
      },
      {
        kind: "ac",
        label: "Corner 1 / (2π · 100 kΩ · 1 nF) = 1.592 kHz: 20 − 3.01 = 16.99 dB",
        input: "V1",
        net: "OUT",
        frequency: 1 / (2 * Math.PI * 100_000 * 1e-9),
        quantity: "gain-db",
        expected: 20 - 10 * Math.log10(2),
        absolute: 0.02,
      },
      {
        kind: "ac",
        label: "…and the phase is 180° − 45° = 135°",
        input: "V1",
        net: "OUT",
        frequency: 1 / (2 * Math.PI * 100_000 * 1e-9),
        quantity: "phase-deg",
        expected: 135,
        absolute: 0.3,
      },
    ],
  },
];

/** All of them, from beginner to advanced; the typed ones without a built-in program close each group. */
export const EXAMPLES: readonly ExampleSpec[] = EXAMPLE_LEVELS.flatMap((level) =>
  [...OTHERS, ...SKETCH_EXAMPLES, ...blockExamples(OTHERS)].filter(
    (example) => example.level === level,
  ),
);

/** The notes an example opens with (ADR 026 §6): what it shows and what to try. */
export function exampleNotes(example: ExampleSpec): string {
  return [
    `${example.title} — ${example.summary}`,
    "",
    `What it shows: ${example.learn}`,
    "",
    "Try this:",
    ...example.tryThis.map((line) => `• ${line}`),
  ].join("\n");
}

/** The example as a project, with its notes. `id` defaults to `example-<slug>`. */
export function exampleProject(
  example: ExampleSpec,
  options: { id?: string; now?: Date } = {},
): Project {
  return buildProject(example.title, example.parts, example.wires, {
    id: options.id ?? `example-${example.id}`,
    ...(options.now ? { now: options.now } : {}),
    ...(example.labels ? { labels: example.labels } : {}),
    ...(example.sketches ? { sketches: example.sketches } : {}),
    notes: exampleNotes(example),
  });
}

export function exampleById(id: string): ExampleSpec | undefined {
  return EXAMPLES.find((example) => example.id === id);
}

export const EXAMPLE_HASH_KEY = "example";

/**
 * The example a link names (`/studio#example=voltage-divider`, ADR 026 §5), or null when the link
 * names none or an unknown one. Only known slugs are accepted: nothing from the link is used as-is.
 */
export function exampleFromHash(hash: string): ExampleSpec | null {
  const prefix = `#${EXAMPLE_HASH_KEY}=`;
  if (!hash.startsWith(prefix)) return null;
  const id = hash.slice(prefix.length);
  if (!/^[a-z0-9-]{1,64}$/.test(id)) return null;
  return exampleById(id) ?? libraryExampleById(id) ?? null;
}

/** The link that opens an example in the studio. */
export function exampleUrl(studioUrl: string, example: ExampleSpec): string {
  return `${studioUrl.split("#")[0]}#${EXAMPLE_HASH_KEY}=${example.id}`;
}
