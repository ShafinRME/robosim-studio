/**
 * Gallery examples that are typed sketches with no built-in program beside them (ADR 044 §5): the first
 * Run has the compile service build the sketch and puts it on the board. Their checks and golden traces
 * run in CI on what the real compiler makes. The sketches are our own.
 */
import type { PlacedPartSpec, PlacedWireSpec } from "./build";
import type { ExampleSpec } from "./examples";

const UNO: PlacedPartSpec = {
  id: "a1",
  type: "board.arduino-uno",
  name: "A1",
  x: 0,
  y: 0,
  props: { program: "sketch" },
};
const ground = (id: number, x: number, y: number): PlacedPartSpec => ({
  id: `g${id}`,
  type: "ground",
  name: `GND${id}`,
  x,
  y,
});
const resistor = (n: number, x: number, y: number, resistance: number): PlacedPartSpec => ({
  id: `r${n}`,
  type: "resistor",
  name: `R${n}`,
  x,
  y,
  props: { resistance },
});
const sketch = (name: string, content: string) => [{ part: "a1", files: [{ name, content }] }];

export const TRAFFIC_LIGHT_SKETCH = `// Traffic light: red, red and yellow, green, yellow, and again.

const int RED = 8;
const int YELLOW = 9;
const int GREEN = 10;

// Shows one picture of the light for a time (in milliseconds).
void show(bool red, bool yellow, bool green, unsigned long time) {
  digitalWrite(RED, red);
  digitalWrite(YELLOW, yellow);
  digitalWrite(GREEN, green);
  delay(time);
}

void setup() {
  pinMode(RED, OUTPUT);
  pinMode(YELLOW, OUTPUT);
  pinMode(GREEN, OUTPUT);
}

void loop() {
  show(true, false, false, 3000);  // stop
  show(true, true, false, 1000);   // get ready
  show(false, false, true, 3000);  // go
  show(false, true, false, 1000);  // it will be red
}
`;

export const RGB_MIXER_SKETCH = `// Colour mixer: three knobs make the red, green and blue of one light.

const int KNOBS[] = {A0, A1, A2};
const int LEDS[] = {9, 10, 11};  // PWM pins: red, green, blue
const char* NAMES[] = {"red:", ",green:", ",blue:"};

void setup() {
  Serial.begin(9600);
}

void loop() {
  for (int i = 0; i < 3; i++) {
    int level = analogRead(KNOBS[i]) / 4;  // 0 to 1023 becomes 0 to 255
    analogWrite(LEDS[i], level);
    Serial.print(NAMES[i]);
    Serial.print(level);
  }
  Serial.println();  // one line for the Serial Plotter
  delay(50);
}
`;

export const COUNTER_SKETCH = `// Counter: every press of the button counts one up on a 7-segment display.

const int BUTTON = 2;
const int FIRST = 3;  // segments a to g are on pins 3 to 9

// Which segments light for 0 to 9. From right to left: a, b, c, d, e, f, g.
const byte DIGITS[] = {
  B0111111, B0000110, B1011011, B1001111, B1100110,
  B1101101, B1111101, B0000111, B1111111, B1101111,
};

int count = 0;
bool wasPressed = false;

void show(int digit) {
  for (int i = 0; i < 7; i++) {
    digitalWrite(FIRST + i, bitRead(DIGITS[digit], i));
  }
}

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);  // the button joins the pin to GND
  for (int i = 0; i < 7; i++) {
    pinMode(FIRST + i, OUTPUT);
  }
  show(count);
}

void loop() {
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !wasPressed) {  // only the moment it goes down counts
    count = (count + 1) % 10;    // after 9 comes 0
    show(count);
  }
  wasPressed = pressed;
  delay(20);  // longer than the contact bounces
}
`;

/** One lamp of the traffic light: resistor and LED in a row at \`y\`, to the line down to GND. */
const lamp = (n: number, color: string, y: number): PlacedPartSpec[] => [
  resistor(n, 1400, y, 220),
  { id: `led${n}`, type: "led", name: `LED${n}`, x: 2100, y, props: { color } },
];

const knob = (n: number, y: number, position: number): PlacedPartSpec => ({
  id: `rv${n}`,
  type: "resistor.potentiometer",
  name: `RV${n}`,
  x: -2300,
  y,
  // Slider up = more volts: end 2 (top) at 5 V, end 1 at GND.
  rotation: 90,
  flip: true,
  props: { resistance: 10_000, position },
});

