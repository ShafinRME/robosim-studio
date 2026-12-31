/**
 * Small circuits that show an Arduino library (ADR 038 §5), opened from the Code panel's Libraries
 * window. They are not in the gallery: they have no built-in program, so they need the compile
 * service, and some of their devices are not parts yet. The sketches are our own.
 */
import type { PlacedPartSpec } from "./build";
import type { ExampleSpec } from "./examples";

const uno: PlacedPartSpec = {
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
const sketch = (name: string, content: string) => [{ part: "a1", files: [{ name, content }] }];
const UPLOAD = "Press Upload in the Code panel, then Run, and open the Serial Monitor (Alt+9)";

const I2C_SCANNER = `// I2C scanner: asks every address on the bus and prints who answers.
// SDA is A4, SCL is A5 (on a Mega: 20 and 21).

#include <Wire.h>

void setup() {
  Serial.begin(9600);
  Wire.begin();
}

void loop() {
  int found = 0;
  for (byte address = 8; address < 120; address++) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) {  // 0: somebody answered
      Serial.print("Found a device at 0x");
      Serial.println(address, HEX);
      found++;
    }
  }
  Serial.print(found);
  Serial.println(" on the bus.");
  delay(3000);
}
`;

const BOUNCE = `// Button with Bounce2: each press switches the LED on pin 13, once.

#include <Bounce2.h>

const int LED = 13;
Bounce2::Button button;
int presses = 0;

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
  button.attach(2, INPUT_PULLUP);  // the button joins pin 2 to GND
  button.interval(20);             // quiet for 20 ms: the contact has settled
  button.setPressedState(LOW);
}

void loop() {
  button.update();  // looks at the pin; call it often
  if (button.pressed()) {
    presses++;
    digitalWrite(LED, presses % 2);
    Serial.print("Presses: ");
    Serial.println(presses);
  }
}
`;

const RTC = `// Clock with RTClib: the date and time from millis(), without a clock chip.
// With a DS3231 on I2C, use RTC_DS3231 in place of RTC_Millis.

#include <RTClib.h>

RTC_Millis rtc;

void setup() {
  Serial.begin(9600);
  rtc.begin(DateTime(2027, 1, 1, 12, 0, 0));  // year, month, day, hour, minute, second
}

void loop() {
  char text[] = "YYYY-MM-DD hh:mm:ss";  // filled in by toString
  Serial.println(rtc.now().toString(text));
  delay(1000);
}
`;

const STEPPER = `// Stepper: one turn forwards, one turn back, two steps a second. LEDs on the four pins show
// which coils of a motor would be on.

#include <Stepper.h>

const int STEPS = 20;  // steps of one turn (many motors: 200)
Stepper motor(STEPS, 8, 9, 10, 11);

void setup() {
  Serial.begin(9600);
  motor.setSpeed(6);  // turns per minute
}

void loop() {
  Serial.println("Forwards");
  motor.step(STEPS);
  Serial.println("Back");
  motor.step(-STEPS);
}
`;

const DHT_TEXT = `// Temperature and humidity from a DHT22 on pin 2.

#include <DHT.h>

DHT dht(2, DHT22);  // pin, kind of sensor

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  delay(2000);  // the sensor measures once in 2 s
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();
  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("No answer from the sensor on pin 2.");
    return;
  }
  Serial.print(temperature);
  Serial.print(" C, ");
  Serial.print(humidity);
  Serial.println(" %");
}
`;

const DALLAS = `// Temperature from a DS18B20 on pin 2 (1-Wire, with a 4.7 k pull-up resistor).

#include <OneWire.h>
#include <DallasTemperature.h>

OneWire wire(2);
DallasTemperature sensors(&wire);

void setup() {
  Serial.begin(9600);
  sensors.begin();
}

void loop() {
  sensors.requestTemperatures();
  float temperature = sensors.getTempCByIndex(0);
  if (temperature == DEVICE_DISCONNECTED_C) {
    Serial.println("No sensor on pin 2.");
  } else {
    Serial.print(temperature);
    Serial.println(" C");
  }
  delay(1000);
}
`;

const LED_CONTROL = `// A smiling face on an 8x8 LED matrix with a MAX7219.

#include <LedControl.h>

LedControl matrix(12, 11, 10, 1);  // DIN, CLK, CS, how many displays

const byte FACE[8] = {
  B00111100,
  B01000010,
  B10100101,
  B10000001,
  B10100101,
  B10011001,
  B01000010,
  B00111100,
};

void setup() {
  Serial.begin(9600);
  matrix.shutdown(0, false);  // wake up
  matrix.setIntensity(0, 8);  // 0 to 15
  matrix.clearDisplay(0);
  for (int row = 0; row < 8; row++) {
    matrix.setRow(0, row, FACE[row]);
  }
  Serial.println("Picture sent.");
}

void loop() {
}
`;

const LIQUID_CRYSTAL = `// Text on a 16 x 2 display wired straight to the board (no I2C board).

#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2);  // RS, E, D4, D5, D6, D7

void setup() {
  Serial.begin(9600);
  lcd.begin(16, 2);  // characters, lines
  lcd.print("Hello, RoboSim!");
  Serial.println("Text sent.");
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print(millis() / 1000);
  delay(100);
}
`;

/** LED `n` on a pin, its wire going up or down at `x` (each its own, so that none touch). */
const led = (n: number, pin: string, pinY: number, x: number, y: number) => ({
  parts: [
    {
      id: `r${n}`,
      type: "resistor",
      name: `R${n}`,
      x: 1400,
      y,
      props: { resistance: 220 },
    },
    { id: `led${n}`, type: "led", name: `LED${n}`, x: 2100, y },
  ] satisfies PlacedPartSpec[],
  wires: [
    [
      `A1.${pin}`,
      `R${n}.1`,
      [
        [x, pinY],
        [x, y],
      ],
    ],
    [`R${n}.2`, `LED${n}.a`],
    [`LED${n}.k`, "GND1.1", "hv"],
  ] as const,
});
const COILS = [
  led(1, "D8", 100, 1000, -200),
  led(2, "D9", 200, 1100, 100),
  led(3, "D10", 300, 1100, 400),
  led(4, "D11", 400, 1000, 700),
];

export const LIBRARY_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "library-i2c-scanner",
    title: "Library: Wire (I2C scanner)",
    level: "beginner",
    topic: "Libraries",
    summary: "Two displays share the I2C wires; the sketch asks who is there.",
    learn: "Every device on an I2C bus has an address and answers only when it is called.",
    tryThis: [
      `${UPLOAD}: it lists 0x27 (the text display) and 0x3C (the OLED).`,
      "Stop, set DS1's I2C address to 0x3F and press Run: the list changes with it.",
    ],
    parts: [
      uno,
      { id: "ds1", type: "display.lcd-1602-i2c", name: "DS1", x: -1900, y: 400 },
      { id: "ds2", type: "display.oled-ssd1306", name: "DS2", x: -1900, y: -500 },
      ground(1, -1000, -100),
      ground(2, -800, 800),
      ground(3, -800, -900),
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
      [
        "DS2.gnd",
        "GND3.1",
        [
          [-1000, -700],
          [-1000, -900],
        ],
      ],
      ["DS2.vcc", [-1000, -600]],
      ["DS2.scl", [-1000, -500]],
      ["DS2.sda", [-1000, -400]],
      ["A1.GND", "GND2.1", "hv"],
    ],
    labels: [
      { id: "l1", name: "5V", x: -900, y: 0 },
      { id: "l2", name: "SCL", x: -1000, y: 600 },
      { id: "l3", name: "SDA", x: -1100, y: 500 },
      { id: "l4", name: "5V", x: -1000, y: -600 },
      { id: "l5", name: "SCL", x: -1000, y: -500 },
      { id: "l6", name: "SDA", x: -1000, y: -400 },
    ],
    checks: [],
    sketches: sketch("I2cScanner.ino", I2C_SCANNER),
  },
  {
    id: "library-bounce2",
    title: "Library: Bounce2 (button)",
    level: "beginner",
    topic: "Libraries",
    summary: "Each press of a bouncing button switches an LED, once.",
    learn:
      "A real contact opens and closes for a few milliseconds before it settles. The library waits until it is quiet.",
    tryThis: [
      `${UPLOAD}. Press SW1: LED1 goes on, the next press switches it off, and every press is counted once.`,
      "Change button.interval(20) to 0 and upload again: one press now counts several times.",
    ],
    parts: [
      uno,
      {
        id: "sw1",
        type: "switch.push-button",
        name: "SW1",
        x: 1300,
        y: -500,
        props: { bounce: 0.005 },
      },
      { id: "r1", type: "resistor", name: "R1", x: 1300, y: 600, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2000, y: 600 },
      ground(1, 1900, -200),
      ground(2, 2400, 800),
      ground(3, -1000, 800),
    ],
    wires: [
      ["A1.D2", "SW1.1"],
      ["SW1.2", "GND1.1", "hv"],
      ["A1.D13", "R1.1"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1", "hv"],
      ["A1.GND", "GND3.1", "hv"],
    ],
    checks: [],
    sketches: sketch("BounceButton.ino", BOUNCE),
  },
  {
    id: "library-rtclib",
    title: "Library: RTClib (clock)",
    level: "beginner",
    topic: "Libraries",
    summary: "The date and time on the Serial Monitor, every second.",
    learn:
      "The library turns seconds into a date. Here the seconds come from millis(); a clock chip keeps them while the board is off.",
    tryThis: [
      `${UPLOAD}: a new line every second, from 2027-01-01 12:00:00.`,
      "Start it at 2028, 2, 28, 23, 59, 55 and upload again: 2028 is a leap year, so 29 February comes next.",
    ],
    parts: [uno, ground(1, -1000, 800)],
    wires: [["A1.GND", "GND1.1", "hv"]],
    checks: [],
    sketches: sketch("Clock.ino", RTC),
  },
  {
    id: "library-stepper",
    title: "Library: Stepper (four coils)",
    level: "beginner",
    topic: "Libraries",
    summary: "Four LEDs show how a stepper motor's coils are switched.",
    learn:
      "A stepper motor turns one step each time the pair of coils that is on changes. Backwards is the same order, backwards. A real motor needs a driver: a pin gives far too little current.",
    tryThis: [
      `${UPLOAD}: always two LEDs are on, and one pair follows the other, two steps a second.`,
      "Change motor.setSpeed(6) to 12 and upload again: the steps come twice as fast.",
    ],
    parts: [
      uno,
      ...COILS.flatMap((coil) => coil.parts),
      ground(1, 2600, 800),
      ground(2, -1000, 800),
    ],
    wires: [...COILS.flatMap((coil) => coil.wires), ["A1.GND", "GND2.1", "hv"]],
    checks: [],
    sketches: sketch("StepperCoils.ino", STEPPER),
  },
  {
    id: "library-dht",
    title: "Library: DHT sensor",
    level: "beginner",
    topic: "Libraries",
    summary: "Reads a DHT22; the sensor is not a part of the studio yet.",
    learn: "The sensor answers a start pulse with 40 bits on one wire, held HIGH by a resistor.",
    tryThis: [
      `${UPLOAD}: without a sensor it says so every 2 seconds.`,
      "On a real Uno with a DHT22 on pin 2 the same sketch prints the temperature and humidity.",
    ],
    parts: [
      uno,
      { id: "r1", type: "resistor", name: "R1", x: 1300, y: -800, props: { resistance: 10_000 } },
      ground(1, -1000, 800),
    ],
    wires: [
      ["A1.D2", "R1.2", "hv"],
      [
        "R1.1",
        "A1.V5",
        [
          [900, -800],
          [900, -900],
          [-900, -900],
          [-900, -300],
        ],
      ],
      ["A1.GND", "GND1.1", "hv"],
    ],
    checks: [],
    sketches: sketch("DhtSensor.ino", DHT_TEXT),
  },
  {
    id: "library-dallas",
    title: "Library: DallasTemperature (1-Wire)",
    level: "beginner",
    topic: "Libraries",
    summary: "Reads a DS18B20; the sensor is not a part of the studio yet.",
    learn:
      "Many 1-Wire sensors share one wire; each has its own number, and R1 holds the wire HIGH.",
    tryThis: [
      `${UPLOAD}: without a sensor it says so.`,
      "On a real Uno with a DS18B20 on pin 2 the same sketch prints the temperature.",
    ],
    parts: [
      uno,
      { id: "r1", type: "resistor", name: "R1", x: 1300, y: -800, props: { resistance: 4700 } },
      ground(1, -1000, 800),
    ],
    wires: [
      ["A1.D2", "R1.2", "hv"],
      [
        "R1.1",
        "A1.V5",
        [
          [900, -800],
          [900, -900],
          [-900, -900],
          [-900, -300],
        ],
      ],
      ["A1.GND", "GND1.1", "hv"],
    ],
    checks: [],
    sketches: sketch("Ds18b20.ino", DALLAS),
  },
  {
    id: "library-ledcontrol",
    title: "Library: LedControl (LED matrix)",
    level: "beginner",
    topic: "Libraries",
    summary: "Sends a picture to a MAX7219; the display is not a part of the studio yet.",
    learn: "The MAX7219 keeps the picture and lights the 64 LEDs itself; the board sends it once.",
    tryThis: [
      `${UPLOAD}: it says when the picture is sent.`,
      "Put the oscilloscope on D11 and upload again: that is the clock, one pulse for each bit.",
    ],
    parts: [uno, ground(1, -1000, 800)],
    wires: [["A1.GND", "GND1.1", "hv"]],
    checks: [],
    sketches: sketch("LedMatrix.ino", LED_CONTROL),
  },
  {
    id: "library-liquidcrystal",
    title: "Library: LiquidCrystal (six wires)",
    level: "beginner",
    topic: "Libraries",
    summary:
      "Writes on a text display without an I2C board, which is not a part of the studio yet.",
    learn:
      "Without the I2C board the display takes six pins of the Arduino: four for data, two for control.",
    tryThis: [
      `${UPLOAD}: it says when the text is sent.`,
      "To see text in the studio, open the example of LiquidCrystal_I2C.",
    ],
    parts: [uno, ground(1, -1000, 800)],
    wires: [["A1.GND", "GND1.1", "hv"]],
    checks: [],
    sketches: sketch("LcdSixWires.ino", LIQUID_CRYSTAL),
  },
];

export function libraryExampleById(id: string): ExampleSpec | undefined {
  return LIBRARY_EXAMPLES.find((example) => example.id === id);
}
