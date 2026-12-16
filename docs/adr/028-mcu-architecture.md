# ADR 028 — Microcontroller Lab: board files, pin ↔ circuit bridge, co-simulation timing

- Status: draft (Day 33, half 1: §1–§2 decided; §3–§4 in half 2)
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
  (0.04× real time) and 50.5 s at 980 Hz (0.02×). An Arduino pin edge would cost the same. Even an
  ideal ≈ 20 steps per edge would leave 980 Hz PWM at ≈ 0.25× real time: **exact edges cannot be
  the default for PWM** (→ §4).

## Decision

### 1. Board files (`packages/core/src/mcu/board.ts`, `mcu/boards/*.json`)
- One **JSON file per board**, format `robosim.board/1`, validated with zod (strict objects, limits
  on every list and string) plus cross-field rules: unique pin ids, port bits, Arduino numbers and
  aliases; a `pwm` pin names its timer, channel and frequency; `adc` its channel; `interrupt` its
  number; power pins their supply; a duplicate header pin (`same-as`, e.g. Uno R3 SDA / SCL = A4 /
  A5) points at a real pin; the built-in LED is an io pin. Errors name the field.
- A board says: chip (part, electrical profile, emulator, clock, flash / SRAM / EEPROM), logic
  voltage, built-in LED, and every header pin (id, printed label, kind, port + bit, Arduino number,
  aliases such as `LED_BUILTIN`, functions).
- PWM frequencies are those of the board's **default core setup** (Uno: Timer0 976.5625 Hz on D5 /
  D6; Timers 1 and 2 490.196 Hz on D3, D9, D10, D11), so the studio can tell the user what a pin
  will do before the sketch runs; the emulator still produces whatever the firmware configures.
- Boards are loaded and checked when the module loads (`BOARDS`): a broken file fails CI.
  Adding a board (Nano, Mega: Day 44; Pico: Day 46) is a data file, not code.
- Why JSON + zod rather than TypeScript objects: the format is language-neutral (the compile
  service and docs can read it), a future user-supplied board goes through the same checks, and
  zod is already our validator (ADR 007).

### 2. Pin ↔ circuit bridge (`packages/core/src/mcu/electrical.ts`)
A pin is modelled from its DDR / PORT bits, with numbers from the chip's datasheet (an
**electrical profile** per chip; ATmega328P, Microchip DS40002061, at 5 V, 25 °C):

| Pin state | In the circuit | ATmega328P |
|---|---|---|
| `OUTPUT` HIGH / LOW | voltage source Vcc / 0 V behind the driver resistance | 25 Ω typical (datasheet: V_OH ≥ 4.2 V, V_OL ≤ 0.9 V at 20 mA → worst 40 / 45 Ω) |
| `INPUT_PULLUP` | Vcc behind the internal pull-up | 35 kΩ (20–50 kΩ) |
| `INPUT` | high impedance (leakage ≤ 1 µA left out) | — |

- **Reading:** at or below 0.3 × Vcc → LOW, at or above 0.6 × Vcc → HIGH (1.5 V / 3.0 V at 5 V).
  Between them the real threshold is unspecified; the model keeps the last value read
  (deterministic, behaves like hysteresis) and the studio warns "undefined level". A floating input
  (nothing in the circuit sets it) also keeps its last value and warns "add a pull-up or pull-down,
  or use INPUT_PULLUP" — a real floating pin reads noise, which a simulator should flag, not fake.
- **Damage limits** become circuit issues (ADR 012 style), never silent:
  more than 20 mA on a pin → warning (over the datasheet's test current); more than 40 mA → "would
  damage a real chip"; a pin pushed more than 0.5 V outside 0 … Vcc → "would damage"; group sums
  (C0–C5; B0–B5 + D5–D7; D0–D4: 100 mA each) and the 200 mA Vcc / GND totals are checked too.
- **Linear driver** (fixed resistance): exact enough for LEDs, buttons, transistor bases and logic
  inputs (checked: 20 mA → 4.5 V typical; LED + 220 Ω ≈ 12 mA solved by the circuit simulator). A
  hard short is over-estimated (200 mA vs ≈ 100 mA real), which is still past the damage limit, so
  the verdict is the same. Pico (Day 46) adds its programmable drive strength (2–12 mA) as profile
  data.

### 3. Co-simulation timing — *Step 4 (half 2)*

### 4. PWM model and the performance budget — *Step 5 (half 2)*

## Consequences — *completed in Step 6*
