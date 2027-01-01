# Phase 2 review — Microcontroller Lab (Days 33–50, release v0.2.0)

- Date: 2026-12-31 (Day 50)
- Scope: PLAN phase P2, Days 33–50. Phase 1 (Days 11–32) was released as v0.1.0, with the fix release v0.1.1.

## Result
Every Day of the phase met its PLAN "done when". PLAN dates: Day 33 = 2027-01-05 … Day 50 = 2027-01-28; the work
was done 2026-12-17 … 2026-12-31.

| Day | Topic | Done when (PLAN) | Met |
|---|---|---|---|
| 33 | Architecture ADR | ADR committed | ✅ ADR 028 |
| 34 | AVR emulator | A pre-built Blink blinks an LED in the circuit | ✅ |
| 35 | Pin bridge | Button + LED example works | ✅ |
| 36 | Compile service | < 10 s warm; cached < 1 s | ✅ (Render, 2026-12-31: Uno Blink 2.0 s, Pico Blink 10.6 s, see below) |
| 37 | Code editor | An error click jumps to its line | ✅ (CodeMirror instead of Monaco, owner's choice) |
| 38 | Serial | `Serial.println` and the plotter work | ✅ |
| 39 | Timers & PWM | Brightness and motor speed via PWM | ✅ |
| 40 | ADC | The potentiometer reading matches the meter | ✅ |
| 41 | Interrupts & timing | Timing error < 0.1 % | ✅ (< 0.001 % over a second, in CI) |
| 42 | I2C / SPI | Adafruit's OLED example shows text | ✅ |
| 43 | Libraries | 10 library examples compile | ✅ (14 libraries) |
| 44 | More boards | The same sketch on 3 boards | ✅ |
| 45 | Logic analyzer | Decode a PWM signal visually | ✅ |
| 46 | Pico, MicroPython | Blink with no server | ✅ |
| 47 | Pico, Arduino | A C++ sketch runs on the Pico | ✅ |
| 48 | Block coding | Blocks → code → runs | ✅ |
| 49 | Examples & tests | All traces match | ✅ (20 golden traces) |
| 50 | Release v0.2 | v0.2 live | this Day |

## Numbers at release
- 4 boards, 43 parts, 45 examples, 32 blocks, 14 libraries.
- 2 211 unit tests, 118 more against the real compiler, 232 browser tests in Chromium, Firefox and WebKit.
- 20 golden pin traces, exact to 20 µs; seven sketches broken on purpose are caught in every CI run.
- Editing: 59.8–60.6 fps on a CI runner slowed to the slowest 8 GB laptops, also while a sketch runs.
- Lighthouse desktop (CI, median of 5): home page 100, studio 93 (Phase 1: 97); Accessibility 100.
- 0 known vulnerabilities; 0 open CodeQL alerts. Cost so far: 0 BDT (Vercel and Render free plans).

## What went well
- **Real chips, not imitations:** the compiler's own program runs on an emulated chip wired to the solved circuit.
  Libraries, `tone()`, contact bounce and `analogRead` came out right because the hardware below them is right.
- **The licence line held:** the LGPL Arduino cores stay inside the compile image; the repository has only our code.
- **The owner's tests found what CI could not:** the pale warning sign in the blocks, the cut-off View menu.
- **One compile service for two chip families**, measured on the real host before promising a time.

## What did not go well (and the lesson)
- **CI time grew quietly:** the compile job reached 17 minutes because the tests ran at Render's 0.1 CPU. Now 5½.
  **Lesson:** measure speed in one step, test behaviour in another.
- **Example numbers in documents went stale** each time the gallery grew. **Lesson:** refer to things by name.
- **A promise became wrong without anybody noticing:** the home page said that nothing is sent to a server, which was
  true until the compile service (Day 36). Found in this review and corrected. **Lesson:** a Day that adds a network
  request also checks what the pages promise.
- **A part of the golden traces was built before looking** at whether I2C bits are on the pins at all (they are not).
  **Lesson:** look at one real recording first, then design its format.

## Open issues carried into Phase 3
1. **Slower than real time:** the PWM motor example (≈ 21–30 %), a Mega with an LCD (53–86 %), software SPI. The
   status bar says so. ESP32 boards will need the head room.
2. **Pico Blink compiles in 10.6 s on Render** (goal: 10 s), with the servo library 18 s, plus up to a minute when the
   free service was asleep. The ESP32 toolchain (Emscripten) is large too: see the first proposal.
3. A Pico's I2C, SPI and UART reach no device yet; no second core.
4. Five libraries have no part yet (DHT, DS18B20, MAX7219, six-wire LCD, stepper): most of them belong to Phase 4.
5. On the breadboard the Uno and Mega are rows of leads; a real board drawing comes with the 3D view (Day 111).
6. Current dots begin at 1 nA, so the leak of an open contact (≈ 11 nA) still moves dots. Decide with the owner.
7. From Phase 1: real Safari, a Linux desktop and a Celeron laptop by hand; CSP with inline scripts (Day 173).

## Proposed plan adjustments (for the owner's plan source; PLAN.md is generated from it)
1. **Before the ESP32 compile Day:** measure the size and the compile time of Emscripten (PLAN Day 51) on a 512 MB,
   0.1 CPU container first. It may not fit the free plan. If it does not, the choices are a separate service, a paid
   plan (within 3 000 BDT a month, only with the owner's OK) or MicroPython first.
2. **Phase 3 states its accuracy:** the ESP32 is simulated at the level of its functions, not its cycles (PRD 5.3).
   Golden traces for it need a wider tolerance than 20 µs, decided in the ADR of its first Day.
3. **Network features change the privacy text:** Wi-Fi, HTTP and MQTT stay inside the browser; if one ever leaves it,
   the pages must say so on the same Day.
