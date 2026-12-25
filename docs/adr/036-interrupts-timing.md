# ADR 036 — Interrupts and timing: the circuit answers the chip in time

- Status: proposed (Day 41, half 1; pin-change interrupts and `pulseIn` follow in half 2)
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
The chip learns a pin's level only when the circuit is looked at. So with interrupts on (EIMSK or
PCICR set; the chip stops where the program sets them):

- a source's edges are met **exactly**, unless they come closer than 2 µs;
- a voltage on its way to the pin's threshold is looked at every **20 µs**, or less often while its
  slope says it is far from it;
- nothing moving, or a circuit that cannot change by itself: once a millisecond, as before.

A square or PWM source into resistors, LEDs and pins is constant between edges, so only its edges are
solved (`Device.holds`). The test circuit (a button on D2, 100 Hz on D3) first took 26 s for 4.2 s;
in the studio it now runs at 70–100 % of real time.

A button is a live change and reaches the chip at the next frame of Run, as before.
Contact bounce is not modelled: one press is one FALLING edge.

### 4. Timing
Measured against the emulator's cycle counter with PWM and the serial port running: Timer0's count
(`millis`, `micros`) within 1 µs over a second and without drift; a counted loop
(`delayMicroseconds`) exact to the cycle. The compiled Arduino sketch: `delay(250)` = 250.010–250.012 ms
(0.005 %). `delayMicroseconds(100)` measures 102.3 µs *including* the `digitalWrite` beside it. No
clock tolerance is modelled: a real Uno's resonator is slightly off, ours is exact.

## Consequences
- Circuits without a board, and every ngspice reference test, keep the `reference` accuracy.
- The PWM motor stays below real time; going further needs a faster chip core (owner decision
  2026-12-22: not now) or a switch-level model inside a PWM period.
- Interrupts on a pin with a smooth signal (a sine, a charging capacitor) are up to 20 µs late.
