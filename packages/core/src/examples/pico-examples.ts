/** Gallery examples for the Raspberry Pi Pico : Python (ADR 041), and an Arduino sketch beside it (ADR 042). */
import { PICO_BLINK, PICO_BUTTON } from "../mcu/rp2040/programs";
import type { ExampleSpec } from "./examples";

const PICO = {
  id: "a1",
  type: "board.raspberry-pi-pico",
  name: "A1",
  x: 0,
  y: 0,
  props: { program: "python" },
} as const;
const R1 = {
  id: "r1",
  type: "resistor",
  name: "R1",
  x: 1300,
  y: 500,
  props: { resistance: 220 },
} as const;
const main = (content: string) => [{ part: "a1", files: [{ name: "main.py", content }] }];

export const PICO_KNOB = `# Knob: RV1 on GP26 (ADC0) dims the LED on GP15.
from machine import ADC, PWM, Pin
from time import sleep

knob = ADC(Pin(26))
led = PWM(Pin(15))
led.freq(1000)

while True:
    value = knob.read_u16()  # 0 to 65535 for 0 to 3.3 V
    led.duty_u16(value)
    print(f"value:{value},mV:{value * 3300 // 65535}")
    sleep(0.05)
`;

export const PICO_SERVO = `# Servo and knob: RV1 on GP26 turns the servo on GP15 from 0 to 180 degrees.
from machine import ADC, PWM, Pin
from time import sleep

knob = ADC(Pin(26))
servo = PWM(Pin(15))
servo.freq(50)  # a pulse every 20 ms

while True:
    value = knob.read_u16()  # 0 to 65535
    pulse = 544 + value * 1856 // 65535  # microseconds: 544 is 0 degrees, 2400 is 180
    servo.duty_ns(pulse * 1000)
    print(f"pulse:{pulse}")
    sleep(0.02)
`;

export const PICO_SERVO_SKETCH = `// Servo and knob: RV1 on GP26 turns the servo on GP15 from 0 to 180 degrees.
#include <Servo.h>

const int KNOB = A0;   // GP26
const int SIGNAL = 15; // GP15
Servo servo;

void setup() {
  Serial.begin(115200);
  // 0 and 180 degrees in microseconds. Without them this core sends 1000 to 2000.
  servo.attach(SIGNAL, 544, 2400);
}

void loop() {
  int value = analogRead(KNOB);             // 0 to 1023
  int angle = map(value, 0, 1023, 0, 180);  // degrees
  servo.write(angle);                       // the library makes the pulses
  Serial.print("angle:");
  Serial.println(angle);
  delay(20);
}
`;

