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

export const ALARM_SKETCH = `// Temperature alarm: above 30 degrees a siren and a red light; quiet again below 28.

const int SENSOR = A0;
const int BUZZER = 8;
const int LED = 9;

const float ALARM_ON = 30.0;   // degrees Celsius
const float ALARM_OFF = 28.0;  // lower, so it does not switch on and off at the limit

bool alarm = false;
bool high = false;

// The thermistor (10 k at 25 degrees, beta 3950) and a 10 k resistor share the 5 V.
float readTemperature() {
  float share = analogRead(SENSOR) / 1024.0;
  float resistance = 10000.0 * (1.0 - share) / share;
  float kelvin = 1.0 / (1.0 / 298.15 + log(resistance / 10000.0) / 3950.0);
  return kelvin - 273.15;
}

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  float temperature = readTemperature();
  if (temperature > ALARM_ON) alarm = true;
  if (temperature < ALARM_OFF) alarm = false;

  digitalWrite(LED, alarm);
  if (alarm) {
    high = !high;
    tone(BUZZER, high ? 880 : 660);  // two notes in turn: a siren
  } else {
    noTone(BUZZER);
  }
  Serial.print("temperature:");
  Serial.println(temperature, 1);  // one decimal
  delay(250);
}
`;

export const REACTION_SKETCH = `// Reaction game: press the button as soon as the light comes on.

const int BUTTON = 2;
const int LED = 8;

unsigned long best = 0;  // 0: no result yet

bool pressed() {
  return digitalRead(BUTTON) == LOW;  // the button joins the pin to GND
}

void waitForRelease() {
  delay(50);  // the contact bounces when it closes...
  while (pressed()) {
  }
  delay(50);  // ...and when it opens
}

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  Serial.println("Wait for the light...");
  unsigned long wait = random(1000, 4000);
  unsigned long start = millis();
  while (millis() - start < wait) {
    if (pressed()) {
      Serial.println("Too early!");
      waitForRelease();
      return;  // begin again
    }
  }

  digitalWrite(LED, HIGH);
  unsigned long lit = millis();
  while (!pressed()) {
  }
  unsigned long reaction = millis() - lit;
  digitalWrite(LED, LOW);

  if (best == 0 || reaction < best) best = reaction;
  Serial.print(reaction);
  Serial.print(" ms, best ");
  Serial.println(best);
  waitForRelease();
}
`;

