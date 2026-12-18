# ADR 029 — Arduino Uno in the circuit: avr8js chip runner, board part, co-simulation

- Status: accepted (Day 34)
- Deciders: Claude (technical design, under the owner's industry-standard rule); owner (review)
- Builds on: ADR 028 (board files, pin model, co-simulation timing), ADR 014 (transient engine),
  ADR 017 (live values), ADR 006 (simulation worker)

## Context
Day 34 puts the ATmega328P emulator (avr8js 0.21.1, MIT, no dependencies, audit clean) into the
simulation worker and joins it to the circuit: done when a pre-built `blink.hex` blinks an LED in
the circuit. There is no compiler yet (compile service: Day 36).

## Decision

### 1. Programs: strict Intel HEX, built-in programs from our own source
- `mcu/hex.ts` reads Intel HEX as untrusted input: ≤ 1 MB, every line checked (start code, hex
  digits, length, checksum), record types 00–05 only, every byte inside the flash, no byte written
  twice, exactly one end record. Faults are plain sentences with the line number.
- **No compiled Arduino-core binary is shipped.** The Arduino core is LGPL-2.1; a `blink.hex`
  compiled from it would carry that licence into our MIT repository (the same reason ngspice is not
  shipped, ADR 024). The built-in Blink is written in AVR assembly with our own small assembler
  (`mcu/avr-asm.ts`, encodings from the AVR Instruction Set Manual) and keeps time exactly as the
  Arduino core does: Timer0 at clk/64 in fast-PWM mode, overflow every 1.024 ms, `millis += 1` and
  a fraction of 3/125 per overflow (`wiring.c`'s algorithm, re-implemented). Its HEX text is built
  from that source at run time (`BUILT_IN_PROGRAMS`), so it always matches its source.

### 2. The chip runner (`mcu/avr-chip.ts`)
CPU, Timer0/1/2 and ports B/C/D of avr8js, created from the board file (ADR 028 §1). It runs to a
cycle, optionally stopping right after the instruction that changed a pin's drive; drive changes
are read from DDR/PORT and the PUD bit (MCUCR.4) through avr8js port listeners. Its cycle counter is
the clock: `millis()` error over 2 s of 250 ms Blink < 0.06 %; each edge within 1.1 ms (`millis`'s
own resolution) of the ideal time.

### 3. The board as a schematic part (`board.arduino-uno`)
- Pins and positions follow the headers: power and analog left, digital 0–13 right. Category
  "Microcontroller boards". Designator prefix A.
- **Driven properties.** A new property flag `driven` (component model, ADR 007): set only by the
  running program, never saved, never shown in the Inspector, never edited; always a live number.
  The board's `drive` packs two bits per I/O pin (input, INPUT_PULLUP, LOW, HIGH). The worker sets
  it with the live-change path (ADR 017); the studio cannot (the host refuses it).
- **Electrical model** (Day 34): every pin a Norton source **to the board's own GND**: an output
  25 Ω to 5 V or 0 V, INPUT_PULLUP 35 kΩ to 5 V, an input a 1 GΩ leak; 5V from USB (0.1 Ω), 3V3
  from the regulator (1 Ω), RESET 10 kΩ pull-up. GND is the board's reference pin: in a circuit with
  no ground symbol it is 0 V (like a meter's COM, ADR 015); with one, it must be wired, exactly as
  on a real board (an LED to a ground symbol stays dark until the board's GND joins it). GND is the
  one pin that warns when left open. The saturating driver, Schmitt input, clamp diodes and current
  warnings of ADR 028 §2 join on Day 35 (pin bridge).
- Programs: Inspector **Program** = Blink (built-in), Program file (.hex) or No program; a part
  saved without a choice runs the default (Blink).

### 4. Co-simulation (`mcu/cosim.ts`), as ADR 028 §3 decided
Chips and circuit share the simulation worker. Each chip runs one input quantum (1 ms) ahead; every
drive change is applied to the circuit at its own time (circuit `advanceTo`, then `setProps`).
Changes within 0.5 µs (8 cycles) of each other are applied together: `pinMode` then `digitalWrite`
a few instructions apart is one edge to every part we model, and the shortest PWM pulse (4 µs)
stays whole. A circuit with a board runs at time scale 1 (real time). At most 4 boards per
circuit. Measured in the studio on the i7-8550U: 5.035 s of circuit time in 5.000 s of wall time.

### 5. Engine fix found on the way (transient, ADR 014)
After a live change the first step was `span × 1e-6`. A short span late in a run (a pin change at
t = 40 s, 5.75 µs before the next sync) made it smaller than the smallest step the time allows
(t × 1e-12), and the run stopped with "no convergence" — in the studio after 41 s of Blink. The
first step now has a floor of 16 × that minimum. This also closes ADR 028's open issue "a 62.5 ns
step right after a live change does not converge" (same cause). Regression tests in
`transient.test.ts` and `cosim.test.ts` fail without the fix.

### 6. Program files, Reset board, speed (half 2)
- **Program file (.hex).** Loaded in the Inspector, parsed at once (same strict loader), kept per
  project and part **for the browser session only**: saved programs come with sketches and the
  compile service (Days 36–37), so the project format is not changed twice. The worker takes the
  files with `loadCircuit` and checks them again (≤ 4 files, ≤ 1 MB each, untrusted). A board set to
  "Program file" without one runs nothing and Run says so.
- **Reset board** = the board's reset button: a new CPU from reset with the cycle counter kept, so
  the program restarts (all pins inputs, then its own start) while the circuit's time goes on.
  Stop still restarts everything from t = 0.
- **Speed.** avr8js runs about 1× a real Uno on an i7-8550U (Node: 10–17 MHz depending on load;
  the owner measured 55–63 % in the dev server, ≈ 80 % with the production build). Program time is
  the chip's cycle count, so it is always exact; the status bar shows the measured pace (5 s
  window) as **Speed NN %** instead of "Behind". A table / switch dispatcher generated from
  avr8js's own decoder was built and measured: 6–10 MHz against avr8js's 10–12 — the if-chain is
  not the bottleneck (V8 compiles it well; the instruction bodies and the per-instruction tick
  are). Not shipped. A faster core of our own (decode once, lazy flags, differential-tested
  against avr8js, avr8js peripherals kept) is the remaining option: proposed to the owner as a
  plan change before Day 39.
- **Frame budget.** The editing frame-budget test (ADR 027) gains the case "editing while an
  Arduino sketch runs" (idle, drag the LED, pan) under the same 55 fps / p95 20 ms limits.

## Consequences
- The studio can run a program on an Arduino Uno and see it in the circuit in real time.
- The board's breadboard footprint is a lead fan for now; a real board drawing comes with the
  board views.
- Day 35 (pin bridge) adds inputs (the circuit read back into the chip at each quantum), the
  ADR 028 §2 pin model and its warnings, and the edge fast path.
