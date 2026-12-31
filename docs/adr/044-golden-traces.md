# ADR 044 — Golden traces: every example sketch moves its pins as recorded

- Status: proposed (Day 49, half 1)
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
  is one entry: `[1739, 816, 1224, 391]` is 391 changes, 816 µs HIGH and 1224 µs LOW in turn. Ten sketches take 7 KB,
  and a person can read and review them.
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

## Not yet (half 2)
Three more sketches and the traces of the other ten; displays on I2C and SPI move their pins too often for a list
of changes and need a shorter form.
