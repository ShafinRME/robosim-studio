# ADR 040 — Logic analyzer

- Status: accepted (Day 45)
- Deciders: Claude (design, under the owner's industry-standard rules); owner (review)
- Builds on: ADR 029 and 039 (chips), ADR 033 (serial data to the studio), ADR 034 (PWM)

## Context
A program's work shows on its pins, often too fast to see: PWM, tones, a bouncing contact. The
oscilloscope draws voltages at the solver's steps; for a program the question is when a pin was HIGH, on
many pins at once and to the clock cycle.

## Decision

### 1. The chip records, always
`avr-chip.ts` notes every change of every I/O pin's level with the cycle it happened at: an output's own
level, or for an input what the circuit puts on it (what `digitalRead` would give). It records whether or
not the panel is open, so a fault can be looked at after it happened. Between two snapshots it keeps at most
32 768 changes; past that it says from when changes are missing, and the picture is shaded there.

An output's changes are exact to the instruction. An input's are as exact as the circuit hands them to
the chip: at the edge itself for a switch or a pin change, at most 20 µs late for a slow voltage that is
being watched, 1 ms otherwise (ADR 036 §3).

### 2. What the studio keeps
A pin has two levels, so its history is a list of times (`mcu/logic.ts`), at most 50 000 a pin (25 s of
fast PWM); the oldest go first. A recording stays after Stop and starts anew with the next Run.

### 3. Drawing and measuring
Drawing costs by the width of the picture, not by the number of changes: what is closer together than a
pixel is shaded. Frequency and duty are taken over the whole periods on screen, so they do not depend on
where the window cuts the signal. Cursors go to the level change near the click. The picture follows the
present until the person clicks or drags; then it holds still while the recording goes on.

### 4. Not recorded
The bits of the serial, I2C and SPI hardware ports: the circuit does not follow them either (ADR 033,
ADR 037 §2). Their pins show their level at rest.

### 5. Stepping from change to change
`Cosim.stepToChange` advances until one of the given pins changes its level; chip and circuit then stand at
that instruction, also in the middle of the scheduler's 1 ms step (the host holds the circuit there until Run
or the next step). It looks ahead 5 s of the circuit, or 4 s of real time. Stepping single machine
instructions was left out: without the sketch's lines beside them they say little to a learner.

LEDs and displays shine as they are at that very moment while it stands there: the 30 ms average of ADR 034
§4 would show the moment before, an LED dark at its pin's HIGH. Meters keep their average.

### 6. Proved on every PWM pin
A test drives all 27 PWM pins of the three boards at once, each with its own value, and reads frequency and
duty back from the recording. In CI the compiled *Potentiometer* sketch is read back on each board.

### 7. A correction in the emulator
avr8js 0.21.1 runs CBI in one cycle; the chip takes two. A pulse made with `cbi` was too short by 62.5 ns.
`ExactCpu` in `avr-chip.ts` adds the cycle.

## Consequences
- A new panel, *Logic Analyzer* (Alt+L), with *Timeline* and *Pins*.
- A snapshot carries the pin changes since the last one: a few dozen numbers for a PWM signal.
