/** Gallery examples for the ESP32 (ADR 045): 3.3 V outputs, a pull-up, and a 5 V signal made safe. */
import { ESP32_BUILT_IN } from "../mcu/esp32/built-in";
import type { ExampleCheck, ExampleSpec } from "./examples";

const board = (program: string) =>
  ({ id: "a1", type: "board.esp32-devkit", name: "A1", x: 0, y: 0, props: { program } }) as const;
const R1 = {
  id: "r1",
  type: "resistor",
  name: "R1",
  x: 1400,
  y: 300,
  props: { resistance: 220 },
} as const;
const LED1 = { id: "led1", type: "led", name: "LED1", x: 2000, y: 700, rotation: 90 } as const;
/** GPIO 4 through R1 and LED1 to GND. */
const LED_WIRES: ExampleSpec["wires"] = [
  ["A1.IO4", "R1.1"],
  ["R1.2", "LED1.a", [[2000, 300]]],
  [
    "LED1.k",
    "A1.GND",
    [
      [2000, 1100],
      [0, 1100],
    ],
  ],
];
const sketch = (name: string, content: string) => [{ part: "a1", files: [{ name, content }] }];
const led = (label: string, set: ExampleCheck["set"] | null, lit: boolean): ExampleCheck => ({
  kind: "transient",
  label,
  at: 0.25,
  part: "LED1",
  readout: "current",
  ...(set ? { set } : {}),
  ...(lit ? { expected: 6e-3, relative: 0.02 } : { expected: 0, absolute: 1e-6 }),
});

export const ESP32_SIGNAL_SKETCH = `// 5 V signal: a divider brings 5 V down to 3.3 V, and GPIO 34 reads it.
const int SIGNAL = 34;  // GPIO 34 can only read, which is all we need
const int LED = 4;

int before = -1;

void setup() {
  Serial.begin(115200);
  pinMode(SIGNAL, INPUT);
  pinMode(LED, OUTPUT);
}

void loop() {
  int now = digitalRead(SIGNAL);
  digitalWrite(LED, now);
  if (now != before) {
    Serial.println(now == HIGH ? "signal on" : "signal off");
    before = now;
  }
  delay(10);
}
`;

