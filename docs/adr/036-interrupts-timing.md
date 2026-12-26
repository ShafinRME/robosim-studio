# ADR 036 — Interrupts and timing: the circuit answers the chip in time

- Status: accepted (Day 41)
- Deciders: Claude (design, under the owner's industry-standard rules); owner (review)
- Builds on: ADR 016 (sources), ADR 028 (< 0.1 % timing), ADR 029 (chip and worker), ADR 030 (pin bridge), ADR 034 (PWM), ADR 035 (ADC)

## Context
`attachInterrupt` makes the *moment* a pin changes matter to a program. Until now the chip looked at
its input pins once a millisecond. ADR 034 §6 also left the PWM motor example at ≈ 0.05× real time.

## Decision

### 1. Two accuracies for a run: `reference` and `interactive`
Of ≈ 440 steps per PWM period of the motor example, about 150 followed ±50 µA that the winding's
snubber still rang with after its 160 mA had died away, and 50 to 60 per edge followed the L/R curve
to 1e-5.

- **`reference`** (the default): every checked value to 1e-5 of itself. All ngspice comparisons use it.
- **`interactive`** (chosen by `accuracyFor` when a board is in the circuit): 3e-4 of the largest
  value that part had lately (peaks fade over 50 ms). Larger steps let the trapezoidal rule ring on
  a coil that is cut off, so a step that swings to and fro is redone with two backward-Euler steps.

| Motor example, first 0.4 s | reference | interactive |
|---|---|---|
| Speed | 931.68 rpm | 931.12 rpm (0.06 %) |
| Mean current | 37.1041 mA | 37.1057 mA |
| Peak current | 159.026 mA | 159.035 mA |
| Steps per PWM period, with rejected ones | ≈ 440 | ≈ 74 |
| Real time, Node | ≈ 0.065× | ≈ 0.5× |

In the studio the example runs at 21–30 % (was 6–8 %). It is **still slower than real time**: what is
left is the chip emulator (a quarter to a half of the time) and the edges' own transients.
Tried and rejected: letting steps grow 4× at once (up to 0.8 % speed error), a predictor as Newton's
first guess and a looser Newton tolerance (no measurable gain).

### 2. The circuit answers a pin change at once
- After its own pin change a chip waits for the circuit when it has an input that could show it (a
  pull-up, or a wired digital input). Before, `pinMode(2, INPUT_PULLUP)` followed by `digitalRead`
  gave LOW, and `attachInterrupt` fired once by itself. Programs without such inputs pay nothing.
- A generator's edge was blurred by 1e-9 of its period; a run whose first step was shorter than that
  stopped with "could not continue". The blur is now 1e-12 (plus rounding), and the first step after
  an edge is always longer than it.

### 3. Interrupts: look when it matters
The chip learns a pin's level only when the circuit is looked at. So while a board has a wired (or
pulled-up) digital input, or its interrupts are on (EIMSK, or a PCICR group with pins in its PCMSK):

- a source's edges are met **exactly**, unless they come closer than 2 µs;
- a voltage on its way to the pin's threshold is looked at every **20 µs**, or less often while its
  slope says it is far from it;
- nothing moving, or a circuit that cannot change by itself: once a millisecond, as before.

A square or PWM source into resistors, LEDs and pins is constant between edges, so only its edges are
solved (`Device.holds`). The test circuit (a button on D2, 100 Hz on D3) first took 26 s for 4.2 s;
in the studio it now runs at 70–100 % of real time.

This holds without interrupts too, because a program may time a pin by watching it: `pulseIn`, or a
loop around `digitalRead` and `micros`. With a stale level it would measure part of a pulse. Measured
with the compiled Arduino `pulseIn`: a 10 µs pulse reads 10–11 µs, half a period of 333 Hz reads
1490–1496 µs (1501.5 µs; Arduino's own arithmetic), the board's own `analogWrite(9, 64)` 506–513 µs
(512 µs). Cost: none for a button alone or beside a 1 kHz RC circuit; a 20 kHz source beside a button
takes about 1.4 times the solver steps.

**Pin-change interrupts** (PCINT, any pin; used by many libraries) run in avr8js, with two repairs in
our hooks: it took a write to PCMSKn as the interrupt's enable bit and ignored writes to PCICR, so a
group was on with the wrong register. Now PCICR switches the groups, and a change noted while a
group was off interrupts when it is switched on, as on the chip.

A button is a live change and reaches the chip at the next frame of Run, as before.

### 4. Timing
Measured against the emulator's cycle counter with PWM and the serial port running: Timer0's count
(`millis`, `micros`) within 1 µs over a second and without drift; a counted loop
(`delayMicroseconds`) exact to the cycle. The compiled Arduino sketch: `delay(250)` = 250.010–250.012 ms
(0.005 %). `delayMicroseconds(100)` measures 102.3 µs *including* the `digitalWrite` beside it. No
clock tolerance is modelled: a real Uno's resonator is slightly off, ours is exact.

### 5. Contact bounce
A push button has *Contact bounce* (time, 0–50 ms, default 0 = ideal, so saved circuits do not change).
Above 0, a press or a release opens and closes the contact three more times within that time, at fixed
shares of it (8, 20, 36, 52, 74 and 100 %): the pin sees 7 changes. Fixed, not random, so a run can be
repeated and tested. The device learns the moment of its change from `setProps` (`changedAt`) and gives
its edges to the solver like a source. DC results never bounce.

Example 22 *Arduino: Button interrupt (debounce)* shows it: `attachInterrupt(…, CHANGE)`, a press counts
after 20 ms of quiet, its `micros()` time printed. The built-in program (own assembly) and the compiled
sketch print the same presses and changes, their times within 0.1 ms.

## Consequences
- Circuits without a board, and every ngspice reference test, keep the `reference` accuracy.
- The PWM motor stays below real time; going further needs a faster chip core (owner decision
  2026-12-22: not now) or a switch-level model inside a PWM period.
- Interrupts, polling loops and `pulseIn` on a pin with a smooth signal (a sine, a charging capacitor) are up to 20 µs late.
