# ADR 046 — ESP32 PWM: the LEDC hardware in simulated time

- Status: accepted (Day 54), owner's review with the Day's test
- Deciders: Claude (design, under the owner's industry-standard rules); owner (review)
- Builds on: ADR 034 (PWM is real switching), ADR 036 (accuracy), ADR 045 (virtual ESP32)

## Context
On an ESP32 `analogWrite`, `tone`, servos and the `ledc…` functions all use one piece of hardware, LEDC. Sketches
choose its frequency and resolution themselves, usually 1 to 5 kHz: up to ten times the edges of an Uno.

## Decision

### 1. The hardware is modelled, not the functions
`packages/core/src/mcu/esp32/ledc.ts`: 16 channels, two to a timer, 8 timers.
- A timer counts an 80 MHz clock, or 1 MHz when that is too fast, through a divider of 10.8 bits. A frequency and a
  resolution that no divider gives are refused, as on the chip (5 kHz: at most 13 bits).
- A channel is HIGH from the start of its period until its duty. 0 is always LOW, 2^resolution always HIGH.
- A new duty counts from the next period. A fade runs by itself.
- Every edge has its own time, computed from the timer's start: it cannot drift, and a computing sketch does not
  move it (within 25 ns, one branch). The core's functions now stop exactly at the end of their time budget.

### 2. The functions, from Espressif's documentation (release 4.0)
`ledcWrite` takes 0 to 2^bits inclusive; `analogWrite` 0 to 2^bits − 1, its top value being always on. Where the
documentation is silent we chose, and the choice may differ from a real board:

| Not documented | Here |
|---|---|
| Which channel `ledcAttach` takes | one with a timer of its own; after eight, one whose timer has the same settings |
| Duty of a newly attached pin | 0 |
| `analogWrite` without settings | 1 kHz, 8 bits |
| `digitalWrite` on a pin with PWM | does nothing, and the Console says so |
| A tone with a duration while another plays | waits for its turn; `noTone` ends all |
| The pin after `ledcDetach` or `noTone` | an input |

`ledcFadeWithInterrupt` comes with the interrupts (Day 59).

### 3. What goes wrong is said in the Console
These are silent on a real board, and each is a common question on the internet: `ledcWrite` with a channel number (old
sketches), too many bits for the frequency, two frequencies on one timer, `digitalWrite` on a pin with PWM, a second
pin with `tone`, PWM on GPIO 34 to 39.

### 4. Speed: a pin edge that came before is looked up
Each edge built the board's part anew and solved the circuit again, 130 to 280 µs.
- **The part** is kept for each drive (only properties the program drives, only parts without stored state).
- **The solution** is kept in circuits without memory (no capacitor, coil, motor or source): the same change from the
  same solution gives the same result. The solution *before* is part of the key, because two transistors that hold
  each other have two states, and the one before decides.

- **The pin checks** (currents, levels) skip the last four harmless states of a board's pins.

| Built-in Fade, 5 kHz, whole simulation (Node, i7-8550U) | before | now |
|---|---|---|
| LED | 0.7× real time, with the first two already in | 3.8× |
| LED and a button (the pins are looked at after each edge) | – | 1.7× |
| LED and 10 µF | – | 0.1× |

- With a capacitor or coil each edge starts a real transient of about ten steps, and nothing can be looked up. Such
  circuits stay far below real time above about 1 kHz; the status bar shows it.

### 5. Above 100 kHz the wave is drawn slower
A whole number of times slower, same duty, with a note in the Console. Brightness and means are right, ripple looks
larger. Without it one sketch line (`ledcAttach(4, 40000000, 1)`) would hold the worker for seconds.

### 6. The Inspector shows a PWM-driven LED as it looks
The screen takes its picture at whole milliseconds, and so always at the same moment of a 1 or 5 kHz period: a lit LED
read "0 A, 0 %". Brightness (and every other *percent* a part averages) is now the average while the value changes twice
within 60 ms (a slow blink still reads 0 % or 100 %), and an LED has a row *Average
current*. Voltage and current stay the values of the instant, as ADR 034 §4 decided.

### 7. Our own ESP32Servo
The library everybody uses is LGPL-2.1, and its code would end up in the modules we keep in the repository. Ours is written
from its README: `attach` (544 to 2400 µs, 1500 µs until something is written), `write`, `writeMicroseconds`, `read`, `detach`,
`setPeriodHertz`, `setTimerWidth`; 50 Hz at 16 bits, steps of 0.3 µs. Of its class `ESP32PWM` only `allocateTimer` is there,
and does nothing: a sketch that uses more of that class does not compile.
`#include <Servo.h>` is refused with the line to write instead, and blocks write the right one: whether Arduino's own library
supports an ESP32 depends on its version and the core's.

## Consequences
- Every board gains from §4, not only the ESP32.
- `setProps` keeps at most 16 devices a part and 32 solutions a run.
