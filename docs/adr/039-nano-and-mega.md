# ADR 039 — Arduino Nano and Mega 2560

- Status: accepted (Day 44)
- Deciders: Claude (design, under the owner's industry-standard rules); owner (review)
- Builds on: ADR 028–029 (boards, chips), ADR 034–037 (PWM, ADC, interrupts, I2C and SPI)

## Context
The same sketch must run on the Uno, the Nano and the Mega. The Nano has the Uno's chip in another case;
the Mega's ATmega2560 has other ports, six timers, four serial ports, eight interrupts and 256 KB of flash.

## Decision

### 1. A chip is data
`mcu/avr-chips.ts` describes each chip: ports, timers, serial ports, SPI, I2C, ADC, interrupts, with
their registers and vectors. `avr-chip.ts` builds the emulation from it and holds no Uno address any
more. Pins are found by port and bit in the board file (`mcu/boards/*.json`), so SDA is A4 on an Uno and
20 on a Mega without a special case. Pins and vectors were checked against the Arduino core's own tables
and with a sketch compiled by that core: all 70 pins of the Mega in order, A0, A7, A8 and A15, the 2.56 V
reference, the six interrupts, the four serial ports, I2C, SPI, tone and PWM on 15 pins.

### 2. One part factory
`parts/avr-board.ts` makes the three parts from their board file and a pin layout. A6 and A7 of the Nano
are a pin kind of their own, `analog`: inputs of the ADC with no port, so only `analogRead` can use them.
The Mega's pins stand on all four sides, so that the drawing fits a laptop's canvas with its labels.

### 3. More pins than one number can hold
A part keeps what its pins drive in numbers, two bits a pin. One number holds 24 pins exactly; the Mega
uses three (`drive`, `drive2`, `drive3`).

### 4. Not modelled
- What `Serial1`, `Serial2` and `Serial3` send reaches no other part or board; they take the time they
  should and their pins are HIGH at rest, so a sketch that uses them runs on.
- The 10 kΩ pull-ups the Mega has on 20 and 21, and the LED "L" that loads the Nano's pin 13 when that
  pin is an input.
- The Nano's 5V pin gives about 4.7 V on USB (its diode); ours gives 5 V.
- The ADC's differential inputs (0 V).

### 5. Timers that wake only when something happens
avr8js counts every tick of every timer: 1.5 million events a second on a Mega. `mcu/avr-timer.ts` lets
its timer sleep until the next compare match that an output or interrupt waits for, or a turning point of
the period; reading or writing a register first counts up to the present cycle. Events fall about 250
times; measured speed rises 12–20 %, since most time goes into the instructions. It also mends fast PWM on
the third compare unit, which avr8js 0.21.1 never sets HIGH. A test runs both side by side with random
settings and compares every edge, count, flag and interrupt.

### 6. Built-in programs
All of the Uno's run on the Nano. The Mega has *Blink*, *Button* and *Serial echo*, assembled for its
vectors, RAM and pins; for the rest it takes compiled sketches.

### 7. On the breadboard
The Nano plugs in across the channel with its real pin order; its second GND and RESET join the first
inside the part. The Mega stays beside the breadboard like the Uno. Its 77 leads need the full-size
breadboard, and the studio offers only the half-size one so far: wire a Mega in the schematic.

### 8. Compiled for each board
The compile service knows the three boards (Nano with the ATmega328P, new or old bootloader alike). The
image holds the Arduino core for each and every library twice, for the ATmega328P and the ATmega2560; the
link flags of a library name the chip's folder through `{build.mcu}`, which arduino-cli fills in. In CI
`compiled-sketches.compile.test.ts` compiles seven sketches of the gallery, unchanged, for all three
boards and runs them on each, and every library's example on the Uno and the Mega.

## Consequences
- 42 parts, 31 examples: the button example runs on each of the three boards.
- A new AVR board needs a board file, a layout and, if its chip is new, an entry in `avr-chips.ts`.
