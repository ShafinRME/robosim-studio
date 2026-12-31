# ADR 044 — Golden traces: every example sketch moves its pins as recorded

- Status: accepted (Day 49)
- Deciders: Claude (technical design, under the owner's industry-standard rule); owner (review)
- Builds on: ADR 026 (examples and their checks), ADR 031 (compile service), ADR 040 (pin recording)

## Context
Day 49: "20 example sketches with golden pin-trace tests in CI", done when all traces match. The examples have
checks at single moments ("at 1.05 s the LED is off"). A fault between two checks goes unseen: a pulse too long, a
change too many, a timer that drifts. A recording of *every* change of *every* pin sees it.

## Decision

### 1. What is recorded
The sketch is compiled by the real compiler and runs on the emulated Uno in its own circuit; buttons and knobs are
moved at fixed times. Kept are, for each pin, the times of its level changes, and the text it wrote.

- One small JSON file for each sketch (`apps/web/src/app/studio/code/golden/`), times in microseconds. A rhythm
  is one entry: `[1739, 816, 1224, 391]` is 391 changes, 816 µs HIGH and 1224 µs LOW in turn. A person can read
  and review them.
- **Displays:** the bits of the I2C and SPI ports are not on the simulated pins (ADR 040 §4), so a list of changes
  would say nothing about them. Kept instead is what the display *shows* at some moments: its characters, or its
  pixels drawn in half blocks. A wrong byte is a wrong pixel or letter, and the picture can be reviewed by eye.
- Only pin names, times and text. No compiled program is in the repository: it would contain the Arduino core
  (LGPL-2.1, ADR 031 §1).

### 2. How exact
The emulator repeats itself to the clock cycle, so two runs of one program are equal. The comparison allows
**20 µs** at each change: a new compiler version may move an instruction, and that is no fault. A wrong delay, a wrong
duty (one step of `analogWrite` is 8 µs per period, and it shifts every following change) or a missed interrupt
is far outside. The text must be the same to the letter.

### 3. What a failure says
Which pin, which change, when, and by how much: *D13 went LOW at 501.005 ms, 1.000 ms too late (change 2 of 4)*. At
most three for each pin.

### 4. Changing a golden trace
`pnpm golden [name]` records anew, on a developer's machine with the compile service running. The difference is
reviewed in git, and the commit says why it is right. CI never records.

A recording is only as good as its first review: each new one is checked by hand against the sketch and the
datasheet (periods of `tone` and PWM, pulse lengths, segments of a digit), and the examples keep their physical
checks (currents, voltages) beside it.

### 5. Sketches without a built-in program: Run uploads first
The first examples each have a hand-made machine program beside their sketch, so that Run works without a server.
That does not scale to every new sketch. New examples are only a sketch, and **Run compiles and uploads it when the
board has none yet**; then the circuit starts. This also helps everybody's own first sketch, which until now needed
Upload before Run did anything. A sketch edited after its upload still runs as uploaded, as before, and says so.

If it does not compile, the circuit does not start, and the Console says why.

### 6. Proof that it catches mistakes
Seven sketches are broken on purpose in every CI run, and each must be caught with the right sentence: a phase
1 ms too long, a brightness one step of 255 too high, one wrong segment, no hysteresis, a timer that does not begin
anew, a wrong letter on the display, a wrong character on the serial port. A test also demands a golden trace for
every sketch for the Uno in the gallery, so that a new example cannot be forgotten.

### 7. Time in CI
The compile service is measured at Render's 0.1 CPU by its smoke test. The traces do not depend on its speed, so it
gets two CPUs after that.

## Consequences
- 20 traces for the 20 sketches on the Uno. The Nano's and the Mega's examples are the Uno's button sketch, the
  Pico's are tested on their own (ADR 041, 042), and the block programs by ADR 043.
- A change to timers, interrupts, ADC or the scheduler that moves a pin by more than 20 µs now fails, with the pin
  and the moment. If it is right, `pnpm golden` and a reason in the commit are the way.
- Not seen: what happens on the bus itself (order of bytes, repeated messages) as long as the picture is the same.
