# ADR 028 — Microcontroller Lab: board files, pin ↔ circuit bridge, co-simulation timing, PWM

- Status: accepted (Day 33). The owner's review of half 1 asked for an industry-standard,
  professional Arduino pin model: §2 was revised to the silicon's own structure (clamp diodes,
  saturating driver, Schmitt input, PUD, the board's on-board parts).
- Deciders: Claude (technical design, under the owner's industry-standard rule); owner (review)
- Plan reference: PLAN Day 33 "MCU architecture ADR" (the plan calls it ADR-003; ADRs 003–027 were
  used on Days 1–32, so it is 028). Owner accepted the Phase 1 review's plan adjustments on
  2026-12-17: the PWM model is decided here too.

## Context
Phase 2 runs real compiled firmware (Arduino Uno / Nano / Mega on avr8js, Raspberry Pi Pico on
rp2040js) on emulated chips wired into the simulated circuit. PRD 5.2: `millis()` / `micros()` error
< 0.1 %; usable on an 8 GB laptop with integrated graphics. The original RoboSim had no
microcontroller code: this is new.

### Findings (Step 1, measured 2026-12-17 on the owner-class laptop, i7-8550U)
- **Emulators.** avr8js 0.21.1 and rp2040js 1.4.4 (Wokwi): MIT, no runtime dependencies,
  `npm audit` clean, maintained (rp2040js updated 2026-12-16). Both fit the dependency rules.
- **avr8js speed** (ATmega328P + Timer0, median of 7 × 2 s of chip time, Node 22): 17–34 MHz
  emulated, i.e. **1.05–2.1× real time** (a real Uno runs at 16 MHz). A Celeron-class laptop
  (≈ 2.5× slower, ADR 027) would run the chip alone at ≈ 0.4–0.8× real time. The chip needs most of
  one CPU core; whatever the circuit does per chip event must be cheap.
- **Pin edges are the circuit's cost.** Today's transient engine (ADR 014) restarts integration at
  every source edge. The PWM-motor example (2N7000, 1N4007, DC motor) takes **≈ 200 accepted and
  30 rejected steps per edge at ≈ 0.1 ms per step**: 1 s of circuit time costs 24.9 s at 490 Hz PWM
  (0.04× real time) and 50.5 s at 980 Hz (0.02×). An Arduino pin edge costs the same kind of work.

## Decision

### 1. Board files (`packages/core/src/mcu/board.ts`, `mcu/boards/*.json`)
- One **JSON file per board**, format `robosim.board/1`, validated with zod (strict objects, limits
  on every list and string) plus cross-field rules: unique pin ids, port bits, Arduino numbers and
  aliases (an alias may not be another pin's id); a `pwm` pin names its timer, channel and
  frequency; `adc` its channel; `interrupt` its number; power pins their supply; a duplicate header
  pin (`same-as`, e.g. Uno R3 SDA / SCL = A4 / A5) points at a real pin; the built-in LED is an io
  pin; on-board parts sit on real pins; the VIN range lies within its limits. Errors name the field.
- A board says: chip (part, electrical profile, emulator, clock, flash / SRAM / EEPROM), logic
  voltage, built-in LED, every header pin (id, printed label, kind, port + bit, Arduino number,
  aliases such as `LED_BUILTIN`, functions), the **parts soldered on the board** (`onboard`, §2) and
  its **power limits** (`power`).
- PWM frequencies are those of the board's **default core setup** (Uno: Timer0 976.5625 Hz on D5 /
  D6; Timers 1 and 2 490.196 Hz on D3, D9, D10, D11), so the studio can tell the user what a pin
  will do before the sketch runs; the emulator still produces whatever the firmware configures.
- Boards are loaded and checked when the module loads (`BOARDS`): a broken file fails CI.
  Adding a board (Nano, Mega: Day 44; Pico: Day 46) is a data file, not code.
- Why JSON + zod rather than TypeScript objects: the format is language-neutral (the compile
  service and docs can read it), a future user-supplied board goes through the same checks, and
  zod is already our validator (ADR 007).

### 2. Pin ↔ circuit bridge (`packages/core/src/mcu/electrical.ts`)
The pin is modelled as the silicon is built (ATmega328P datasheet Fig. 14-1, "I/O pin equivalent
schematic"), with numbers from an **electrical profile** per chip (ATmega328P: Microchip
DS40002061 at 5 V, 25 °C; application note AVR182). This is the structure professional
mixed-signal tools use for a digital pin (IBIS-style driver + receiver + clamps), reduced to what
matters for learning.

| Part of the pin | Model | ATmega328P |
|---|---|---|
| Driver (`OUTPUT` HIGH / LOW) | rail behind a resistance that saturates: `I = I_sc·tanh(ΔV / (R·I_sc))` (smooth, Newton-friendly) | R = 25 Ω typical (datasheet: V_OH ≥ 4.2 V, V_OL ≤ 0.9 V at 20 mA → worst 40 / 45 Ω); I_sc ≈ 100 mA |
| Pull-up (`INPUT_PULLUP`) | Vcc behind a resistor; off when the global **PUD** bit (MCUCR.4) is set | 35 kΩ (20–50 kΩ) |
| Receiver (`INPUT`) | Schmitt trigger at the **typical** switching points, with hysteresis; the **guaranteed** band is flagged | rises at ≈ 2.6 V, falls at ≈ 2.2 V; guaranteed LOW ≤ 1.5 V, HIGH ≥ 3.0 V |
| Clamp diodes (every mode) | diodes to Vcc and GND | ≈ 0.6 V at 1 mA |

- **Reading:** the chip reads what a typical chip reads. In the guaranteed band (1.5–3.0 V at 5 V)
  the reading is flagged "undefined level — another chip may read the other value"; a floating
  input keeps its last value and warns "add a pull-up or pull-down, or use INPUT_PULLUP" (a real
  one reads noise: a simulator flags it, it does not fake it).
- **Harm is judged by current, as an engineer does** (issues in the ADR 012 style, never silent):
  driver current > 20 mA → warning (above the datasheet's test current), > 40 mA → "would damage a
  real chip"; **clamp-diode current** > 1 mA → warning (AVR182 keeps injection ≤ 1 mA), > 40 mA →
  "would damage" (or back-power the supply); group sums (C0–C5; B0–B5 + D5–D7; D0–D4: 100 mA each)
  and the 200 mA Vcc / GND totals. So 12 V through 10 kΩ is fine (0.64 mA, pin held at ≈ 5.6 V) —
  the textbook way to read a 12 V signal — while a 9 V battery straight onto a pin is damage.
- **Checked numbers** (unit tests): 20 mA → 4.49 V / 0.51 V; 1 kΩ load → 4.88 V; short → 96 mA;
  LED + 220 Ω ≈ 12 mA solved by the circuit simulator (12.6 mA in the co-simulation probe, §3);
  mains peak (325 V) through 1 MΩ < 1 mA (AVR182's own example), through 100 kΩ > 1 mA.
- **RESET** has no upper clamp diode on the real chip (12 V high-voltage programming): the board's
  RESET pin is built without one (Day 35).
- **The board's own parts are part of the model** (board file `onboard`, added to every
  simulation of the board). Uno R3: the "L" LED on D13 is driven by an LMV358 buffer (it does not
  load pin 13, unlike older boards); **D0 / D1 reach the USB-serial chip through 1 kΩ** (a circuit
  there fights Serial and uploads — warned); RESET 10 kΩ pull-up; AREF 100 nF to GND. **Power**
  (`power`): VIN 7–12 V recommended (regulator dropout below, heat above), 6–20 V limits; USB 5 V
  behind a 500 mA fuse; the 3.3 V pin gives at most 50 mA.
- Pico (Day 46) adds its programmable drive strength (2–12 mA) and 3.3 V levels as profile data.

### 3. Co-simulation timing
**Measured in a prototype** (avr8js + our transient engine + this pin model; LED + 220 Ω on D13):

| Probe | Result |
|---|---|
| `millis()` clock: Timer0 overflow interrupt, 10 s of chip time | 9 765 overflows vs 9 765.6 expected: **0.006 %** (only the unfinished last overflow) |
| Blink 1 Hz / 100 Hz / 1 kHz, circuit synced at every pin edge | 0.8–1.1× / 0.5–0.6× / 0.17–0.23× real time; LED 12.6 mA on, 0 off |
| Circuit steps per pin edge, resistive load | ≈ 20 (the engine restarts as carefully as for a motor) |
| One more step in the running engine | ≈ 0.1 ms (a full DC solve from scratch: 0.8 ms) |
| Advancing one chip cycle (62.5 ns) right after a pin change | **fails to converge** (LED) — engine bug, open issue |

Decisions:
1. **One clock: the chip's cycle counter.** Simulated time = cycles / clock (integer cycles, no
   drift). `millis()` / `micros()` are exact by construction (probe: 0.006 %; the PRD needs < 0.1 %);
   Day 41 adds the automated test against the emulator's cycles.
2. **Chip and circuit share the simulation worker** (ADR 006): no SharedArrayBuffer (which would
   need cross-origin isolation headers and a security review), no cross-thread latency,
   deterministic results. Revisit only if profiling shows one core is not enough.
3. **The chip leads, the circuit follows, event-driven.** The scheduler (ADR 006) gives each frame
   a target; the chip runs instruction by instruction and stops at a **sync point**:
   - **an output change** (a port listener: DDR / PORT / pull-up / PWM output) at its exact cycle →
     the circuit advances to that time with the old drive, then takes the new drive;
   - **a known circuit event** (a function-generator edge, a switch the user clicks, a sensor
     change) at its exact time;
   - **an input-sampling quantum** for analog changes the chip cannot know about: 1 ms normally;
     **20 µs (320 cycles) on a pin with an interrupt, pin-change interrupt or input capture
     enabled** (`attachInterrupt`, `pulseIn`). Input timing error ≤ the quantum; the circuit
     interpolates threshold crossings inside a step so the level is right at the sync time.
   - **Frame ends are not events:** the circuit only advances at sync points (the probe hit the
     62.5 ns bug above when it advanced to a frame end one cycle after an edge).
4. **Nets the circuit does not need are skipped.** A pin connected to nothing analog (left open,
   or a register-level virtual device such as the SSD1306 on Day 42) changes no circuit state: its
   edges cost nothing.
5. **Speed targets** (CI runner, production build): blink ≥ 1× real time; resistive pin edges ≤ 2
   engine steps (a "no stored energy" fast path: a circuit with no capacitors, inductors or motors
   has no dynamics to integrate, so one solve per edge is exact); a 1 kHz blink ≥ 0.7×. Below real
   time the status bar shows the running factor (ADR 006 "behind"); simulated time and `millis()`
   stay exact — the sketch never sees the slowdown. On a Celeron-class laptop the chip alone runs
   at ≈ 0.4–0.8×: Low-end mode shows it, it is not an error.

### 4. PWM model and the performance budget
**Plain averaging is wrong for a typical Arduino motor.** Prototype (6 V hobby motor, 2N7000,
1N4007): a duty-weighted average of the two switch states gave speeds **31–73 % too low**. A small
motor's electrical time constant (L/R ≈ 0.1 ms) is far shorter than Arduino's PWM period (1–2 ms):
in every period the current rises, settles and dies away through the diode (discontinuous
conduction), which averaging cannot represent. The Phase 1 review's "averaged PWM for slow loads"
is therefore replaced by:

- **Envelope following (cycle skipping)**, the method of RF and power-electronics simulators
  (Petzold 1981; Kundert, *Steady-State Methods for Simulating Analog and Microwave Circuits*):
  simulate PWM periods exactly, with every edge; from two consecutive periods take each state's
  change per period and its trend, then jump `M` periods ahead along it,
  `M = √(2·tol·|x| / |Δ₂ − Δ₁|)` (tol 2·10⁻⁴, cap 64), so the extrapolation error per jump stays
  below the tolerance. It needs no knowledge of which states are fast: periodic ones (the motor
  current) do not move from period to period, slow ones (speed, a capacitor's charge) do.
  **Prototype** (same motor, 490 / 977 Hz, duty 0.3–0.7, 2 s): within **0.3 %** of exact edges at
  every point, **0.001 %** at the end, **6–9× fewer periods** computed (up to 33× in steady running).
- **Stateless circuits** (LEDs, resistors, logic inputs): each PWM state is one solve; an LED's
  brightness is the duty-weighted average of the two solutions — exact for the average current
  the eye sees.
- **Exact edges whenever something looks at the waveform:** while an oscilloscope, the logic
  analyser (Day 45) or the serial plotter traces the net, nothing is skipped (a trace needs the
  real waveform).
- **When it engages:** a pin the firmware drives from a timer's PWM output (COMnx bits; duty and
  period read from the timer registers, so the waveform is known in advance) whose duty and period
  have been stable for two periods. A new duty (`analogWrite`) ends the jump at that cycle. Only the
  circuit skips: the chip still runs every instruction, so `millis()` stays exact.
- **Budget for Day 39's "motor speed via PWM":** today 0.04× (490 Hz) → edge fix (≈ 200 → ≤ 20
  steps per edge, §3) ≈ 10× → envelope following ≈ 10–30× → **≥ 1× real time on the CI runner, with
  ≤ 1 % speed error against exact edges** (the Day 39 test).
