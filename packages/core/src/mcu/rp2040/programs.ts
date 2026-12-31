/** The Pico's built-in programs: a main.py each, our own text (ADR 041 §4), and its first sketch. */

export type PythonProgram = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly files: readonly { readonly name: string; readonly content: string }[];
};

export const PICO_BLINK = `# Blink: the LED on the board and one on GP15, on and off every half second.
from machine import Pin
from time import sleep

led = Pin("LED", Pin.OUT)
outside = Pin(15, Pin.OUT)

while True:
    led.on()
    outside.on()
    sleep(0.5)
    led.off()
    outside.off()
    sleep(0.5)
`;

/** The same as an Arduino sketch: what a new sketch for a Pico begins with (ADR 042 §5). */
export const PICO_SKETCH = `// Blink: the LED on the board and one on GP15, on and off every half second.
const int OUTSIDE = 15;  // GP15

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  pinMode(OUTSIDE, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  digitalWrite(OUTSIDE, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  digitalWrite(OUTSIDE, LOW);
  delay(500);
}
`;

export const PICO_BUTTON = `# Button: a push button from GP14 to GND lights the LED on GP15 while it is pressed.
from machine import Pin
from time import sleep

button = Pin(14, Pin.IN, Pin.PULL_UP)
led = Pin(15, Pin.OUT)

while True:
    # The pull-up holds GP14 at 1; the pressed button joins it to GND: 0.
    led.value(not button.value())
    sleep(0.01)  # 100 looks a second are plenty, and the chip rests in between
`;

export const PICO_PROGRAMS: readonly PythonProgram[] = [
  {
    id: "py-blink",
    name: "Blink",
    description: "Turns the LED on the board and one on GP15 on and off, every half second.",
    files: [{ name: "main.py", content: PICO_BLINK }],
  },
  {
    id: "py-button",
    name: "Button",
    description:
      "Reads a push button from GP14 to GND (GP14 with its pull-up on) and lights the LED on GP15 while it is pressed.",
    files: [{ name: "main.py", content: PICO_BUTTON }],
  },
];

export const picoProgram = (id: string): PythonProgram | undefined =>
  PICO_PROGRAMS.find((program) => program.id === id);