export const RELAY_TIMER_SKETCH = `// Staircase light: a press switches the lamp on, and it goes out by itself.

const int BUTTON = 2;
const int RELAY = 7;
const unsigned long ON_TIME = 3000;  // milliseconds

unsigned long pressedAt = 0;
bool on = false;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);  // the button joins the pin to GND
  pinMode(RELAY, OUTPUT);
}

void loop() {
  if (digitalRead(BUTTON) == LOW) {
    pressedAt = millis();  // every press starts the time anew
    on = true;
  }
  if (on && millis() - pressedAt >= ON_TIME) {
    on = false;
  }
  digitalWrite(RELAY, on);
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
  {
    id: "arduino-alarm",
    title: "Arduino: Temperature alarm",
    level: "beginner",
    topic: "Sensors",
    summary:
      "A thermistor measures the temperature; too warm, and a siren and a red light warn you.",
    learn:
      "An NTC thermistor has less resistance when it is warm. With R1 it divides the 5 V; the sketch works out its resistance, and from that the temperature. The alarm begins above 30 °C and ends below 28 °C: two limits (hysteresis) keep it from switching on and off all the time at one.",
    tryThis: [
      "Press Run and drag TH1's temperature slider above 30 °C: LED1 lights and BZ1 plays two notes in turn.",
      "Cool it slowly: at 29 °C the alarm goes on, below 28 °C it stops.",
      "Serial Plotter (Alt+0): the temperature as a curve while you move the slider.",
    ],
    needsUpload: true,
    parts: [
      UNO,
      {
        id: "th1",
        type: "sensor.ntc-thermistor",
        name: "TH1",
        x: -1700,
        y: -1000, // room for its temperature slider above the 5 V wire
        props: { temperature: 25 },
      },
      { ...resistor(1, -1900, 400, 10_000), rotation: 90 },
      resistor(2, 1400, 200, 220),
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 200, props: { color: "red" } },
      resistor(3, 1400, -300, 100),
      { id: "bz1", type: "buzzer.passive", name: "BZ1", x: 2100, y: -400 },
      ground(1, 2600, 500),
      ground(2, -700, 1000),
      ground(3, -1900, 800),
    ],
    wires: [
      ["A1.V5", "TH1.2", "hv"],
      ["TH1.1", "R1.1"],
      ["A1.A0", [-1900, 0]],
      ["R1.2", "GND3.1"],
      ["A1.D9", "R2.1"],
      ["R2.2", "LED1.a"],
      [
        "A1.D8",
        "R3.1",
        [
          [900, 100],
          [900, -300],
        ],
      ],
      ["R3.2", "BZ1.+"],
      ["BZ1.-", "GND1.1", "hv"],
      ["LED1.k", [2600, 200]],
      ["A1.GND", "GND2.1"],
    ],
    sketches: sketch("TemperatureAlarm.ino", ALARM_SKETCH),
    checks: [
      {
        kind: "transient",
        label: "25 °C: TH1 and R1 are both 10 kΩ, so A0 gets half: 512",
        at: 0.1,
        part: "A1",
        readout: "analogRead_A0",
        expected: 512,
        absolute: 1,
      },
      {
        kind: "transient",
        label: "25 °C: no alarm, LED1 is off",
        at: 0.1,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "35 °C: TH1 has 6.51 kΩ, A0 gets 1024 · 10 / 16.51 = 620",
        set: { TH1: { temperature: 35 } },
        at: 0.1,
        part: "A1",
        readout: "analogRead_A0",
        expected: 620,
        absolute: 1,
      },
      {
        kind: "transient",
        label: "35 °C: LED1 warns, (5 V − 2 V) / (220 Ω + 25 Ω) ≈ 12.6 mA",
        set: { TH1: { temperature: 35 } },
        at: 0.1,
        part: "LED1",
        readout: "current",
        expected: 0.0126,
        relative: 0.05,
      },
    ],
  },
  {
    id: "arduino-reaction",
    title: "Arduino: Reaction game",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "The light comes on after a random time. How fast do you press?",
    learn:
      "millis() is a stopwatch: note it when the light comes on, note it again at the press, and the difference is your time. While the sketch waits for the light it also watches the button, so pressing too early is caught.",
    tryThis: [
      "Press Run and open the Serial Monitor (Alt+9). Press SW1 as soon as LED1 lights: your time is there in milliseconds, with your best one.",
      "Press before the light comes on: Too early!",
      "Every Run has the same waits: random() makes the same row of numbers. Put randomSeed(micros()); at the end of waitForRelease(), and your presses change them.",
    ],
    needsUpload: true,
    parts: [
      UNO,
      { id: "sw1", type: "switch.push-button", name: "SW1", x: 1300, y: -800 },
      resistor(1, 1400, 100, 220),
      { id: "led1", type: "led", name: "LED1", x: 2100, y: 100, props: { color: "green" } },
      ground(1, 1700, -600),
      ground(2, 2500, 400),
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
      ["SW1.2", "GND1.1", "hv"],
      ["A1.D8", "R1.1"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1", "hv"],
      ["A1.GND", "GND3.1", "hv"],
    ],
    sketches: sketch("ReactionGame.ino", REACTION_SKETCH),
    checks: [
      {
        kind: "transient",
        label: "The light stays off for at least 1 s",
        window: { from: 0, to: 1, take: "max" },
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-6,
      },
      {
        kind: "transient",
        label: "…and is on after 4 s at the latest: ≈ 12 mA",
        at: 4.05,
        part: "LED1",
        readout: "current",
        expected: 0.0117,
        relative: 0.1,
      },
    ],
  },
  {
    id: "arduino-relay-timer",
    title: "Arduino: Staircase light (relay timer)",
    level: "intermediate",
    topic: "Microcontroller",
    summary: "One press switches a 12 V lamp on through a relay; it goes out by itself.",
    learn:
      "A relay's coil needs 70 mA, far more than a pin can give, so the pin drives a transistor and the transistor drives the coil. The contact then switches a separate 12 V circuit. D1 carries the coil's current when the transistor turns off. The sketch keeps the time with millis() instead of delay(), so it sees the button at any moment.",
    tryThis: [
      "Press Run, then SW1: K1 pulls in and LED1 lights for 3 s.",
      "Press again while it is on: the 3 s begin anew.",
      "Select K1: its coil current grows over some milliseconds, and the contact follows about 10 ms later.",
    ],
    needsUpload: true,
    parts: [
      UNO,
      { id: "sw1", type: "switch.push-button", name: "SW1", x: 1300, y: -1300 },
      resistor(1, 1300, 0, 1000),
      { id: "q1", type: "transistor.2n3904", name: "Q1", x: 1900, y: 0 },
      { id: "d1", type: "diode.1n4007", name: "D1", x: 1500, y: -600, rotation: 270 },
      { id: "k1", type: "relay.spdt", name: "K1", x: 2200, y: -600 },
      { id: "v1", type: "source.dc-voltage", name: "V1", x: 2900, y: 200, props: { voltage: 12 } },
      resistor(2, 2900, -1000, 1000),
      {
        ...{ id: "led1", type: "led", name: "LED1", x: 3500, y: -600, rotation: 90 },
        props: { color: "yellow" },
      },
      ground(1, 1700, -1100),
      ground(2, 2000, 400),
      ground(3, 2900, 600),
      ground(4, 3500, -200),
      ground(5, -1000, 1000),
    ],
    wires: [
      [
        "A1.D2",
        "SW1.1",
        [
          [900, -500],
          [900, -1300],
        ],
      ],
      ["SW1.2", "GND1.1", "hv"],
      ["A1.D7", "R1.1"],
      ["R1.2", "Q1.b"],
      ["Q1.e", "GND2.1"],
      ["Q1.c", "K1.a2"],
      ["D1.a", "K1.a2"],
      ["D1.k", "K1.a1"],
      ["K1.a1", [2000, -1000]],
      ["A1.V5", [-1000, -300]],
      ["K1.com", "V1.+", "vh"],
      ["V1.-", "GND3.1"],
      ["K1.no", "R2.1", "vh"],
      ["R2.2", "LED1.a", "hv"],
      ["LED1.k", "GND4.1"],
      ["A1.GND", "GND5.1", "hv"],
    ],
    labels: [
      { id: "l1", name: "5V", x: -1000, y: -300 },
      { id: "l2", name: "5V", x: 2000, y: -1000 },
    ],
    sketches: sketch("StaircaseLight.ino", RELAY_TIMER_SKETCH),
    checks: [
      {
        kind: "transient",
        label: "Before a press the lamp is off",
        at: 0.1,
        part: "LED1",
        readout: "current",
        expected: 0,
        absolute: 1e-5,
      },
      {
        kind: "transient",
        label: "Pressed: the coil gets (5 V − 0.1 V) / 70 Ω ≈ 70 mA",
        set: { SW1: { pressed: true } },
        at: 0.1,
        part: "K1",
        readout: "coilCurrent",
        expected: 0.07,
        relative: 0.05,
      },
      {
        kind: "transient",
        label: "…and the lamp is on: (12 V − 2 V) / 1 kΩ = 10 mA",
        set: { SW1: { pressed: true } },
        at: 0.1,
        part: "LED1",
        readout: "current",
        expected: 0.01,
        relative: 0.03,
      },
    ],
  },
];