export const PICO_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "pico-blink",
    title: "Raspberry Pi Pico: Blink in Python",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "MicroPython on a Pico blinks its own LED and one on GP15.",
    learn:
      "A Pico runs Python itself: MicroPython is on the board and starts main.py. Its pins give 3.3 V, not 5 V, so the red LED behind 220 Ω carries (3.3 V − 1.8 V) / 260 Ω ≈ 5.8 mA (220 Ω and the pin's own 40 Ω).",
    tryThis: [
      "Open the Code panel (Alt+8), change sleep(0.5) to sleep(0.1) and press Upload (Alt+U): nothing is compiled, the board just starts again.",
      "Open the Serial Monitor (Alt+9) and press Ctrl+C: the program stops at the >>> prompt. Type led.on() and Enter.",
      "Make a mistake on purpose, for example led.onn(): the error names the line, and a click on it opens the line.",
    ],
    parts: [PICO, R1, { id: "led1", type: "led", name: "LED1", x: 2000, y: 800, rotation: 90 }],
    wires: [
      ["A1.GP15", "R1.1"],
      ["R1.2", "LED1.a"],
      [
        "LED1.k",
        "A1.GND",
        [
          [2000, 1200],
          [0, 1200],
        ],
      ],
    ],
    sketches: main(PICO_BLINK),
    checks: [
      {
        kind: "transient",
        label: "On: (3.3 V − V_LED) / (220 Ω + 40 Ω) ≈ 5.8 mA",
        window: { from: 0.2, to: 1.4, take: "max" },
        part: "LED1",
        readout: "current",
        expected: 5.8e-3,
        relative: 0.02,
      },
      {
        kind: "transient",
        label: "Off for the other half second",
        window: { from: 0.2, to: 1.4, take: "min" },
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
    ],
  },
  {
    id: "pico-button",
    title: "Raspberry Pi Pico: Button in Python",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "Pin.PULL_UP and a push button: pressed reads 0, and the LED lights.",
    learn:
      "Pin(14, Pin.IN, Pin.PULL_UP) joins GP14 to 3.3 V through about 60 kΩ inside the chip, so the open button reads 1. Pressed, the button joins GP14 to GND: 0. That is why the program says not button.value().",
    tryThis: [
      "Press Run, select A1 and hold SW1: GP14 voltage falls from 3.3 V to 0 V, GP15 rises.",
      "Take out Pin.PULL_UP and press Upload: the open pin floats, and the Console explains what is missing.",
      "Set SW1's Contact bounce to 2 ms and print every change: one press gives several.",
    ],
    parts: [
      PICO,
      R1,
      { id: "led1", type: "led", name: "LED1", x: 2000, y: 800, rotation: 90 },
      { id: "sw1", type: "switch.push-button", name: "SW1", x: 1300, y: 900 },
    ],
    wires: [
      ["A1.GP15", "R1.1"],
      ["R1.2", "LED1.a"],
      [
        "LED1.k",
        "A1.GND",
        [
          [2000, 1200],
          [0, 1200],
        ],
      ],
      [
        "A1.GP14",
        "SW1.1",
        [
          [1000, 600],
          [1000, 900],
        ],
      ],
      ["SW1.2", [1500, 1200]],
    ],
    sketches: main(PICO_BUTTON),
    checks: [
      {
        kind: "transient",
        label: "Open: the pull-up holds GP14 at 3.3 V and the LED is dark",
        at: 0.4,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "Pressed: GP14 is 0, the LED carries ≈ 5.8 mA",
        set: { SW1: { pressed: true } },
        at: 0.4,
        part: "LED1",
        readout: "current",
        expected: 5.8e-3,
        relative: 0.02,
      },
    ],
  },
  {
    id: "pico-knob",
    title: "Raspberry Pi Pico: Knob and dimmer (ADC, PWM)",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "ADC reads a knob on GP26, PWM dims the LED on GP15 with it.",
    learn:
      "ADC(Pin(26)).read_u16() compares the pin with 3.3 V and gives 0 to 65535; the chip itself has 12 bits (4096 steps of 0.8 mV). PWM.duty_u16() takes the same range: the share of each period that GP15 is on.",
    tryThis: [
      "Press Run, select A1 and drag RV1's slider: GP26 read_u16 and GP15 duty_u16 go together, M1 shows the voltage.",
      "Open the Serial Plotter (Alt+0): value and mV, live.",
      "In the Logic panel (Alt+L) GP15 is a square wave of 1 kHz; its duty is the knob's position.",
    ],
    parts: [
      PICO,
      { ...R1, x: 1700 },
      { id: "led1", type: "led", name: "LED1", x: 2300, y: 700, rotation: 90 },
      {
        id: "rv1",
        type: "resistor.potentiometer",
        name: "RV1",
        x: 2700, // room for its slider beside the meter's display
        y: -300,
        // Slider up = more volts: end 2 (top) at 3.3 V, end 1 at GND.
        rotation: 270,
        props: { resistance: 10_000, position: 0.5 },
      },
      {
        id: "m1",
        type: "instrument.multimeter",
        name: "M1",
        x: 1200,
        y: -100,
        rotation: 90,
        props: { mode: "voltage" },
      },
      { id: "g1", type: "ground", name: "GND1", x: 1200, y: 200 },
      { id: "g2", type: "ground", name: "GND2", x: 2700, y: 100 },
      { id: "g3", type: "ground", name: "GND3", x: 2300, y: 1000 },
      { id: "g4", type: "ground", name: "GND4", x: 0, y: 1000 },
    ],
    wires: [
      ["A1.GP15", "R1.1"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND3.1"],
      ["A1.GND", "GND4.1"],
      ["A1.GP26", "M1.+"],
      ["M1.+", "RV1.w"],
      ["M1.com", "GND1.1"],
      ["RV1.1", "GND2.1"],
      [
        "A1.V3V3",
        "RV1.2",
        [
          [100, -1000],
          [2700, -1000],
        ],
      ],
    ],
    sketches: main(PICO_KNOB),
    checks: [
      {
        kind: "transient",
        label: "Half way: 1.65 V reads as 2048 of 4096, stretched to 16 bits: 32776",
        at: 0.4,
        part: "A1",
        readout: "analogRead_GP26",
        expected: 32_776,
        absolute: 0,
      },
      {
        kind: "transient",
        label: "The meter shows the same 1.65 V",
        at: 0.4,
        part: "M1",
        readout: "voltage",
        expected: 1.65,
        absolute: 0.001,
      },
      {
        kind: "transient",
        label: "Knob at 20 %: the LED is on for a fifth of the time",
        set: { RV1: { position: 0.2 } },
        at: 0.4,
        part: "A1",
        readout: "duty_GP15",
        expected: 0.2,
        absolute: 0.001,
      },
    ],
  },
  {
    id: "pico-servo",
    title: "Raspberry Pi Pico: Servo, in Python and in C++",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "A knob turns a servo. The same program twice: Python, and an Arduino sketch.",
    learn:
      "A servo turns to an angle told by the length of a pulse, 50 times a second: 544 µs is 0°, 2400 µs is 180°. In Python the program works the length out itself; in C++ the Servo library does. The motor needs the 5 V of VBUS, but the Pico's 3.3 V are enough for its signal wire.",
    tryThis: [
      "Press Run and drag RV1's slider: the arm follows. Select M1: its angle and the length of the pulse.",
      "Code panel (Alt+8): switch from Python to C++ and press Upload. The sketch is compiled, and the servo does the same.",
      "In the Logic panel (Alt+L), GP15 shows a short pulse every 20 ms: a longer one, a larger angle.",
    ],
    parts: [
      PICO,
      { id: "m1", type: "motor.servo", name: "M1", x: 1900, y: 600 },
      {
        id: "rv1",
        type: "resistor.potentiometer",
        name: "RV1",
        x: 2700, // room for its slider beside the motor
        y: -300,
        // Slider up = more volts: end 2 (top) at 3.3 V, end 1 at GND.
        rotation: 270,
        props: { resistance: 10_000, position: 0.25 },
      },
      { id: "g1", type: "ground", name: "GND1", x: 2700, y: 400 },
      { id: "g2", type: "ground", name: "GND2", x: 1500, y: 900 },
      { id: "g3", type: "ground", name: "GND3", x: 0, y: 1000 },
    ],
    wires: [
      ["A1.GP15", "M1.sig"],
      ["A1.GP26", "RV1.w"],
      ["RV1.1", "GND1.1"],
      ["M1.gnd", "GND2.1"],
      ["A1.GND", "GND3.1"],
      [
        "A1.V3V3",
        "RV1.2",
        [
          [100, -1000],
          [2700, -1000],
        ],
      ],
      [
        "A1.VBUS",
        "M1.vcc",
        [
          [-500, -900],
          [-900, -900],
          [-900, 1200],
          [1300, 1200],
          [1300, 600],
        ],
      ],
    ],
    sketches: [
      ...main(PICO_SERVO),
      { part: "a1", files: [{ name: "ServoKnob.ino", content: PICO_SERVO_SKETCH }] },
    ],
    checks: [
      {
        kind: "transient",
        label: "Knob at 25 %: a pulse of 544 + 1856 / 4 = 1008 µs",
        at: 0.5,
        part: "M1",
        readout: "pulse",
        expected: 1008e-6,
        absolute: 1.5e-6,
      },
      {
        kind: "transient",
        label: "The arm stands at 180° / 4 = 45°",
        at: 0.5,
        part: "M1",
        readout: "angle",
        expected: Math.PI / 4,
        absolute: 0.005,
      },
    ],
  },
];
