# ADR 038 — Arduino libraries, a servo and a text display

- Status: accepted (Day 43)
- Deciders: Claude (design, under the owner's industry-standard rules); owner (licence decision, review)
- Builds on: ADR 028–031 (chip, programs, compile service), ADR 034 (PWM), ADR 037 (virtual devices)

## Context
Beginners' sketches use a handful of libraries. They must be there without an install step, compile in
seconds on the free server, and the parts they drive must behave as the library expects.

## Decision

### 1. Fourteen libraries, installed in the compile image only
`apps/compile/docker/libraries.txt` lists each one with its exact version and licence; the image build
installs and precompiles exactly those (ADR 031). Servo, Stepper and LiquidCrystal are LGPL-2.1.
Owner's decision 2026-12-27: LGPL libraries may be in the image on the compile server, never in this
repository, which stays MIT / Apache-2.0 / BSD. Left out: AccelStepper, Keypad and hd44780 (GPL),
NewPing (its own licence), and the *LiquidCrystal I2C* without a licence; `LiquidCrystal_I2C` 2.0.0
(MIT) has the same calls.

At 0.1 CPU: Blink ≈ 4–6 s (unchanged), Servo ≈ 5 s, LiquidCrystal_I2C 7–10 s, the others 4–11 s.

### 2. The servo is a circuit part that measures its pulses
A servo has no bus: it measures how long its signal is HIGH. So `motor.servo` is an ordinary part of
the circuit and works with a board, a function generator or anything else that makes pulses.

- 544 µs = 0° and 2400 µs = 180° by default, as Arduino's Servo library sends; both can be changed.
- Turns 60° in 0.12 s at 4.8 V, in proportion to its supply; stops below 3.5 V.
- Draws 6 mA at rest and 150 mA more while it turns (at 4.8 V).
- Holds its place when no pulse has come for 0.1 s (`detach()`), and before the first pulse at 90°.
- Pulses under 0.3 ms or over 3 ms are ignored.

Not modelled: load, inertia, dead band, stall current (Day 75). A real servo's rest position is
wherever it was left; ours starts at 90°.

### 3. The text display is an HD44780 behind a PCF8574
`devices/hd44780.ts` models the controller's instruction table (two lines of 40 characters, own
characters, cursor, blinking, scrolling, reading back) in 4-bit mode behind the usual I2C backpack:
address 0x27 or 0x3F, 4.5–5.5 V, 1.5 mA and 20 mA for the backlight. Its letters are our own font,
with the signs of the A00 character ROM that differ from ASCII.

Not modelled: busy times (a sketch that writes too fast works here and may not on a real display),
the contrast screw, the ROM's katakana.

### 4. Built-in programs
As for every board feature, *Servo knob* and *LCD text* run without the compile service, written in our
own assembler; beside each is the sketch that does the same with the library.

### 5. The Libraries window and one example for every library
`mcu/libraries.ts` lists the installed libraries, plus Wire and SPI of the core, with what each does in the
studio today; a library whose device is not a part yet says so. A test compares the list with
`libraries.txt`. *Add* writes the `#include` lines into the file on screen as one undo step. *Example* opens
a separate project, never replacing the person's sketch.

Eight small circuits (`examples/library-examples.ts`) are not in the gallery: they have no built-in program
and need the compile service. In CI, `compiled-sketches.compile.test.ts` compiles the example of every
library (eleven sketches) on the image at 0.1 CPU and runs the program on the emulated board in its
circuit: angles, texts, LEDs and serial output, with no warning. No compiled library is stored in the
repository.

## Consequences
- 40 parts, 29 examples in the gallery, 8 library examples.
- A new library needs a line in `libraries.txt`, the header in `precompile-libraries.sh`, an entry in the
  list and an example with its check.
- The servo costs no measurable speed (≈ 2 solver steps a millisecond with or without it).
- `Servo.h` uses Timer1, so `analogWrite` on pins 9 and 10 stops while it is used, as on a real Uno.