- **Frame budget (Phase 1 review adjustment 1):** the editing frame-budget test (ADR 027) gets a
  case "editing while a sketch runs" on Day 34 (blink) and on Day 39 (PWM motor): the simulation
  worker must not cost the main thread its 60 fps. The Lighthouse gate stays green.

## Consequences
- Adding a board is a data file; every board's pins, PWM frequencies, on-board parts and power are
  checked in CI.
- The pin model shows the electrical truths a learner meets on a real Uno — a pin sags under load,
  a short is damage, a floating input is unreliable, 12 V needs a series resistor, D0 / D1 fight
  Serial — without asking for anything beyond a normal circuit.
- Time is exact by construction; speed is the budget. Once the edge fast path is in, sketches that
  toggle pins quickly are limited by the emulator, not the circuit.
- **Open issues** (in STATUS): (1) the transient engine fails a 62.5 ns advance right after a live
  change (fix Day 35); (2) resistive edges cost ≈ 20 steps: fast path (Day 35); (3) envelope
  following in the engine (Day 39); (4) the 0.1 ms step cost bounds everything: profile the solver
  on Day 39 if the targets are missed.
- **Proposed plan-source updates** (the owner's plan; PLAN.md is generated from it): Day 35 adds
  the edge fast path and the tiny-interval fix; Day 39 adds envelope following with its accuracy
  test; Day 34 and Day 39 extend the frame-budget test.
