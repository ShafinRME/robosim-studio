# ADR 042 — Arduino sketches (C++) on the Raspberry Pi Pico

- Status: accepted (Day 47, 2026-12-31)
- Deciders: Claude (technical design, under the owner's industry-standard rule); owner (review)
- Builds on: ADR 029 (co-simulation, Intel HEX), ADR 031 (compile service), ADR 032 (Code panel),
  ADR 038 (libraries), ADR 041 (Pico)

## Context
Day 47: "arduino-pico core added to compile service", done when a C++ sketch runs on the Pico. The Pico
runs MicroPython since Day 46, without any server; a sketch needs a compiler, as on the Arduinos.

### Findings (Step 1, 2026-12-30, on GitHub's machines)
- The core: arduino-pico 6.5.0 by Earle F. Philhower III, **LGPL-2.1**; inside it the Pico SDK (BSD-3) and
  others. Its compiler: arm-none-eabi-gcc 16.1 (GPL-3.0). As with the Arduino core (ADR 031, and the owner's
  decision of Day 43) both stay in the image on the server; nothing of them enters this repository, compiled
  programs included. A program compiled from a sketch belongs to its writer.
- As installed: 1.5 GB, half of it a RISC-V compiler. Untrimmed, a sketch took ≈ 23 s on 0.1 CPU and
  512 MB (Render's free plan), 91 MB of memory at most: **it fits, without a paid plan**.
- Trimmed as below (≈ 0.6 GB): **≈ 14 s** on the same limits; an Uno sketch in the same image ≈ 3 s, as before.
  These times are from GitHub's fast machines. With the same limits on the owner's laptop: Pico 33–51 s, Uno ≈ 11 s.
  Render lies between them (Uno 5–8 s, ADR 031), so 20–35 s are to be expected there until it is measured.
- The compiled programs ran on the emulated chip at once, with our own boot ROM.

## Decision

### 1. One service, one image
The Pico is one more board of `POST /compile` (`raspberry-pi-pico`): same limits, queue, cache, source guard,
clean environment. Its compiler tools run under the same `ulimit` wrappers.

Its compiler is larger, and the first compile after a start reads it from disk: over a minute on a slow one.
So the service warms up both compilers when it starts, unless someone waits already, and one compile may take
120 s instead of 60 s. The 60 s of processor time for each compiler step stay as they were.

### 2. A small, fixed toolchain
- `docker/pico-index.mjs`: the core's package index, taken from its release and checked by SHA-256, is cut to
  one version and one compiler. arduino-cli checks the core and the compiler by the checksums in it.
- `docker/pico-core.sh`: removes other chips, documents, tests and the libraries for hardware a plain Pico
  does not have (Wi-Fi, Bluetooth…). EEPROM, SPI, Servo and Wire stay.
- The core runs three Python scripts and picotool on every compile. Their results are the same each time
  for our one board, so they are made once at image build and copied (`platform.local.txt`): faster, and
  **no Python on the server**. The program comes as Intel HEX, the format the studio reads for every board.

### 3. 125 MHz
The core's default is 200 MHz since version 5. We compile for 125 MHz: the speed of the studio's Pico and
of MicroPython on it, and a third less work for the emulator in a loop that never waits. `delay`, `millis`,
PWM and `tone` do not depend on it.

### 4. On the emulated chip
- The HEX lies in the flash from its start (`flashStart` in the board file); a program for another chip is
  refused with a plain message. MicroPython's file is not loaded for a board that runs a sketch.
- The chip says it is revision B2, as every Pico since 2021. rp2040js says B1, and the USB code then takes
  GP15 for a moment at every start, to work round a fault of that revision.
- Our boot ROM (ADR 041 §2) now has the double-precision table too: a C++ sketch uses it for `sin(x)` and
  for printing any decimal number. MicroPython never asked for it.
- `Serial` is the USB port, as on the real board: any speed. What a sketch prints before the computer has
  connected is lost there too; `while (!Serial);` waits for it.
- The Inspector uses the sketch's words: `analogRead` 0–1023, `analogWrite` 0–255.

### 5. Python and C++ side by side
A Pico may have **both** programs in the project: its Python files and a sketch. The file name tells which
one an edit means. The Code panel has a switch *Python | C++*; Upload puts the shown one on the board. So
changing the language never loses work, and the same task can be compared in both. Project format 11.

### 6. PIO in the chip's time
The core makes `Servo` pulses and `tone` with the chip's programmable pins (PIO). rp2040js executes their
instructions by the browser's timers, not by the chip's clock: pulses had no defined length, and a sketch
with a servo ran at 1/15 of real time, waiting for a queue that never emptied. Our `rp2040/pio.ts` keeps
rp2040js's instructions but gives each state machine its own time, in processor cycles:

- Only instructions that can be noticed from outside (a pin, a queue, an interrupt) are executed at their
  moment, by an alarm of the chip's clock. Counting and jumping between them is worked out at once.
- A counting loop is taken in one step: as long as no jump in it can turn, all its rounds are alike. A servo's
  20 ms cost about ten steps instead of 2.5 million cycles.
- Checked against rp2040js step by step, for random programs, to the cycle. Python's `rp2` gains the same.
- Also mended: changing how the queues share their room empties them (`servo.write` relies on it), and an
  instruction from the processor goes before a waiting one.

A pin's interrupt now sees an edge only where the level changes: rp2040js noted one each time a level was set.

### 7. The same sketches, the same libraries
CI compiles and runs seven gallery sketches, unchanged, on all four boards, and every library's example on
the Pico too. All fourteen libraries work there; those for I2C and SPI only compile until virtual devices
are on the Pico's buses. The differences CI shows are the real board's: `LED_BUILTIN` is not pin 13, its
`Servo` sends 1000–2000 µs, and what is printed before the computer has found the USB port is lost.

### 8. A faster compile
On 2 processors a Pico sketch took 4.2 s, and the time went into reading, not compiling:

- `boards.txt` describes 158 boards in 47,596 lines and is read at every compile: cut to ours.
- `Arduino.h` brings in half of the Pico SDK: precompiled at image build with exactly the core's own options
  (1.0 s → 0.1 s for the sketch). The image is not built if the compiler would not take it.
- No debug information, and the libraries are precompiled for this chip as for the Arduinos.
- arduino-cli walks through all 13,884 files of the core each time: once the core is built, a third is left.

With the limits of Render's free plan on the owner's laptop, one after the other: 29 s before, **22 s** after
(an Uno sketch 4–6 s); the warm-up after a start 58 s before, 26 s after. Busy with other work the laptop
takes two to three times as long. On GitHub's faster machines nothing changed: about 14 s before and after.
**On Render's free plan (2026-12-31): Blink 10.6 s, a sketch with Servo 18 s**, an Uno sketch 2.0 s.

## Not yet
- I2C and SPI devices (ADR 041 §9) and the second core (`setup1`, `loop1`).