const SEGMENTS = ["a", "b", "c", "d", "e", "f", "g"] as const;
/** The display stands here; its pins as in its symbol. */
const DIGIT = { x: 2700, y: 500 };
const DIGIT_PINS: Readonly<Record<string, readonly [number, number]>> = {
  ...{ g: [-200, -600], f: [-100, -600], a: [100, -600], b: [200, -600] },
  ...{ e: [-200, 500], d: [-100, 500], c: [100, 500] },
};
/** A short lead from a display pin to its net label, away from the body. */
const labelAt = (segment: string): [number, number] => {
  const [x, y] = DIGIT_PINS[segment]!;
  return [DIGIT.x + x, DIGIT.y + y + (y < 0 ? -200 : 200)];
};
const rowOf = (i: number) => -400 + 300 * i;

export const SKETCH_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "arduino-traffic-light",
    title: "Arduino: Traffic light",
    level: "beginner",
    topic: "Microcontroller",
    summary: "Three LEDs in the order of a real traffic light, with a function of your own.",
    learn:
      "Four pictures follow each other, each for its own time. A function of your own, show(), says once how a picture is made; loop() then reads like the traffic light's own rule.",
    tryThis: [
      "Press Run: the sketch is compiled and uploaded, then red for 3 s, red and yellow for 1 s, green for 3 s, yellow for 1 s.",
      "Open the Logic panel (Alt+L): D8, D9 and D10 as three lines. Click two changes to measure a phase.",
      "In the Code panel make green blink three times before yellow, as some traffic lights do.",
    ],
    needsUpload: true,
    parts: [
      UNO,
      ...lamp(1, "red", -300),
      ...lamp(2, "yellow", 200),
      ...lamp(3, "green", 700),
      ground(1, 2500, 900),
      ground(2, -1000, 1000),
    ],
    wires: [
      [
        "A1.D8",
        "R1.1",
        [
          [900, 100],
          [900, -300],
        ],
      ],
      ["A1.D9", "R2.1"],
      [
        "A1.D10",
        "R3.1",
        [
          [900, 300],
          [900, 700],
        ],
      ],
      ["R1.2", "LED1.a"],
      ["R2.2", "LED2.a"],
      ["R3.2", "LED3.a"],
      ["LED3.k", "GND1.1"],
      ["LED2.k", [2500, 700]],
      ["LED1.k", [2500, 200]],
      ["A1.GND", "GND2.1"],
    ],
    sketches: sketch("TrafficLight.ino", TRAFFIC_LIGHT_SKETCH),
    checks: [
      {
        kind: "transient",
        label: "Red alone first: (5 V − 2 V) / (220 Ω + 25 Ω) ≈ 12.6 mA",
        at: 1,
        part: "LED1",
        readout: "current",
        expected: 0.0126,
        relative: 0.05,
      },
      {
        kind: "transient",
        label: "Yellow joins after 3 s",
        window: { from: 0, to: 2.9, take: "max" },
        part: "LED2",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "Green from 4 s to 7 s",
        window: { from: 4.1, to: 6.9, take: "min" },
        part: "LED3",
        readout: "current",
        expected: 0.0117,
        relative: 0.1,
      },
    ],
  },
  {
    id: "arduino-rgb-mixer",
    title: "Arduino: Colour mixer (RGB LED)",
    level: "beginner",
    topic: "Microcontroller",
    summary: "Three knobs mix red, green and blue light into any colour.",
    learn:
      "An RGB LED is three LEDs in one. Each colour has its own PWM pin, and its brightness is a number from 0 to 255: the same three numbers a colour has on a screen. An array keeps the three pins, and one loop serves them all.",
    tryThis: [
      "Press Run and drag the three sliders: LED1 shows the mixed colour. Red and green together make yellow.",
      "Serial Plotter (Alt+0): the three numbers as three curves.",
      "Open the Logic panel (Alt+L): D9, D10 and D11 switch 490 times a second, each HIGH for its own share of the time.",
    ],
    needsUpload: true,
    parts: [
      UNO,
      knob(1, -1000, 1),
      knob(2, 100, 0.4),
      knob(3, 1200, 0.2),
      resistor(1, 1400, 0, 220),
      resistor(2, 1400, 300, 220),
      resistor(3, 1400, 600, 220),
      { id: "led1", type: "led.rgb", name: "LED1", x: 2300, y: 300 },
      ground(1, -2300, -500),
      ground(2, -2300, 600),
      ground(3, -2300, 1700),
      ground(4, -700, 1000),
      ground(5, 2600, 600),
    ],
    wires: [
      [
        "RV1.w",
        "A1.A0",
        [
          [-1200, -1000],
          [-1200, 0],
        ],
      ],
      ["RV2.w", "A1.A1"],
      [
        "RV3.w",
        "A1.A2",
        [
          [-1200, 1200],
          [-1200, 200],
        ],
      ],
      ["RV1.2", [-2300, -1300]],
      ["RV2.2", [-2300, -200]],
      ["RV3.2", [-2300, 900]],
      ["A1.V5", [-1000, -300]],
      ["RV1.1", "GND1.1"],
      ["RV2.1", "GND2.1"],
      ["RV3.1", "GND3.1"],
      ["A1.GND", "GND4.1"],
      [
        "A1.D9",
        "R1.1",
        [
          [900, 200],
          [900, 0],
        ],
      ],
      ["A1.D10", "R2.1"],
      [
        "A1.D11",
        "R3.1",
        [
          [900, 400],
          [900, 600],
        ],
      ],
      [
        "R1.2",
        "LED1.r",
        [
          [1800, 0],
          [1800, 100],
        ],
      ],
      ["R2.2", "LED1.g"],
      [
        "R3.2",
        "LED1.b",
        [
          [1800, 600],
          [1800, 500],
        ],
      ],
      ["LED1.com", "GND5.1"],
    ],
    labels: [
      { id: "l1", name: "5V", x: -2300, y: -1300 },
      { id: "l2", name: "5V", x: -2300, y: -200 },
      { id: "l3", name: "5V", x: -2300, y: 900 },
      { id: "l4", name: "5V", x: -1000, y: -300 },
    ],
    sketches: sketch("ColourMixer.ino", RGB_MIXER_SKETCH),
    checks: [
      {
        kind: "transient",
        label: "RV2 at 40 %: analogRead gives 0.4 · 1024 = 409",
        at: 0.2,
        part: "A1",
        readout: "analogRead_A1",
        expected: 409,
        absolute: 1,
      },
      {
        kind: "transient",
        label: "…and green is on for 102 / 255 = 40 % of the time",
        at: 0.2,
        part: "A1",
        readout: "duty_D10",
        expected: 0.4,
        absolute: 0.005,
      },
    ],
  },
  {
    id: "arduino-counter",
    title: "Arduino: Counter on a 7-segment display",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "Each press counts one up, 0 to 9, on a display made of seven LEDs.",
    learn:
      "A digit is a pattern of seven segments, so it fits in the bits of one byte: B0000110 lights b and c, a 1. The sketch counts the moment the button goes down, not every look at it while it is held.",
    tryThis: [
      "Press Run: the display shows 0. Press SW1 a few times: each press counts once, however long you hold it.",
      "Add the letters A to F to DIGITS and count to 15.",
      "Take out wasPressed: now a long press races through the digits.",
    ],
    needsUpload: true,
    parts: [
      UNO,
      { id: "sw1", type: "switch.push-button", name: "SW1", x: 1300, y: -800 },
      ...SEGMENTS.map((_, i) => resistor(i + 1, 1500, rowOf(i), 330)),
      { id: "ds1", type: "display.7seg", name: "DS1", ...DIGIT },
      ground(1, 1700, -700),
      ground(2, DIGIT.x, 1400),
      ground(3, -1000, 1000),
    ],
    wires: [
      [
        "A1.D2",
        "SW1.1",
        [
          [900, -500],
          [900, -800],
        ],
      ],
      ["SW1.2", "GND1.1"],
      // The pins fan out to rows three times as far apart; the upper ones turn later, so none cross.
      ...SEGMENTS.map((_, i): PlacedWireSpec => {
        const pinY = -400 + 100 * i;
        const turn = 1100 - 50 * i;
        const route: [number, number][] =
          i === 0
            ? []
            : [
                [turn, pinY],
                [turn, rowOf(i)],
              ];
        return [`A1.D${3 + i}`, `R${i + 1}.1`, route];
      }),
      ...SEGMENTS.map((_, i): PlacedWireSpec => [`R${i + 1}.2`, [1900, rowOf(i)]]),
      ...SEGMENTS.map((segment): PlacedWireSpec => [`DS1.${segment}`, labelAt(segment)]),
      ["DS1.com", "GND2.1"],
      ["A1.GND", "GND3.1"],
    ],
    labels: SEGMENTS.flatMap((segment, i) => {
      const [x, y] = labelAt(segment);
      return [
        { id: `la${i}`, name: segment, x: 1900, y: rowOf(i) },
        { id: `lb${i}`, name: segment, x, y },
      ];
    }),
    sketches: sketch("Counter.ino", COUNTER_SKETCH),
    checks: [
      {
        kind: "transient",
        label: "It begins with 0: D9 (segment g) is off, no current through R7",
        at: 0.1,
        part: "R7",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "Pressed once: 1, so segment a is off…",
        set: { SW1: { pressed: true } },
        at: 0.2,
        part: "R1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "…and segment b is on: (5 V − 2 V) / (330 Ω + 25 Ω) ≈ 8.5 mA",
        set: { SW1: { pressed: true } },
        at: 0.2,
        part: "R2",
        readout: "current",
        expected: 0.0085,
        relative: 0.05,
      },
    ],
  },
];