export const ESP32_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "esp32-blink",
    title: "ESP32: Blink",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "An ESP32 blinks the blue LED on its board and one on GPIO 4.",
    learn:
      "The ESP32 is programmed like an Arduino, but its pins give 3.3 V, not 5 V. The red LED behind 220 Ω carries (3.3 V − 1.8 V) / 250 Ω ≈ 6 mA (220 Ω and the pin's own 30 Ω). LED_BUILTIN is GPIO 2.",
    tryThis: [
      "Open the Code panel (Alt+8), change delay(500) to delay(100) and press Upload (Alt+U).",
      "In the Logic panel (Alt+L), GPIO 2 and GPIO 4 change at the same moment.",
      "Move the wire from GPIO 4 to GPIO 34 and change the sketch to 34: the Console says why the LED stays dark.",
    ],
    parts: [board("esp-blink"), R1, LED1],
    wires: LED_WIRES,
    sketches: sketch("Blink.ino", ESP32_BUILT_IN.blink.sketch),
    checks: [
      led("On: (3.3 V − V_LED) / (220 Ω + 30 Ω) ≈ 6 mA", null, true),
      {
        kind: "transient",
        label: "Off for the other half second",
        at: 0.75,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
    ],
  },
  {
    id: "esp32-button",
    title: "ESP32: Button",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "INPUT_PULLUP and a push button on GPIO 13 switch the LED on GPIO 4.",
    learn:
      "INPUT_PULLUP joins GPIO 13 to 3.3 V through about 45 kΩ inside the chip, so the open button reads HIGH. Pressed, it joins the pin to GND: LOW. GPIO 34 to 39 have no such resistor.",
    tryThis: [
      "Press Run, select A1 and hold SW1: IO13 voltage falls from 3.3 V to 0 V, and LED1 lights.",
      "Change the sketch to light the LED while the button is not pressed.",
      "Move the button to GPIO 34: the Console says that this pin has no pull resistor.",
    ],
    parts: [
      board("esp-button"),
      R1,
      LED1,
      { id: "sw1", type: "switch.push-button", name: "SW1", x: -1400, y: 600 },
    ],
    wires: [
      ...LED_WIRES,
      ["A1.IO13", "SW1.2"],
      [
        "SW1.1",
        [0, 1100],
        [
          [-1700, 600],
          [-1700, 1100],
        ],
      ],
    ],
    sketches: sketch("Button.ino", ESP32_BUILT_IN.button.sketch),
    checks: [
      led("Open: the pull-up holds GPIO 13 at 3.3 V, the LED is dark", null, false),
      led("Pressed: GPIO 13 is LOW, the LED carries ≈ 6 mA", { SW1: { pressed: true } }, true),
    ],
  },
  {
    id: "esp32-5v-signal",
    title: "ESP32: Reading a 5 V signal",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "Two resistors bring a 5 V signal down to 3.3 V, and GPIO 34 reads it.",
    learn:
      "Many sensors give 5 V, and an ESP32 pin takes 3.3 V at most. A voltage divider helps: 5 V × 2 kΩ / (1 kΩ + 2 kΩ) = 3.33 V. GPIO 34 can only read, so it is a good pin for a signal like this.",
    tryThis: [
      "Press Run (the first time it compiles the sketch) and click SW1: LED1 lights, and the Serial Monitor (Alt+9) says signal on.",
      "Set R2 to 20 kΩ: GPIO 34 gets too much voltage, and the Console warns.",
      "Set R2 to 500 Ω: 1.67 V is neither HIGH nor LOW, and the Console says so.",
    ],
    parts: [
      board("sketch"),
      { ...R1, name: "R3", id: "r3" },
      LED1,
      { id: "sw1", type: "switch.spst", name: "SW1", x: -2300, y: -900, rotation: 90 },
      {
        id: "r1",
        type: "resistor",
        name: "R1",
        x: -2300,
        y: -100,
        rotation: 90,
        props: { resistance: 1000 },
      },
      {
        id: "r2",
        type: "resistor",
        name: "R2",
        x: -2300,
        y: 700,
        rotation: 90,
        props: { resistance: 2000 },
      },
    ],
    wires: [
      ["A1.IO4", "R3.1"],
      ["R3.2", "LED1.a", [[2000, 300]]],
      LED_WIRES[2]!,
      [
        "A1.V5",
        "SW1.1",
        [
          [-300, -1300],
          [-2300, -1300],
        ],
      ],
      ["SW1.2", "R1.1"],
      ["R1.2", "R2.1"],
      [
        "A1.IO34",
        [-2300, 300],
        [
          [-1400, -300],
          [-1400, 300],
        ],
      ],
      ["R2.2", [0, 1100], [[-2300, 1100]]],
    ],
    needsUpload: true,
    sketches: sketch("Signal.ino", ESP32_SIGNAL_SKETCH),
    checks: [
      {
        kind: "transient",
        label: "Closed: 5 V × 2 kΩ / 3 kΩ = 3.33 V at GPIO 34",
        set: { SW1: { closed: true } },
        at: 0.25,
        part: "R2",
        readout: "voltage",
        expected: 3.333,
        relative: 0.005,
      },
      led("Closed: GPIO 34 reads HIGH, the LED is lit", { SW1: { closed: true } }, true),
      led("Open: R2 holds GPIO 34 at 0 V, the LED is dark", null, false),
    ],
  },
  {
    id: "esp32-fade",
    title: "ESP32: LED fade (PWM)",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "ledcWrite fades an LED on GPIO 4, 5000 pulses a second.",
    learn:
      "The ESP32 lets you choose the PWM yourself: ledcAttach(4, 5000, 8) gives GPIO 4 a wave of 5 kHz in 2^8 = 256 steps. ledcWrite(4, 64) keeps it HIGH for 64 of 256 parts of each period: 25 %. Your eye sees the average, a quarter of the brightness. More bits make finer steps, but the clock of 80 MHz has to count them all: 80 MHz / 5 kHz = 16 000 steps, so at most 13 bits.",
    tryThis: [
      "Press Run and select A1: PWM value and duty rise and fall, the frequency stays at 5 kHz. Select LED1 for its average current and brightness.",
      "Code panel (Alt+8): change 8 to 16 in ledcAttach and press Upload. The Console says why the LED stays dark.",
      "Write analogWrite(LED, duty) instead of ledcWrite, and take ledcAttach out: the same fade at 1 kHz, as on an Arduino.",
    ],
    parts: [board("esp-fade"), R1, LED1],
    wires: LED_WIRES,
    sketches: sketch("Fade.ino", ESP32_BUILT_IN.fade.sketch),
    checks: [
      {
        kind: "transient",
        label: "After 330 ms the 17th step of 4 counts: 64 of 256",
        at: 0.33,
        part: "A1",
        readout: "duty_IO4",
        expected: 0.25,
        absolute: 1e-9,
      },
      {
        kind: "transient",
        label: "The wave has the 5 kHz asked for",
        at: 0.33,
        part: "A1",
        readout: "frequency_IO4",
        expected: 5000,
        relative: 1e-9,
      },
      {
        kind: "transient",
        label: "Fully on after 1.28 s: ≈ 6 mA, as without PWM",
        at: 1.29,
        part: "LED1",
        readout: "current",
        expected: 6e-3,
        relative: 0.02,
      },
    ],
  },
  {
    id: "esp32-servo",
    title: "ESP32: Servo sweep",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "An ESP32 turns a servo from 0° to 180° and back.",
    learn:
      "The library ESP32Servo sends a pulse every 20 ms, and its length says where the arm goes: 544 µs is 0°, 1472 µs is 90°, 2400 µs is 180°. The motor needs 5 V and far more current than a pin can give, so its red wire goes to the 5V pin. Its signal wire is content with the 3.3 V of GPIO 18.",
    tryThis: [
      "Press Run and select M1: its angle follows the length of the pulse.",
      "Code panel (Alt+8): change delay(15) to delay(5) and press Upload. Now the arm sweeps three times as fast.",
      "Move the red wire from 5V to 3V3: below 3.5 V the electronics of the servo stop, and the arm stands still.",
    ],
    parts: [board("esp-sweep"), { id: "m1", type: "motor.servo", name: "M1", x: 1900, y: 0 }],
    wires: [
      ["A1.IO18", "M1.sig"],
      [
        "A1.V5",
        "M1.vcc",
        [
          [-300, -1100],
          [1300, -1100],
          [1300, 0],
        ],
      ],
      [
        "M1.gnd",
        "A1.GND",
        [
          [1300, 100],
          [1300, 1100],
          [0, 1100],
        ],
      ],
    ],
    sketches: sketch("Sweep.ino", ESP32_BUILT_IN.sweep.sketch),
    checks: [
      {
        kind: "transient",
        label: "Half way up after 1.37 s: a pulse of about 1472 µs",
        at: 1.37,
        part: "M1",
        readout: "pulse",
        expected: 1472e-6,
        absolute: 15e-6,
      },
      {
        kind: "transient",
        label: "At the top after 2.73 s: 180°",
        at: 2.735,
        part: "M1",
        readout: "angle",
        expected: Math.PI,
        absolute: 0.03,
      },
      {
        kind: "transient",
        label: "Back at 0° after 5.45 s",
        at: 5.45,
        part: "M1",
        readout: "angle",
        expected: 0,
        absolute: 0.03,
      },
    ],
  },
];
