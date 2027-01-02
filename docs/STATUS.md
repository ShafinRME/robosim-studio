# Status

**Current:** Day 54 — ESP32 PWM (LEDC) and servo. Steps 1–7 of 8 done.
**Next:** Day 54 · Step 8/8, the owner's final test, then the merge.
**Branch:** `feat/day-54-esp32-pwm-servo` (from `develop` at `f906e6c`)
**Session:** Days 51–55
**Updated:** 2027-01-02

## Day 54 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | PWM hardware of the ESP32: channels, timers they share, limits of frequency and resolution | ✅ `esp32/ledc.ts`, ADR 046: 16 channels, 8 timers; each edge at its own exact time, no drift |
| 2/8 | The `ledc…` functions of core 4.0, with exact edges in simulated time | ✅ `pwm.h` / `pwm.cpp` in our core; silent mistakes (old channel numbers, too many bits, shared timer) are said in the Console |
| 3/8 | `analogWrite`, `tone` and `noTone` on the same channels | ✅ 1 kHz, 8 bits by default; tones with a duration play by themselves |
| 4/8 | PWM in the circuit: LED brightness, oscilloscope, speed of the simulation + half-1 test | ✅ built-in Fade at 5 kHz: 3.8× real time (was 0.7×); known pin states are looked up, for every board; the LED's Inspector rows show averages · owner's half-1 test passed 2027-01-02 |
| 5/8 | Our own library with the functions of `ESP32Servo` (the original is LGPL) | ✅ written from its README, MIT; 16 servos, steps of 0.3 µs |
| 6/8 | Servo motor on the ESP32: 3.3 V signal, 5 V supply; blocks and the Libraries window | ✅ blocks dim, turn a servo and play tones on the ESP32; `Servo.h` is answered with the line to write |
| 7/8 | Examples (servo sweep), automated tests, manual, documents | ✅ *LED fade (PWM)* and *Servo sweep* (50 examples), manual 9.18, deferred tests 54.1–54.8; found on the way: tall menus ended half a pixel outside the window |
| 8/8 | Owner final test → DEVLOG, merge | |

## Notes (Day 54)
- **Open issue:** fast PWM into a capacitor, coil or motor stays far below real time (5 kHz with 10 µF: about 0.1×). Each edge
  is a real transient of about ten solver steps. Motor drivers at 20 kHz need an answer before the robotics Days.
- PWM above 100 kHz is drawn slower with the same duty, and the Console says so.

## Day 53 steps (8) — merged 2027-01-02 (`f906e6c`)
| Step | Task | State |
|---|---|---|
| 1/8 | Board file of the ESP32 DevKit (WROOM-32): pins, their jobs and limits | ✅ `esp32-devkit.json`: pin order of Espressif's DevKitC, rows 22.86 mm apart and blue LED on GPIO 2 as the NodeMCU-32S (the DevKitC is wider and has no such LED) |
| 2/8 | Pins in the circuit: 3.3 V logic, output strength, pull-ups and pull-downs | ✅ `ESP32_PROFILE` (datasheet v5.3): about 20 mA, 45 kΩ, levels at 0.25 / 0.75 VDD; switching points are an estimate |
| 3/8 | The virtual ESP32 runs inside the circuit simulation, in step with it | ✅ `esp32/board-chip.ts`: stops at each pin change until the circuit has followed; text arrives at its baud rate; a crash is said in the Console |
| 4/8 | Symbol, breadboard board, parts list + half-1 test | ✅ two built-in programs (Blink, Button); free holes on both sides of the breadboard · owner's half-1 test passed 2027-01-02 |
| 5/8 | Code panel: compile and upload to the ESP32, saved with the project; Serial Monitor | ✅ the module is saved as the sketch's build; Serial Monitor starts at 115200; blocks and the Libraries window know the ESP32 |
| 6/8 | Teaching warnings: 5 V on a pin, output on GPIO 34–39, strapping pins, flash pins 6–11 | ✅ `pin-cautions.ts`; also more than 3.6 V (Pico 3.8 V) behind a resistor |
| 7/8 | Examples, automated tests, manual, documents | ✅ three examples (48 now), manual 9.18, deferred tests 53.1–53.7 |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner's final test passed 2027-01-02; found by it and fixed: warnings of the last run written again after an upload · CI green, 0 alerts |

## Day 52 steps (8) — merged 2027-01-01 (`83ec05f`)
| Step | Task | State |
|---|---|---|
| 1/8 | The rest of the basic core: Serial input, `String`, numbers and text, `pinMode` / `digitalWrite` / `digitalRead`, `ESP` | ✅ `apps/compile/esp32/platform`; 14 unit tests on compiled sketches |
| 2/8 | Compile service image: clang and wasm-opt behind arduino-cli, precompiled `Arduino.h` | ✅ one image, 2.09 GB (1.73 before); downloads are tried again when the line drops |
| 3/8 | Service: board `esp32-devkit`, WebAssembly in the answer, source guard for clang, limits | ✅ `wasm` in the answer; hostile sketches get plain answers; **a hole in the source guard closed for every board** |
| 4/8 | Speed: short library scan, sketches with many C++ headers; 0.1 CPU measured + half-1 test | ✅ Blink 5.8–6.2 s as the Uno's (laptop); String / map / vector 34 s (was 52 s); runs twice as fast with -O2 · owner's half-1 test passed 2027-01-01 (smoke test 13/13, traffic light) |
| 5/8 | Clear errors: 2.x functions with what to write instead | ✅ `esp32-hints.ts`: removed, not there yet, registers, libraries; `ESP_ARDUINO_VERSION` 4.0.0 |
| 6/8 | Own sketch on the preview page: write, compile, run; the LED of GPIO 2 | ✅ `/esp32-preview`: editor with error marks, Stop also while compiling; LED as bright as its share of time |
| 7/8 | The studio's sketches on the ESP32 by test, smoke test, e2e, documents | ✅ seven gallery sketches do on the ESP32 what they do on the Uno (golden traces), six more compile, each other one is refused in plain words; found and added: `B0`…`B11111111` |
| 8/8 | Owner final test → DEVLOG, merge; then Render | ✅ owner test passed 2027-01-01 in Brave · CI 16/16, 0 alerts · Render checked 2027-01-02 |

## Notes (Day 52)
- For Day 53: on a real ESP32 GPIO 6–11 belong to the flash memory and 34–39 are inputs only; the chip here allows
  both still. The gallery's counter uses pins 6 to 9.
- **Render** has the new image since 2027-01-02 (built by itself after the merge); the hidden `#include` is refused there. ESP32 Blink 1.9–2.8 s, Uno 2.5 s: faster than the laptop at 0.1 CPU.
- The laptop's line to downloads.arduino.cc dropped again and again; a full image build takes about 15 minutes there.

## Day 51 steps (8) — merged 2027-01-01 (`a73fc83`)
| Step | Task | State |
|---|---|---|
| 1/8 | API map and licences | ✅ `docs/esp32-api.md`: functions by Day; Espressif's core is LGPL-2.1 → our own |
| 2/8 | Measure the compiler at 0.1 CPU, 512 MB | ✅ Emscripten 27 s, 402 MB → not used; clang (wasi-sdk) + wasm-opt behind arduino-cli 7.2–8.3 s, 90 MB: fits the free plan |
| 3/8 | Prove `delay()` and `loop()` | ✅ Asyncify in Chromium and WebKit: exact delays, an endless loop gives control back (≤ 3 ms), two tasks take turns; Firefox only in CI |
| 4/8 | ADR 045 | ✅ accepted by the owner 2027-01-01 |
| 5/8 | Smallest virtual ESP32 core (setup, loop, delay, millis, Serial) | ✅ `apps/compile/esp32`, `pnpm esp32:build`; Serial as slow as its baud rate |
| 6/8 | Safe runner in a Web Worker (import list, limits, Stop) | ✅ unknown imports and more than 1 MB of memory refused; crash in words; watchdog ends a worker that does not answer |
| 7/8 | Hello world on a test page; unit tests, e2e in three browsers | ✅ `/esp32-preview`; 14 unit tests; e2e in Chromium and WebKit here, Firefox in CI |
| 8/8 | Security check, owner final test → DEVLOG, merge | ✅ owner test 2027-01-01 in Brave: hello world (0–7000 ms), endless loop (12.6 s, page alive), hello world again after the crash; crash message not in the screenshots · CI found a tab crash in Linux's headless Chromium and a CodeQL alert, both fixed · CI 16/16, 0 alerts |

## Notes (Day 51)
- Chromium's headless shell on Linux (CI) dies when WebAssembly touches memory outside its limits; real Chromium does not. Endless recursion is now caught by our own stack check. Do not put a wrong-pointer sketch into e2e.
- Day 52: put the toolchain into the service image (ADR 045 §1: precompiled `Arduino.h`, short library scan), check the source guard for clang's extensions, measure on Render.
- The spike is outside the repository; its findings are in ADR 045. The Docker image `robosim-spike-get` keeps the
  two toolchain downloads on the laptop for Day 52 (slow line: 10 minutes).
- clang's `no-prune` is needed, or a simple endless loop has no time check and freezes the worker.

## Day 50 steps (6) — merged 2026-12-31 (`3fa511b`), released 2027-01-01 (`e1ea9e4`, tag `v0.2.0`)
| Step | Task | State |
|---|---|---|
| 1/6 | Phase 2 review | ✅ `docs/reviews/phase-2-microcontroller-lab.md`; three plan adjustments (ESP32 core size first) |
| 2/6 | Changelog, version 0.2.0, README, manual, home and docs page | ✅ the privacy sentence was wrong since Day 36 (a sketch goes to the compile service): corrected everywhere, e2e |
| 3/6 | Release checks on a production build + half-1 test | ✅ a v0.1.1 project opens; CI 16/16, 0 CodeQL alerts · owner test passed 2026-12-31 in Brave: staircase light (LED1 10.03 mA, K1 coil 4.907 V and 70.1 mA, off again by itself), home and docs page |
| 4/6 | Release PRs; `develop` → `main` only after the owner's OK | ✅ PR 71 and PR 72, CI green (GitHub had no free Mac at first: that job ran again) |
| 5/6 | Live check: Vercel and Render | ✅ owner live test passed 2027-01-01: home page, staircase light compiled on Render in 2.0 s (K1 70.1 mA), Pico in Python (LED1 5.787 mA) |
| 6/6 | Tag, GitHub release, DEVLOG, next-session instructions | ✅ `v0.2.0` |

## Day 49 steps (8) — merged 2026-12-31 (`98f543b`)
| Step | Task | State |
|---|---|---|
| 1/8 | What a golden trace is, ADR 044 | ✅ every change of every pin, and the text; 20 µs tolerance; no compiled program in the repo |
| 2/8 | Recorder and comparison | ✅ `pnpm golden [name]`; says which pin, when, by how much |
| 3/8 | New sketches 1–3 | ✅ traffic light, colour mixer (RGB), counter (7-segment); **Run uploads a sketch that is not on the board yet** |
| 4/8 | First ten traces in CI + half-1 test | ✅ each checked by hand (tone and PWM periods, servo pulses, segments); owner test (traffic light) passed 2026-12-31 |
| 5/8 | New sketches 4–6 | ✅ temperature alarm (NTC, siren, hysteresis), reaction game, staircase light (relay, 12 V lamp); 45 examples; a relay's unused NC / NO no longer warns |
| 6/8 | Traces for all 20; proof that they catch mistakes | ✅ displays are kept as pictures (I2C / SPI bits are not on the pins); seven sketches broken on purpose are all caught, in every CI run |
| 7/8 | Texts, manual, deferred tests, CI time | ✅ manual 8.23 (45), 9.3 Run uploads first; deferred 49.1–49.8, examples there by name; compile service gets 2 CPUs in CI after its speed test |
| 8/8 | Owner final test → DEVLOG, merge | ✅ temperature alarm passed 2026-12-31 (512 / 620 / 556 / 534 at 25 / 35 / 29 / 27 °C); the owner found the View menu cut off in a short window → menus scroll, e2e test; merge waits for the owner's OK |

Open question (Day 49): current dots begin at 1 nA (ADR 015), so an open relay or switch contact (1 GΩ) at 12 V still shows slow dots (≈ 11 nA) and an LED behind it reads ≈ 1.2 V. Correct for the model, but it can mislead beginners.

## Day 48 steps (8) — merged 2026-12-31 (`600456f`)
| Step | Task | State |
|---|---|---|
| 1/8 | Blockly safely in the studio, ADR 043 | ✅ 13.5.1 (Apache-2.0), one package, no jsdom; loaded only with the Blocks view; own pictures; security header unchanged |
| 2/8 | Our own blocks | ✅ 26 in six groups, plain data in core; pin menus by board |
| 3/8 | The C++ generator | ✅ readable; no integer surprises; each block compiled and run on Uno and Pico in CI |
| 4/8 | *Blocks \| C++* in the Code panel + half-1 test | ✅ saved with the project (format 12), one Undo for all · owner Section 1 passed 2026-12-31 in Brave: 0.9 KB, D13 4.682 V and 12.64 mA, waits 0.5 → 0.1 s, repeat dragged in and undone, Edit as C++ and back by Undo |
| 5/8 | Servo, tone, button, random numbers | ✅ 32 blocks in seven groups; each compiled and run on Uno and Pico |
| 6/8 | Hints, errors on the block, keyboard, Low-end mode | ✅ yellow sign with the reason; Problems lead to the block; arrow keys; nothing in Blockly to switch off for Low-end (a long program: deferred 48.11) |
| 7/8 | Examples, e2e, manual, deferred tests, PDFs | ✅ examples 17–20 (39 in all), manual 9.18, deferred 48.1–48.12 |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-31 in Brave, example 19: 2.4 KB; knob 50 / 100 / 0 % → 512 / 1023 / 0, analogWrite 127, 49.8 %; *reading* in the plotter; the hint for pin 9 beside a servo, gone with pin 5; example 18: LED1 while SW1 is held · merge waits for the owner's word |

## Notes (Day 48)
- Found and fixed: a Pico pin used only by `analogRead` was reported as "may read HIGH or LOW" while the program was still starting.
- From the owner's screenshots, fixed: after maximizing or restoring the panel the blocks touched the edge of the view; the Parts tab kept a needless "1 more" arrow.
- From the owner's final test, fixed: the yellow sign was drawn at 60 % until the mouse was over it, so nobody saw it. It is bright now, and the hint also stands in words under the blocks.
- Found and fixed: Ctrl+Z at once after a change (a block, typing) took back the change before it.
- The fuse test gets 150 s in WebKit too (it ran out of 75 s once on Day 47).

## Day 47 steps (8) — merged 2026-12-31 (`eb45e0d`)
| Step | Task | State |
|---|---|---|
| 1/8 | Trial image, measurements, ADR 042 | ✅ arduino-pico 6.5.0 is LGPL-2.1: only in the image; fits Render's free plan |
| 2/8 | The Pico in the compile service | ✅ index checked by SHA-256; no RISC-V compiler, no Python; same limits; errors with file and line |
| 3/8 | Compiled sketches on the emulated Pico | ✅ HEX at 0x10000000, chip revision B2, `Serial` over USB, Arduino words in the Inspector |
| 4/8 | Python or a sketch in the Code panel + half-1 test | ✅ switch *Python \| C++*, both kept (format 11) · owner Section 1 passed 2026-12-31 in Brave: Blink.ino 69 KB, 100 %, 3.067 V, 5.787 mA, 0 between; missing `;` → Blink.ino:12:13 and the old program ran on; Python and back, both kept |
| 5/8 | analogWrite, analogRead, tone, interrupts | ✅ PIO in the chip's own time: servo pulses and tones exact to the cycle, a servo sketch 19 times faster; pin interrupts only at real edges; compile 29 → 22 s, warm-up 58 → 26 s (0.1 CPU, laptop) |
| 6/8 | Same sketches on Uno and Pico in CI; which libraries work | ✅ seven gallery sketches on all four boards; all 14 libraries (I2C and SPI ones compile, no device answers yet: said in the Libraries window) |
| 7/8 | Example, e2e, manual, deferred tests, PDFs | ✅ example 33 (35 in all), manual 9.17, deferred 47.1–47.9 |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-31 in Brave, example 33: knob 25 / 100 / 0 % → 45 / 180 / 0°, pulses 1.008 / 2.4 / 0.544 ms, the same in Python and C++; Logic 50 Hz · 5.04 %; `angle:180`; the Pico note in the Libraries window · merge waits for the owner's word |

## Notes (Day 47)
- Differences of the real Pico that a sketch meets here too: `Servo` sends 1000–2000 µs, `LED_BUILTIN` is not pin 13, text printed before the USB port is found is lost (manual 9.17).
- 2026-12-31: new advisory for js-yaml (dev tool, high) → override 4.3.3.
- Found and fixed: `sin(x)`, or printing a decimal number, stopped a compiled sketch: our boot ROM had no double precision (MicroPython asks for none). Compile time on 0.1 CPU: ≈ 14 s on GitHub (23 s untrimmed), 33–51 s on the laptop; on Render (measured 2026-12-31): Blink 10.6 s, with Servo 18 s, an Uno sketch 2.0 s.
- The first Pico compile after a start was cut off at 60 s (compiler read from disk) → both compilers are warmed up, limit 120 s.

## Day 46 steps (10) — merged 2026-12-30 (`802f009`)
| Step | Task | State |
|---|---|---|
| 1/10 | Licences, speed, ADR 041 | ✅ rp2040js and MicroPython are MIT / BSD; Raspberry Pi's boot ROM is not wholly BSD → our own, from the datasheet; a loop without `sleep` ran at 0.1× real time |
| 2/10 | Pico board file | ✅ 26 GPIO, GP25 = LED on the board, power pins; RP2040 profile at 3.3 V with pull-downs |
| 3/10 | RP2040 beside the circuit | ✅ own boot ROM, clock and instruction fast path (≈ 3.4× rp2040js, same results by test); flash writes are kept |
| 4/10 | Pico part; MicroPython starts | ✅ part 43, symbol, breadboard (40 pins), LED on the board; official firmware served by the studio, checked by SHA-256; `main.py` on the board's own disk |
| 5/10 | `machine.Pin`: LED and button + half-1 test | ✅ built-in *Blink* and *Button*: GP15 3.067 V, 5.79 mA; no other server asked (e2e) · owner Section 1 passed 2026-12-30 in Brave (Blink: 100 %, 3.067 V, 5.787 mA, 0 between; Reset board, Stop; real time over 107 s) · Section 2 passed (button: 3.3 V, held 55 nV → GP15 3.067 V, 5.787 mA, LED1 lit; Logic lists only GP14 and GP15) |
| 6/10 | REPL in the Serial Monitor | ✅ `>>>` with line editing, blocks, Ctrl+C / Ctrl+D (buttons and keys), `input()`; everything a program prints arrives, from its first line; soft reboot works again and again |
| 7/10 | Python files in the Code panel | ✅ main.py and modules, saved with the project (format 10); Upload without a compiler; tracebacks linked, marked and in Problems; `@codemirror/lang-python` 6.2.1 (MIT, audit clean) |
| 8/10 | `machine.PWM` and `machine.ADC` | ✅ edges and duty exact by test (50 Hz to 20 kHz); read_u16 32776 at half way = meter 1.65 V; rows in MicroPython's words |
| 9/10 | Examples, e2e, manual, deferred tests, PDFs | ✅ examples 30–32 (34 in all), manual 9.17, deferred 46.1–46.16, two e2e files; the drawing stays fitted when a panel changes size |
| 10/10 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-30 in Brave, example 32: knob 0 / 50 / 100 % → 0 / 32776 / 65535, M1 0 / 1.650 / 3.300 V, duty 0 / 50.01 / 100 % at 1 kHz; prompt: read_u16 65535, duty 10 %; `valeu` → main.py:11:5, corrected and running · merge waits for the owner's word |

## Notes (Day 46)
- Render already compiles for the Uno, Nano and Mega (checked by the owner 2026-12-30).
- From the owner's Section 1, fixed: the Logic Analyzer listed every idle Pico pin (pulled down since reset) instead of the pins in use.
- From CI, fixed: a Mega's or Pico's pin states could make a number above the circuit format's limit (10¹⁵) → 21 pins to a number. The local run had left out the random-circuit group: run `pnpm test`, not only `--project unit`.
- From the owner's screenshots, fixed: a drawing was cut off when a panel below took room; it now fits again until the view is moved.
- Found and fixed on the way: an output pin read back 0 (`led.value(not led.value())` never turned off); PWM edges were noted late while the chip slept; the Inspector rounded counts (32776 → 32780).
- From the owner's final test, fixed: the red mark of a corrected error stayed in the editor; the drawing was still cut off after a value had changed.
- 2026-12-30: new advisory for minimatch (dev tool, moderate) → override 11.0.27.
- PRD Q1 decided: Pico 2 and Uno R4 not in v1.0 (ADR 041 §10).
- A Pico's I2C, SPI and UART reach no virtual device yet (ADR 041 §9).
- `develop`: the macOS browser job of Day 44 was cancelled for want of a machine (known, see Day 45).

## Day 45 steps (8) — merged 2026-12-29 (`d8bf2f7`)
| Step | Task | State |
|---|---|---|
| 1/8 | Record every pin change with its exact time | ✅ in the chip, to the cycle, bounded, always on; found that way: avr8js ran `cbi` one cycle too fast, mended |
| 2/8 | Logic Analyzer panel with a timeline | ✅ tab *Logic*, Alt+L; follows live, holds, zooms and moves; pins in use appear by themselves |
| 3/8 | Measuring | ✅ frequency and duty beside each line, the pulse under the pointer, cursors A and B on level changes |
| 4/8 | Pin states of the whole board + half-1 test | ✅ *Pins*: mode and level of every pin, a click puts it on the timeline · owner test passed 2026-12-29 in Brave: 490.2 Hz with 50.2, 25.1 and 75.3 %, HIGH at 100 %, pulses 512 µs and 1.53 ms, zoom, pins, D7 added; the cursors were not in the screenshots (check them in the final test) |
| 5/8 | Pause and single-step through the program | ✅ ▷\| in the panel (N): to the next change of a pin shown, circuit and chip stand exactly there; A–B is the last pulse; Step 1 ms as before |
| 6/8 | Decode a PWM signal by test on all three boards | ✅ all 27 PWM pins at once, each its own value; the compiled Potentiometer sketch on each board in CI |
| 7/8 | e2e, manual, deferred tests, PDFs | ✅ manual 9.17, deferred 45.1–45.12, ADR 040 accepted |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-29 in Brave: Blink stepped (1.44 µs, 1.000451 s, 2.000899 s, 3.000323 s), one PWM pulse 512 µs, own cursors on a rising and a falling edge · merge waits for the owner's word |

## Notes (Day 45)
- From the final test, fixed: at a step the LED showed the moment before (dark at HIGH); it now shines as its pin is.
- The compile service refused a too large sketch while it was still arriving; under load the answer could get lost (`ECONNRESET` in a unit test on Windows, Day 44 and 45). It now lets up to four times the limit arrive first. Not reproducible on demand: watch that test.
- From the owner's test, fixed: the status said *Live* while the simulation was paused; a saved layout kept the tab's older, longer name and the row overflowed.
- Proposed to the owner 2026-12-29, not answered yet: run the macOS browser job on `develop` after a merge instead of before it (GitHub had no free machine three times on 2026-12-28).

## Day 44 steps (8) — merged 2026-12-29 (`c90baa2`)
| Step | Task | State |
|---|---|---|
| 1/8 | Board files for the Nano and the Mega 2560 | ✅ pins, timers and interrupts from the Arduino core's own tables; the ATmega2560's current limits |
| 2/8 | Nano on the canvas and the breadboard | ✅ part 41, A6 and A7 for analogRead only; plugs in across the channel, doubled GND and RESET joined; all built-in programs |
| 3/8 | The Mega's chip | ✅ chips are data (`avr-chips.ts`); a sketch compiled by the Arduino core uses all 70 pins, ADC to A15, 2.56 V, 6 interrupts, 4 serial ports, I2C, SPI, tone, 15 PWM pins; timers wake only for events (12–20 % faster, equal to the library edge for edge) |
| 4/8 | Mega part + half-1 test | ✅ part 42; built-in Blink, Button, Serial echo; examples 28 *Nano* and 29 *Mega: button and LED* · owner test 2026-12-28 in Brave: Nano passed (pressed 142.9 nV, 4.682 V, 12.64 mA; breadboard pin order; serial echo); Mega passed (the same values; Blink; serial echo; Speed 92–96 %) |
| 5/8 | Compile service for each board, libraries for the Mega too | ✅ Uno, Nano, Mega; the core warmed for each, every library built for both chips |
| 6/8 | The same sketch on all three boards, by test | ✅ seven gallery sketches unchanged on Uno, Nano and Mega, every library's example on Uno and Mega: 43 compiles, each run on the emulated board, in CI |
| 7/8 | e2e, manual, deferred tests, PDFs | ✅ manual 9.16 (chapter 9 renamed), deferred 44.1–44.12, ADR 039 accepted |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-28 in Brave: LCD on the Mega's pins 20 and 21 (4.1 KB of 256 KB, 4.998 V, 21.5 mA, 107.5 mW, 100 kHz), own text *Hello, Mega!*, uploaded Button on the Nano (12.64 mA) · merge waits for the owner's word |

## Notes (Day 44)
- The Mega with the LCD ran at 53–86 % of real time on the owner's laptop, with the dev server.
- Examples 28 and 29 are new, the op-amp examples are 30 and 31 now.
- The compile service on Render needs the new image before Upload works there on a Nano or Mega.
- The Mega's leads need a full-size breadboard, which the studio cannot choose yet (ADR 039 §7).

## Day 43 steps (8) — merged 2026-12-28 (`28e95b3`)
| Step | Task | State |
|---|---|---|
| 1/8 | Choose the libraries, licences and versions | ✅ 14 in `apps/compile/docker/libraries.txt`; owner decision 2026-12-27: LGPL ones (Servo, Stepper, LiquidCrystal) in the compile image only, never in this repository (ADR 038 §1) |
| 2/8 | Install and precompile them, measure | ✅ a sketch for each checked one compiles at 0.1 CPU: Blink 4–6 s, Servo 5 s, LiquidCrystal_I2C 7–10 s, others 4–11 s; found and fixed: a DHT sketch did not link (its dependency's folder was missing) |
| 3/8 | The Servo library turns a servo | ✅ part 39 *Servo motor*, built-in *Servo knob* + `ServoKnob.ino`, example *Arduino: Servo and knob*; Arduino's compiled Servo library: 1471.94 µs → 89.99°; new quantity *angle* |
| 4/8 | LiquidCrystal_I2C writes on a 16×2 display + half-1 test | ✅ part 40 *LCD 16×2 (I2C)*, built-in *LCD text* + `LcdText.ino`, example *Arduino: LCD text (I2C)*; the compiled library shows the same text · owner test 2026-12-27 in Brave: servo passed (built-in 45.05°, 1.009 ms, 6.249 mA; `ServoKnob.ino` 45.01° at 25 %, 0° / 543.6 µs at 0 %, 180° / 2.4 ms at 100 %); LCD passed (built-in and own text *My first LCD*, 4.998 V, 21.5 mA, 107.5 mW; compiled in 16.3 s, 3.4 KB; address 0x3F → empty display and the Console hint) |
| 5/8 | Library list in the Code panel | ✅ **Libraries** button and command: 14 libraries (list = `libraries.txt`, by test), *Add* writes the `#include` lines (one undo step), *Example* opens a separate project; e2e |
| 6/8 | Ten library examples, each compiled by a test | ✅ eleven (8 new small circuits, outside the gallery): CI compiles each at 0.1 CPU and runs it on the emulated board; found that way: the stepper example's wires joined three pins |
| 7/8 | e2e, manual, deferred tests, PDFs | ✅ manual 9.13–9.15, 9.16–9.17 renumbered, examples from 15 on +2; deferred 43.1–43.12, older example numbers corrected; ADR 038 accepted |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-27 in Brave: Libraries search, Add and Undo of *Servo*; *Wire* finds 0x27 and 0x3C (3.8 KB, Speed 95 %); *Bounce2* counts 1 to 7, one a press (2.7 KB) · merge waits for the owner's word |

## Notes (Day 43)
- A new example must fit a laptop canvas above 100 % zoom (at most ≈ 1 700 mil tall), or its labels and on-canvas buttons are hidden after Fit: check it at 1365 × 605.
- Uploaded `ServoKnob.ino` runs at Speed 63–69 % in the owner's Brave with the dev server (81–86 % in our rehearsal): values are right, the arm only moves slower than on a real clock.
- Fit now leaves room for the tool palette, so a drawing is not in the canvas's exact middle: e2e tests must take positions from the drawing (`schematic.isolated.spec.ts` fixed).
- The two new gallery examples are 15 and 16; every later one moved by two (Zener 20, PWM motor 25, OLED 26 and 27).

## Day 42 steps (8) — merged 2026-12-27 (`7c783d7`)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 037: how virtual devices connect to the board | ✅ register-level models in `mcu/devices/`; the bus goes byte by byte at its time on the wires, wiring / supply / ground checked in the circuit |
| 2/8 | I2C on the chip (SDA = A4, SCL = A5) | ✅ own TWI port `avr-twi.ts` (avr8js's finishes bytes in no time and lacks TWWC); status codes, ACK / NACK, repeated START, 9 clocks a byte; Console says why nobody answers (address, swapped, no power, not wired) or that a line is not HIGH; 11 tests |
| 3/8 | SSD1306 OLED part, 128 × 64 | ✅ part 37 *OLED display 128×64 (I2C)*; full command table, scrolling, supply current by lit pixels; picture on the canvas and the breadboard; 9 tests. Found and fixed: the breadboard showed the at-rest values while a circuit ran (a blinking LED did not blink there) → live values, 2 e2e tests |
| 4/8 | Built-in OLED program and example + half-1 test | ✅ built-in *OLED text* + `OledText.ino` (only `Wire`); compiled sketch = built-in, pixel for pixel; example 24 *Arduino: OLED text (I2C)* (26 examples); e2e text, counter, wrong address · owner test 2026-12-26 in Brave: parts A and B passed (1.616 mA, 322 pixels, 400 kHz; 0x3D → dark, 10.01 µA, one Console message a run); part C showed *Robo is ine*: the sketch had no capital F and skipped it silently → all 95 ASCII letters now, others shown as *?*. Owner request: progress in % while compiling (Code panel, estimated from the last compile) ✅ · owner recheck 2026-12-27 passed: *Robo is Fine*, 247 pixels, 1.433 mA at Seconds 5 |
| 5/8 | SPI on the chip (D10–D13) and the SPI version of the OLED | ✅ avr8js's SPI port on a byte bus (`spi-wiring.ts`), software SPI on any pins, CS / DC / RES as wired, Console says why a display takes nothing; part 38 *OLED display 128×64 (SPI)*; built-in *OLED text (SPI)*; pins that go only to a display are quiet for the solver (software SPI 58 → ≈ 3 s per simulated second); 7 tests |
| 6/8 | Real Adafruit SSD1306 example compiled and showing text | ✅ Adafruit SSD1306 2.5.18, GFX 2.0.1 (BSD), BusIO 1.17.4 (MIT) in the compile image, precompiled: 14–20 s at 0.1 CPU instead of 40–49 s; Adafruit's own I2C and SPI examples and our `OledLibrary.ino` draw correctly; example 25 *Arduino: OLED with a library (SPI)* (27 examples), 93 % of real time in the studio |
| 7/8 | e2e, manual, deferred tests, PDFs | ✅ e2e SPI OLED, gallery 27, parts 38; manual new **9.12 A graphic display: OLED over I2C or SPI**, 9.13–9.14 renumbered, progress bar in 9.3; deferred 42.1–42.11; ADR 037 accepted; both PDFs |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-27 in Brave: built-in over SPI 5 V / 1.616 mA / 325 pixels at Seconds 5, SPI clock 8 MHz; progress bar seen (25 %, 12 %); `OledLibrary.ino` compiled in 33.3 s (13 KB), with the added circle 26.9 s (14 KB), Speed 94 %; CS wire deleted → dark screen and both Console messages, Undo brings it back · merge ⏳ |

## Notes (Day 42)
- Library compile times: 14–20 s in the rehearsals, 27–33 s in the owner's test on the same PC (0.1 CPU container, first compiles, PC in use). Measure again on Render after the merge.
- CI: the one test that opened every example outgrew 120 s in WebKit on a slow machine (90 s here) → four parallel tests, every example still checked; the export window test has 90 s.
- Render builds the compile service from `develop`: after the merge the Adafruit libraries are online once that deploy is done.
- Seen once, not reproduced: Run did nothing when Stop, Delete and Run came within a fraction of a second (automated clicks).
- The unit test *runs an Arduino program in real time* (≈ 9 s alone, limit 30 s) can time out while a simulation runs in a browser beside it. Same time on `develop`.

## Day 41 steps (8) — merged 2026-12-26 (`c021fa2`)
| Step | Task | State |
|---|---|---|
| 1/8 | Slow PWM motor: measure, choose the fix | ✅ ≈ 440 steps per PWM period, most after ±50 µA of snubber ringing and the L/R curve to 1e-5; chosen: an error limit against the part's recent peak, only when a board is in the circuit |
| 2/8 | Fix it: same speed and current, solver and ngspice tests unchanged | ✅ `interactive` accuracy (3e-4 of the recent peak, ringing damped): ≈ 74 steps per period, 931.12 vs 931.68 rpm, mean current 37.106 vs 37.104 mA; Node 0.065× → ≈ 0.5×, studio 6–8 % → 21–30 % |
| 3/8 | Timing accuracy tests: millis, micros, delay, delayMicroseconds, with PWM and serial | ✅ `timing.test.ts`: Timer0 within 1 µs over 1 s, counted loop exact to the cycle; compiled sketch `delay(250)` = 250.010–250.012 ms (0.005 %) |
| 4/8 | attachInterrupt on D2/D3 (RISING, FALLING, CHANGE, LOW) + half-1 test | ✅ source edges met exactly, slow voltages within 20 µs; found and fixed: `INPUT_PULLUP` read LOW on the next line and fired a false interrupt; a square wave straight on a pin could stop the run; studio check *Test 41.1*: 5 presses counted as 5, 100 waves a second, period 10 000 µs · owner Section 1 passed 2026-12-26 in Brave (presses 1, 2, 14, 24 with D1 on 12.64 mA / off / off / off, 100 waves, 10 000 µs, Speed 93–96 %) · owner Section 2 passed 2026-12-26 in Brave (motor: 110 → 4592, 160 → 6358, 190 → 6991, 210 → 7316 rpm speeding up, 225 → 7623 rpm slowing down; 490.2 Hz, Speed 25–33 %, no message) |
| 5/8 | Pin-change interrupts and pulseIn (short pulses, speed cost) | ✅ PCICR / PCMSK repaired (avr8js mixed them up); source edges met exactly for every wired digital input, not only with interrupts; compiled `pulseIn`: 10 µs pulse 10–11 µs, 333 Hz 1490–1496 µs, own PWM 506–513 µs; found and fixed: the run hung when a source's edge fell within 0.5 µs after the board's own pin change; cost only beside fast sources (20 kHz: ≈ 1.4× steps) |
| 6/8 | New example with sketch: button interrupt with debounce, micros() times in the Serial Monitor | ✅ push buttons have *Contact bounce* (default 0, ADR 036 §5); example 22 *Arduino: Button interrupt (debounce)* (25 examples, Motor 23), built-in *Button interrupt* + `ButtonInterrupt.ino`; built-in and compiled sketch agree (press 1, 2 with changes 7, 21; times within 0.1 ms); without debounce one press counts 4 |
| 7/8 | e2e, manual, deferred tests, ADR 036 final, PDFs | ✅ e2e button interrupt, gallery 25; manual new **9.11 Catching short events: attachInterrupt**, *Contact bounce* in 8.14, 9.12–9.13 renumbered; deferred 41.1–41.11; ADR 036 accepted; both PDFs |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner final test passed 2026-12-26 in Brave: with debounce presses 1, 2, 3 with changes 7, 21, 35 and the LED on / off / on (D13 4.68 V, LED 1.9 V), nothing on letting go; with `QUIET_US` = 0 (compiled in 7.8 s, 2.7 KB) one press → `press:4,changes:7`, letting go → `press:7,changes:14`; Speed 89–90 % at times |

## Open issues (Day 41)
- **PWM motor example still below real time** (21–30 % in the studio, was 6–8 %): the chip emulator and the edges themselves (ADR 036 §1).

## Day 40 steps (8) — merged 2026-12-25 (`cd97444`)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 035 + the chip's ADC (avr8js `AVRADC`): A0–A5, 10 bits, conversion time as on the chip, references DEFAULT / INTERNAL / EXTERNAL; unit tests | ✅ `AVRADC` on the chip: 13 ADC clocks a reading (104 µs), 25 for the first; DEFAULT = the board's own 5V rail in the circuit (ratiometric), INTERNAL 1.1 V, EXTERNAL = AREF pin; bandgap and temperature channels; value = V · 1024 / V_REF (+ 0.02 step against our own 1 GΩ pin leak); ADR 035 |
| 2/8 | analogRead samples the circuit at the moment of the conversion (the chip runs up to 1 ms ahead today); source resistance and an unwired pin; speed | ✅ the chip stops at the sample-and-hold moment (1.5 / 13.5 ADC clocks), the circuit goes exactly there, then answers (`sampling` / `sample`); several boards wait for each other; 200 Hz sine read within 2 mV. A tight analogRead loop costs no more than Blink. Source resistance and noise not modelled (ADR 035); an unwired pin reads 0 |
| 3/8 | Inspector rows for a pin being read (volts and 0–1023); built-in *Potentiometer* program + sketch | ✅ *A0 analogRead* (new quantity `count`) and *A0 voltage*, first in the board's list; built-in *Potentiometer on A0* (value, mV, LED on D9 = value / 4) + `Potentiometer.ino`. Real compiled sketch (2.5 KB) prints the same `value:512,mV:2500`. Fixed: the HIGH-or-LOW Console warning no longer fires on pins used with analogRead |
| 4/8 | Example *Arduino: Potentiometer (analogRead)* + half-1 test: the reading matches the meter | ✅ example 13 *Arduino: Potentiometer (analogRead)* with a multimeter on A0 (23 examples, Zener 17); example specs can mirror a part, checks see the board's chip rows; e2e analogRead test (512 / 2.5 V / meter 2.500 V, slider to 1023) · owner half-1 test passed 2026-12-23 in Brave: slider 0 / 25 / 50 / 75 / 100 % → 0 / 256 / 512 / 768 / 1023, *A0 voltage* = M1 (1.250, 2.500, 3.750, 5.000 V), analogWrite 64 / 128 / 192, `value:768,mV:3750`, plotter follows the knob (85.7 % → 877, 4282 mV), M1 at 10 MΩ → 511 and 2.499 V, no HIGH-or-LOW warning |
| 5/8 | AREF pin and analogReference(): external reference, INTERNAL 1.1 V, warnings for unsafe wiring | ✅ reference in every reading (*A0 reference* row when not 5 V): 0.5 V → 102 / 465 (INTERNAL) / 155 (3.3 V on AREF); Console: AREF wired while the sketch reads with DEFAULT / INTERNAL (short circuit on a real chip) and AREF outside 0–5 V in red, EXTERNAL with nothing on AREF and below 1 V as warnings; ADR 035 §4 |
| 6/8 | Sensor example: LDR divider on A0 → Serial Plotter and an LED that follows by PWM | ✅ example 14 *Arduino: Night light (LDR)* (LDR + 10 kΩ on A0, LED on D9 = 255 − light / 4; 100 lx → 853 / 42, 1 lx → 170 / 213), built-in *Night light* + `NightLight.ino`, *light* and *led* in the Serial Plotter; 24 examples (Zener 18) |
| 7/8 | e2e, manual, deferred tests, ADR final, PDFs | ✅ e2e night light, gallery 24; manual new **9.10 Reading a voltage: analogRead** (two owner screenshots, references and AREF warnings), programs in 9.2, 9.11–9.12 renumbered, 24 examples; deferred 40.1–40.13 (Day 39 example numbers updated); ADR 035 accepted; both PDFs |
| 8/8 | Owner final test → DEVLOG, merge, next-session instructions (Days 41–45) | ✅ owner final test passed 2026-12-25 in Brave: night light 1.02 klx / 363 / 100 / 10.1 / 1.1 lx → 985 / 947 / 853 / 513 / 180 and analogWrite 9 / 19 / 42 / 127 / 210, curves opposite, no false warning; share link *Test 40.2: analogReference*: 102 and one red AREF message, then with EXTERNAL 155, *A0 reference* 3.3 V, no message · merge ⏳ |

## Notes (Day 40)
- The GitHub repository was private from 2026-12-23 to 2026-12-25 (changed from the owner's own connection). Private = no CodeQL, Vercel blocked, smaller CI machines: keep it public.
- *Browsers · webkit on macos-latest* can end as *cancelled* with no test run when GitHub has no Mac runner free ("The job was not acquired by Runner"): re-run the job.

## Day 39 steps (8) — merged 2026-12-22 (`f6b6179`)
Owner decision 2026-12-22: no own fast AVR core for now; Day 39 builds on avr8js.

| Step | Task | State |
|---|---|---|
| 1/8 | ADR 034 + PWM from the chip's timers: analogWrite pins 3, 5, 6, 9, 10, 11 at 490 / 980 Hz as edges into the circuit at their exact cycle; built-in *PWM fade* program; unit tests (frequency, duty, 0 and 255, millis unchanged) | ✅ the chip read an output from PORTx, so timer-driven pins never changed: now from the port's output value (`pinState`); all six pins measured (D5/D6 976.6 Hz, D3/D9/D10/D11 490.2 Hz; duty exact on phase-correct, avr8js fast PWM one tick short = ADR 034 §2), 1/255 pulse 128 cycles; built-in *Fade* (D9, Timer1, 0 → 255 → 0 in 3.06 s) + `Fade.ino`; cosim: LED current switches at 490 Hz, mean follows the duty; 6 tests |
| 2/8 | Edge cost: thousands of edges a second through the solver at 1× real time; measure and speed up; Low-end budget | ✅ measured: a PWM edge with stored energy = 60–100 steps, each too slow (28-unknown matrix rebuilt and factored every Newton iteration; 25 unwired Uno pins coupled to GND). Now: MNA structure built once, KLU-style refactor (same pivots, fallback below 1e-3), scratch per ordering, unwired pins stamped alone at their solved voltage (= DC to 1e-9 V), first step after a live change like after an edge. *Fade + 1 µF* 0.5 s: 12.9 s → ≈ 3 s (Node); studio *Fade + 10 µF* 0.53–0.60× real time. Tests: refactor = fresh factorisation, refuses other structure / unsafe pivot, snapshots independent, unwired pins = DC |
| 3/8 | What a person sees: LED brightness by eye (averaged), multimeter DC = average, Inspector shows duty and average for a PWM pin; scope shows the square wave | ✅ parts declare `averaged` readouts (LED / RGB / 7-segment / buzzer 30 ms, multimeter and Uno pin voltages 100 ms); the transient keeps exponential averages (value held between solutions) → `DcPart.averages`; canvases use `perceivedResult` (glow, meter, buzzer), Inspector and scope keep the real values; chip `timerOutputs()` from the registers → board rows *D9 PWM duty (analogWrite 125)*, *frequency*, *average voltage*. Fade: the eye sees 49 % at duty 125/255 while the instant value is full or off. Tests: averages, rows, perceivedResult, timer outputs |
| 4/8 | Example *Arduino: LED fade (PWM)* + half-1 test | ✅ example 11 *Arduino: LED fade (PWM)* (D9 → 220 Ω → LED; checks: off at 15 ms, pulses reach 12.6 mA and drop to 0 at brightness 125) + `Fade.ino`; 20 examples (Zener now 15); e2e PWM test (duty / 490.2 Hz / average rows, glow between 0.1 and 0.5); found: a meter in a slow-motion circuit lagged (100 ms of circuit time) → averages run in watching time (`watchAt(scale)`); full unit suite green · owner half-1 test passed 2026-12-22 in Brave (share link *Test 39.1*: LED fades smoothly; meter 1.232 V = *D9 average* 1.232 V, 4.000 V = 4 V; duty 19.61 % = 50/255, 78.43 % = 200/255; 490.2 Hz; D9 4.682 V / 12.64 mA ↔ 0 V; LED 12.64 mA, 63.18 %; speed ≈ real time). Fixed after it: the long PWM labels were cut off in the Inspector → four short rows *D9 analogWrite*, *PWM duty*, *frequency*, *average* |
| 5/8 | tone(): passive buzzer part that sounds at the pin's frequency (Web Audio), noTone; built-in melody program; Timer2 | ✅ new part *Buzzer (passive)* (coil 5 V / 30 mA, same symbol and footprint); `heard` readouts: the transient finds frequency (upward crossings of the 20 ms mean) and swing → `DcPart.tone` + Inspector *Sounds at*; canvas waves + audio at that pitch. `toneTimer2` = the core's prescaler/OCR rule (440 → 440.1 Hz, 262 → 262.6 Hz); built-in *Melody* (Timer2 CTC + compare interrupt toggling D8, C4…C5, 250 ms / 50 ms, 1 s pause) + `Melody.ino`; example 12 *Arduino: Melody (tone)* (21 examples). Tests: timer values, D8 frequencies and gap, buzzer heard at 262.6 / 440.1 Hz and silent in the pause |
| 6/8 | Motor speed via PWM: example (D9 → transistor → DC motor + flyback diode), speed follows the duty | ✅ example 20 *Arduino: Motor speed (PWM)* (D9 → 220 Ω → 2N7000, small gear motor 180 mA stall / 30 mA free / 10 % load, 6 V, flyback 1N4007; runs the built-in Fade; `MotorSpeed.ino`); measured 117 rpm at 20 % (dead zone), 5180 rpm at 49 %, 7873 rpm full, Q1 ≤ 171 mA; unloaded motor near full speed at any duty (DCM physics, in the notes). Step error now checked only on stored states (SPICE-style): ngspice tests unchanged. 22 examples (Zener 16). Open: this circuit runs ≈ 0.05× real time (see open issues) |
| 7/8 | e2e, manual, deferred tests, ADR final, PDFs | ✅ e2e melody test (pitch within 1 Hz of a timer note), parts count 36, gallery 22 (Zener 16); manual new **9.8 Dimming and speed: PWM** and **9.9 Sound: tone() and the passive buzzer** (screenshots from `manual:screenshots`), programs Fade / Melody in 9.2, Buzzer (passive) in the parts tables, 9.10–9.11 renumbered, 22 examples, changelog; deferred 39.1–39.17; ADR 034 accepted; both PDFs |
| 8/8 | Owner final test → DEVLOG, merge | ✅ Values passed 2026-12-22 in Brave: Melody (*Sounds at* 330.7 Hz, 2.855 V / 17.13 mA), motor (7560 rpm at 1.742 s, 5871 rpm at 3.942 s with analogWrite 145 = 56.86 %, 490.2 Hz, no pin warning; Speed 6–8 %). Found and fixed before the Melody test: no silence between notes, 37 Hz growl at each note start (two periods in a row must agree now). Motor drawing spaced out. Melody sounded clean (owner's ear) · owner approved 2026-12-22 |

## Day 38 steps (8) — approved 2026-12-21
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 033 + the chip's serial port | ✅ avr8js `AVRUSART` on the chip: bytes out with their cycle (≤ 65 536 waiting, older dropped and counted), bytes in fed one character time apart from the receiver's own callback (no per-instruction cost), ≤ 4 096 waiting; TX (D1) idles HIGH, RX (D0) an input while the port is on; reset clears; 9600 → 9615 baud as on a real Uno; `serialEchoProgram` (own assembly, + `sbrs`/`sbrc` in the assembler); 5 unit tests |
| 2/8 | Worker → studio data path | ✅ cosim `takeSerial` / `serialPorts` / `writeSerial`; snapshots carry chunks (chip time per byte) and ports; host `writeSerial(part, text)` validated (≤ 1 024 chars, UTF-8); studio `serial-log` (UTF-8 across chunks, \r\n lines with first-byte time, control characters as pictures, ≤ 2 000 × 2 000, garbled at a wrong baud rate) + store per project/board; 6 + host tests |
| 3/8 | Serial Monitor panel | ✅ tab beside the Console (Alt+9): status (not running / Serial is off / Serial.begin(9600) · sending and receiving), timestamps, autoscroll, Clear, baud 300–250 000 with a mismatch warning + *Use 9600*, send box with line endings and ↑↓ history, hints when nothing was sent; Console line once per run. Browser (real compile, 3.4 KB): *Hello from A1*, *Count: n* every 0.5 s, *You sent: hello robot*; 115200 → garbled + warning |
| 4/8 | Example + half-1 test | ✅ built-in *Serial echo* + `SerialEcho.ino`; example 9 *Arduino: Serial Monitor* (check: D1 5 V); e2e `serial.spec`; fixed: Stop left the monitor saying the port was open · owner Section 1 passed 2026-12-20 in Brave (greeting, echo *hello robot*, ↑ recall, 115200 → garbled + warning, *Use 9600*, timestamps, Stop). Fixed after it: a panel added to an older saved layout (Serial Monitor) was not saved, so it vanished at the next load (bug since Day 14) → saved at once, e2e; garbage from a wrong baud rate ran into the next readable line → a baud change starts a new line, unit test · owner Section 2 passed 2026-12-21 (share link *Test 38.2: Serial counter*: compiled + uploaded 15.4 s local, 3.4 KB of 32 KB; Count 17 at t = 8.70 s, Count 87 at 43.93 s = one per 0.5 s; *You sent: hello robot* between Count 59 and 60; Stop → Not running, D1 5 V while running) |
| 5/8 | Serial Plotter | ✅ `serial-plot` (Arduino IDE 2 lines: `1.5 2.3`, `temp:21.5,hum:40`, `temp: 21.5`; words skipped; ≤ 8 curves, ring of 5 000 points, chip time on x) fed by finished log lines; Serial Plotter panel beside the Serial Monitor (Alt+0): uPlot like the scope, legend with colour, last value, click to hide; Pause keeps new points (legend shows the frozen values); 50–2 000 points; mismatch warning; theme colours `--ch5…8`; View toggles (shortcuts, palette) bring a hidden tab to the front, the View menu checkbox still opens/closes; 14 unit tests |
| 6/8 | Plotter example; flood of prints at 115 200 baud; Low-end | ✅ built-in *Serial plotter* (own assembly, `call` added; lines = the sketch’s float output incl. `-0.00` for sin(PI)) + `SerialPlotter.ino`; example 10 *Arduino: Serial Plotter* (19 examples; Button 17, Zener 14). Flood (compiled, 115 200 baud, ~700 lines/s, 1366×768): first 64 long frames / 15 s (both serial panels re-rendered whole on every snapshot, Radix selects ≈ 10 ms) → selective subscriptions + plotter drawn outside React + Monitor as a virtual list (only visible lines on the page): **0 long frames, 60 fps, chip 1.00× real time, 0 bytes lost**, Monitor or Plotter visible. Plotter example 0 long frames (was 4.3 s / 5 s). Low-end: 7.8 plotter redraws/s |
| 7/8 | e2e, manual, deferred tests, PDFs | ✅ e2e: plotter test in `serial.spec` (legend, pause, hide, monitor text), shortcut test for reveal-then-close, 19 examples; ADR 033 §5–6 + consequences; manual new **9.6 Talking to the board: Serial Monitor and Serial Plotter** (two screenshots from `manual:screenshots`), 9.2 programs, 9.7–9.9 renumbered, 19 examples, Alt+8/9/0 in 7.9, View-menu screenshots re-taken; deferred 38.1–38.17; both PDFs |
| 8/8 | Owner final test → DEVLOG, merge | ✅ Section 1 passed 2026-12-21 (Serial Plotter example: 220 points at 10.05 s, sine + triangle ±1, period ≈ 1.9 s, hide triangle, plotter Pause *63 new points kept* while running, 50 / 2 000 points, Monitor lines `sine:…,triangle:…`, Clear); Section 2 passed (share link *Flood 115200*: 1.8 KB from the cache, 9600 → garbled + bar, *Use 115200*, n up by exactly 1 per line, sawtooth period 1.39 s, 5 000 points); owner screenshots in manual 9.6 (plotter, baud mismatch); full Chromium e2e 185/185 · owner approved 2026-12-21. Open: owner idea — plotter Pause icon could differ from the simulation Pause (owner mixed them up once); fast AVR core decision before Day 39 |

## Day 37 steps (8) — merged 2026-12-20 (`5ed0ba6`)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 032 + sketch model in core (project v9), Render guide, STATUS | ✅ ADR 032 (CodeMirror 6, sketches in the project, Upload = what the board runs); `mcu/sketch.ts` (compile-service names and limits, FNV-1a source key); project v9 `sketches`; edits add/edit/rename/delete file, upload (board → *Sketch*), board delete takes its sketch; typing merges into one undo step holding two copies; Uno program *Sketch (Code panel)*; Render guide step 4 (Blueprint + service branch → `develop`, done by the owner 2026-12-19) |
| 2/8 | Code panel: CodeMirror (lazy chunk), Arduino C++ highlighting + completion, studio theme | ✅ CodeMirror 6 (`@codemirror/*`, MIT, pinned; audit clean), loaded with the panel only; Arduino words marked (functions / constants / types, core `ARDUINO_WORDS`), completion with explanations, `Serial.` members, snippets with fields; theme from tokens, `--code-*` colours ≥ 4.5:1 (light 4.7–6.5, dark 5.5–11.2); each file keeps its own editor state; typing committed after 400 ms / blur / before compile; Code panel as a tab beside Canvas (Alt+8), Inspector *Write / Edit sketch* |
| 3/8 | File tabs (new / rename / delete), autosave with the project, share / export | ✅ tabs: + (name without extension → .h), double-click / F2 rename, × / Delete (Undo brings it back), ← → between tabs; name problems shown live under the tabs; saved with the project (reload keeps files + upload); share links keep sketches and leave the uploaded programs out only when the link would be too long |
| 4/8 | Verify / Upload (Alt+R / Alt+U) → half-1 manual test | ✅ Ctrl+R is the browser's reload → Alt+R / Alt+U (studio rule: Alt where Ctrl belongs to the browser); palette *Verify sketch* / *Upload sketch to the board*; Upload saves the program (one undo step), board → *Sketch*, running circuit restarts once; status line: not uploaded / uploaded (size) / edited since upload / other program. Browser (local 0.1-CPU service): two-file sketch compiled 4.8 s, uploaded 0.9 KB; button released → LED 12.64 mA, 1.903 V, D13 4.68 V (inverted sketch: proves the sketch runs); typo → `A1.ino:7:23: error: 'oops' was not declared in this scope` · owner Section 1 passed 2026-12-19 in Brave (two files, upload 13.5 s local cold, released LED 4.682 V / 12.64 mA, pressed D2 142.9 nV, D13 0 V / 0 A, kept after reload) · Section 2 passed 2026-12-19 (`oops.` → A1.ino:5:25 + 6:1, failed Upload kept the program, upload while running → one restart, Undo: Upload sketch to A1). Fixed after it: Undo / Redo of an upload restarts a running circuit with the program it puts back (once); wake-up note no longer claims the server slept. CI (Firefox) found zod building the sketch schema before eval was turned off (CSP violation) → all core zod imports go through `zod.ts`, guarded by a test |
| 5/8 | Errors on lines: squiggles, gutter, Problems list, click → file:line:column | ✅ lint marks (word under the column, gutter dot, hover, F8); Problems list with the compiler's notes; Console compiler lines carry their place (`StatusMessage.source`) and open it; marks only on files whose text is the compiled text (else the editor's moved marks stay, Problems says *changed since*); focus after the panel is laid out. Browser: pins.h:7:13 + A1.ino:5:23 marked, click → other file at the column, Console click from Canvas → cursor before `oops` |
| 6/8 | Blink / Button examples as sketches; Low-end mode + typing speed | ✅ new example 8 *Arduino: Blink* (beginner, checks 12.6 mA at 0.5 s, 0 at 1.5 s), *button and LED* now 15; both carry `Blink.ino` / `Button.ino` (our text) and keep the built-in program (offline, no Arduino-core binary, ADR 029); typing: per key median 0.1 ms, p95 2 ms, max 6.2 ms, no long task |
| 7/8 | e2e, manual, deferred tests, PDFs | ✅ `code-editor.spec.ts` (marks, click → line from Problems and Console, Upload runs 250 ms blink, reload keeps it; tabs + Undo; Ctrl+/ comments in the editor, Alt+R); CSP-violation e2e; manual new 9.3 *Writing a sketch: the Code panel* (screenshot from `manual:screenshots`), 9.2 Sketch row, 9.4–9.8 renumbered, 17 examples; deferred 37.1–37.19; both PDFs. Found and fixed: Ctrl+/ in the editor opened the shortcuts window (editor keeps it now); the Code chunk (177 KB gzip) was downloaded at every studio start (next/dynamic + Dockview builds hidden panels) → React.lazy + first-visible: studio start 539 KB lighter. Full Chromium e2e: 173 passed, 8 failed while two production builds ran beside it; all 8 + panel specs again alone: 39/39 |
| 8/8 | Owner final test → DEVLOG, merge | ✅ Section 1 passed 2026-12-20 (Blink.ino:11:3 marked, Problems with hint; Problems click and Console click from Canvas jumped to line 11 before `dlay`); Section 2 passed (upload 26.3 s local cold, 0.9 KB, Program → Sketch, D13 4.682 V / 12.64 mA ↔ 0 V, Ctrl+/ comments in the editor and opens the shortcuts window outside); owner screenshot in manual 9.3 · owner approved 2026-12-20 |

## Day 36 steps (8) — merged 2026-12-19 (`5447b4d`); Render deploys from `develop`
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 031 + `apps/compile` service (node:http, no npm runtime deps, strict request checks, /health) | ✅ ADR 031; `config.ts` (bounded env), `request.ts` (≤ 16 files, safe names), `server.ts`, `main.ts` |
| 2/8 | Compile runner: arduino-cli per job folder, limits, diagnostics, source guard | ✅ `runner.ts` (60 s wall clock → process group killed, clean env, `GOMAXPROCS=1`), `diagnostics.ts` (file/line/column, server paths hidden, memory/CPU limits as plain 422), `source-guard.ts` (absolute/`..`/computed includes, .incbin, GCC dependency) |
| 3/8 | Cache by source hash, rate limits, CORS, security headers, queue | ✅ SHA-256 LRU 32 MiB; per-client buckets (30/60 per min requests, 6/6 per min compiles); one job at a time, 4 waiting → 503; allowed origins only; 95 unit tests |
| 4/8 | Docker image + CI job + local timing; half-1 test | ✅ arduino-cli 1.6.0 (sha256) + arduino:avr 1.8.8, non-root, tini, ulimit wrappers, warmed core cache, empty library index; CI job at 0.1 CPU / 512 MB; local 0.1 CPU: warm median 7.1–7.7 s, cached 5–96 ms; full CPU 0.8 s; memory bomb → 422 (cached 22 ms); timeout → 504, no zombies · owner test passed 2026-12-19 (0.1 CPU: Blink 15196 / 4497 / 4598 ms → median 4598 ms, cached 6 ms, Serial 5391 ms / 6688 B, errors broken.ino:4:1 + 5:15, unsafe refused; /health in Brave) · CI fixes: 413 closes the connection, HEX read through one file handle (CodeQL race), CI container allows 50 compiles/min, smoke test explains a 429 |
| 5/8 | Web client + CSP + Inspector "Sketch (.ino)" → compile → run; cold-start message | ✅ Program **From file (.hex or .ino)**; core `readCompileResponse` (zod) + web `compileSketch`; CSP connect-src = compile origin only; errors as file:line:column in the Console; wake-up note after 5 s; service warm-up at start (12.3 s after start, then ≈ 4.5 s). **Fixed:** false *D13 supplies 96.4 mA* with real firmware (pins checked against the applied drive; ADR 030 note); browser: FastBlink 4.4 s, 12.64 mA ↔ 0 A, no warning |
| 6/8 | Render deploy (blueprint + `docs/guides/render.md`), Vercel env var, live timings | ✅ owner deployed the Blueprint: https://robosim-compile.onrender.com (free, Singapore). Live smoke: warm median 2.0 s, Serial 2.4 s, cached 64 ms, warm-up 2.2 s; CORS 204 for the public site, 403 for others; headers; rate limit holds against forged X-Forwarded-For. Vercel `NEXT_PUBLIC_COMPILE_URL` set by the owner 2026-12-19 (Production + Preview develop) |
| 7/8 | e2e (mocked service), manual, deferred tests, ADR final, PDFs | ✅ e2e sketch test (errors → compiled → runs → unreachable) + CSP connect-src check; manual 9.2/9.3/9.7 with the owner's screenshot; deferred 36.1–36.15; ADR 031 §7–8; both PDFs rebuilt |
| 8/8 | Owner final test → DEVLOG, merge | ✅ Section 1 (local studio) passed 2026-12-19: Broken.ino 4:1 + 7:3, FastBlink 8.3 s / 0.9 KB, LED 4.682 V / 12.64 mA ↔ 0 V, no pin warning, cache hit. Wake note moved from 5 s to 12 s (appeared on a warm 8.3 s compile). Section 2 (Render live) passed; owner approved 2026-12-19 |

## Notes for Day 36 half 2
- First compile after a start is slow (owner: 15.2 s, then 4.5 s): the toolchain is read from disk. Render wakes a sleeping instance the same way → warm up at service start (Step 5/6) and show "waking the compile service" in the studio.
- Render: the owner's workspace already has 6 services (Singapore). Free instance hours (750/month) are shared per workspace; a sleeping service uses none. Check before deploying (Step 6).
- If live warm compiles on Render free miss 10 s: options to the owner (no paid service without asking).
- Emulator speed proposal (own fast AVR core, 1–2 Days) still waits for the owner's decision before Day 39.

## Day 35 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | Saturating driver (25 Ω, I_sc 100 mA) and clamp diodes on every Uno pin | ✅ Uno pins stamp `driveCurrentSlope` (tanh) + `clampCurrentSlope` (junction with 20 Ω series, leakage taken out between the rails) in Newton; short to GND 95–100 mA, 100 Ω load < 4 V, 12 V / 10 kΩ clamped at 5.6 V; Blink now 4.682 V / 12.64 mA |
| 2/8 | Inputs read back: pin voltage → Schmitt trigger → chip | ✅ before every 1 ms quantum (`TransientRun.pinVoltages`, `readPin`); level held across output spells and cleared on reset; hysteresis 2.6 / 2.2 V tested |
| 3/8 | Edge fast path: a circuit with no stored energy is solved once per edge | ✅ no state, no time-dependent part → one Newton solve per live change, none per quantum (was ≈ 34 steps per button edge); trace keeps vertical edges |
| 4/8 | Built-in Button program + Button + LED example; half-1 test | ✅ program `button` (D2 INPUT_PULLUP → D13); example 14 *Arduino: button and LED* (intermediate), checks run the chip; browser: released D2 5 V / LED off, held D13 4.682 V / 12.64 mA · owner test passed 2026-12-18 in Brave (released D2 5 V, D13 0 V, 0 A; held: LED lit, D13 4.68 V, anode 1.9 V, SW1 142.9 nV) |
| 5/8 | Live warnings: pin / group / supply current, clamp current, undefined input level, GND not wired | ✅ `mcu/pin-warnings.ts` checked after every pin change and quantum, each once per run (≤ 32), in the snapshot; the studio writes them to the Console (red when a real chip would be damaged), afresh after Stop → Run |
| 6/8 | e2e: Button + LED in the browser, warnings; frame budget | ✅ `mcu.spec.ts` Button + LED (5 V / 4.682 V / 12.64 mA, 10 Ω reported once); frame budget: CI (the sketch case from Day 34) |
| 7/8 | User Manual + deferred tests + ADR + PDFs | ✅ ADR 030; manual 9.1, 9.2, new 9.5 *Reading a button* (owner screenshot), 9.6 *Pin warnings*, 9.7, example 14; deferred 35.1–35.12 (34.1 updated); both PDFs rebuilt |
| 8/8 | Owner final test → DEVLOG, merge, next-session instructions | ✅ owner approved 2026-12-18 (100 Ω: 23.56 mA + warning; 10 Ω: 63.43 mA + red error; GND unwired: one warning, 0 V, LED dark — fixed after the first try showed −5 V and a duplicate warning) |

## Open issues from Day 34 (ADR 029)
- Emulator speed: owner measured Blink at 55–63 % of real time with the dev server, ≈ 80 % with the production build (i7-8550U). A generated jump-table dispatcher was slower (6–10 vs 10–12 MHz) and was dropped. Proposal for the owner (plan change, before Day 39 PWM): our own fast AVR core (decode once, lazy flags, differential tests against avr8js), 1–2 Days.
- Program files are kept for the browser session only → saved with sketches on Days 36–37.
- Breadboard shows the Uno as a lead fan → a real board drawing with the board views.
- The 62-part frame-budget case is flaky in CI (failed then passed on retry, also on PR #47 before Day 34) → look at it with the next frame-budget work (Day 39).

## Open issues from Day 33 (ADR 028)
- ~~Transient engine fails to converge when advanced 62.5 ns right after a live change~~ → fixed Day 34 (ADR 029 §5: first-step floor).
- ~~Resistive pin edges cost ≈ 20 engine steps~~ → fixed Day 35 (ADR 030 §3: one solve per edge without stored energy).
- PWM motor 0.04× real time → edge fix + envelope following, ≥ 1× with ≤ 1 % error → Day 39.
- Plan-source updates for the owner (PLAN.md is generated): Day 35 + edge fast path and tiny-interval fix; Day 39 + envelope following; Days 34 / 39 extend the frame-budget test.

## Day 34 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | avr8js 0.21.1 in core; strict Intel HEX loader | ✅ `mcu/hex.ts` (size, checksum, record types, flash bounds, no double writes; plain messages with line numbers); audit clean |
| 2/8 | Own Blink (MIT, no Arduino-core binary) + chip runner | ✅ `mcu/avr-asm.ts` (small AVR assembler), `mcu/programs.ts` (Blink with Arduino-style millis: Timer0 /64, 3/125 fraction), `mcu/avr-chip.ts` (CPU, Timer0–2, ports B/C/D, pin-change stop); edges within 1.1 ms of n s, drift < 0.06 % |
| 3/8 | Arduino Uno R3 part on the schematic | ✅ `board.arduino-uno` (header layout, "Microcontroller boards"), new `driven` property flag (never saved / shown), pins as Norton sources to the board's GND, GND = reference pin; Inspector shows Program and only driven pins |
| 4/8 | Chip + circuit in the worker; half-1 test | ✅ owner 2026-12-17 in Brave: LED blinks, D13 4.684 V / 12.64 mA, 115 s without error, Stop; found "Behind" (0.86× real time) → status bar shows the measured speed ("Speed 86 %") with an explanation instead. `mcu/cosim.ts` (1 ms input quantum, edges at their own time, 0.5 µs coalescing), sim host runs boards at scale 1; real time in the studio (5.035 s in 5.000 s). Engine fix: first step after a live change had no floor → stopped at t ≈ 41 s (ADR 029 §5); 1472 unit tests |
| 5/8 | Load your own .hex; chip Run / Pause / Reset | ✅ Program = Blink / Program file (.hex) / No program; Inspector **Load .hex…** (checked at once, session only, missing file warned at Run), **Reset board** (program restarts, time goes on); host validates files; e2e `mcu.spec.ts` (Chromium + WebKit) |
| 6/8 | Frame-budget case "editing while a sketch runs" | ✅ added to `editing.isolated.spec.ts`; production at 2.5× on the owner's laptop while it was loaded: idle 60.6, drag 59.4, pan 55 fps (p95 33 ms — the 62-part case also dropped then; CI is the judge) |
| 7/8 | User Manual section + deferred tests + PDFs | ✅ new chapter 9 *Microcontroller Lab: the Arduino Uno* (owner screenshot), 7.6 Speed; deferred 34.1–34.15; both PDFs rebuilt |
| 8/8 | Owner final test → DEVLOG, merge | ✅ owner approved 2026-12-18 (Blink on production, Reset board, missing-file warning, blink-250ms.hex loaded; program-file rows fixed after the test) |

## Day 33 steps (6) — owner accepted the four Phase 1 plan adjustments (2026-12-17)
| Step | Task | State |
|---|---|---|
| 1/6 | Research and baseline | ✅ avr8js 0.21.1 / rp2040js 1.4.4: MIT, no deps, audit clean. avr8js 17–34 MHz on the i7-8550U (1.05–2.1× real time). PWM motor today: ≈ 200 steps per edge → 0.04× real time at 490 Hz, 0.02× at 980 Hz |
| 2/6 | Board definition format | ✅ `mcu/board.ts` (zod, `robosim.board/1`, cross-field checks), `mcu/boards/arduino-uno.json` (31 pins), `BOARDS`; 13 tests |
| 3/6 | Pin ↔ circuit bridge (revised to a professional model after the owner's review) | ✅ saturating driver (25 Ω, I_sc 100 mA), Schmitt input (2.6 / 2.2 V typ, 1.5–3.0 V band flagged), PUD, clamp diodes judged by current (AVR182, 1 mA), on-board parts (L LED buffered, D0/D1 1 kΩ to USB-serial, RESET 10 kΩ, AREF 100 nF) and power limits (VIN 7–12 V); 38 tests. Earlier: `mcu/electrical.ts`: ATmega328P profile (25 Ω driver, 35 kΩ pull-up, 0.3 / 0.6 Vcc, 20 / 40 mA, group and supply limits), `pinMode` / `pinDrive` / `readPin` / stress checks; 16 tests incl. LED via the DC solver |
| 4/6 | Co-simulation timing (millis < 0.1 %) | ✅ prototype avr8js + transient: millis 0.006 %; blink 1 Hz / 100 Hz / 1 kHz at 0.8–1.1× / 0.5–0.6× / 0.17–0.23×; ≈ 20 steps per resistive edge; chip leads, circuit follows (sync at output changes, known events, input quantum 1 ms / 20 µs); same worker |
| 5/6 | PWM model + frame-budget plan | ✅ plain averaging 31–73 % wrong for a hobby motor (discontinuous conduction) → envelope following: ≤ 0.3 % error, 6–9× fewer periods over 2 s; exact edges while traced; Day 39 target ≥ 1× real time, ≤ 1 % error; frame-budget cases on Days 34 / 39 |
| 6/6 | ADR 028 accepted; owner final review; merge | ✅ owner approved 2026-12-17; squash-merged into develop |

## Day 32 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | Profile studio start-up | ✅ baseline Lighthouse (laptop) 74–75, TBT ~540 ms; closed dialogs did work at start-up (examples filter with a Unicode regex, graphics probe, shortcuts list); all long tasks were React rendering |
| 2/8 | Lighter start-up | ✅ dialogs code-split and mounted on first open (prefetched when idle); Breadboard / Oscilloscope / Analysis code-split; Oscilloscope tab added inactive; top bar and status bar memoized with stable `run` / `keysById` |
| 3/8 | Lighthouse gate in CI | ✅ `scripts/lighthouse-check.mjs` (Lighthouse 12.8.2 pinned, median of 5): CI runner — home 100, studio **97** (92–98), TBT 21 ms, A11y / BP / SEO 100 |
| 4/8 | Half-1 report + owner test | ✅ owner 2026-12-16: Lighthouse 92 in Incognito on the i7-8550U (LCP 0.3 s, TBT 230 ms); 64 with extensions (Lighthouse's own warning); dialogs and lazy panels open at once |
| 5/8 | Changelog v0.1.0, version 0.1.0, docs page | ✅ CHANGELOG 0.1.0; version 0.1.0 in all packages and the app; `/docs` (manual, what's new, browsers, help) linked from the home page; manual 2.2 with the live address; README status; deferred 32.1–32.7 |
| 6/8 | Phase 1 review and plan adjustments | ✅ `docs/reviews/phase-1-circuit-lab.md`: every Day met its done-when; proposed adjustments: decide the PWM model on Day 33 (Day 39 needs it), compile-service sandbox + Render account plan before Day 36, heavy views join the frame-budget test, start release PRs early |
| 7/8 | Owner final test → DEVLOG, merge into develop | ✅ owner 2026-12-16 (Docs, manual link, v0.1.0 everywhere; stale home page found and fixed) |
| 8/8 | Release: PR develop → main (merge commit), tag v0.1.0, production deploy (owner checks Vercel) | ✅ #45 merged (bf27745), tag v0.1.0, GitHub release, live site serves v0.1.0 |

## Day 31 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 027 — support matrix (Chrome/Edge 114+, Firefox 128+, Safari 17+), how each cell is tested, editing frame budget (≥ 55 fps, p95 ≤ 20 ms, no task ≥ 50 ms) at a calibrated slowdown (3× on a CI runner, 2.5× on the owner's laptop), production build, normal mode | ✅ done (accepted; §5 records the measured fixes) |
| 2/8 | Firefox + WebKit e2e projects (`E2E_BROWSERS`), CI matrix (Linux FF/WebKit, Windows Chromium/FF, macOS WebKit); fix every failure | ✅ locally (CI matrix: first run on this PR). WebKit local: 58 → 0 real failures. Fixed in the app: shortcuts follow `navigator.platform` (Safari UA on Windows showed ⌘), schematic keeps keyboard focus after a click on a part (WebKit moved it to <body>), number field commits the text it shows on Enter, part drag from the Parts list works without custom drag types, paste falls back to the last copy. Local Firefox cannot start on this Windows build (`mozglue` side-by-side error) → Firefox runs in CI |
| 3/8 | Editing frame-time test: 62 parts + 61 wires running; idle, drag all, drag one part (wires stretch), pan, wheel zoom, wire drawing | ✅ `editing.isolated.spec.ts` (`E2E_PORT` targets a production server; Low-end-off state follows the port). Baseline at 2.5×, production, normal mode: 2–24 fps |
| 4/8 | Fix slow spots until the budget holds | ✅ mostly: at 2.5× now 55–60 fps idle-running, drag all, wheel zoom, wire drawing; drag one part 48–55, pan 53–56 (some frames dropped, p95 33 ms). Fixes in ADR 027 §5. Also fixed: duplicate React keys for overlapping wires (current dots). Remaining gap → Step 6 with the CI gate |
| 5/8 | Browser-specific checks, unsupported-browser notice | ✅ notice for browsers missing Popover / oklch / layers / structuredClone / CompressionStream / ResizeObserver (core `checkBrowserSupport`, e2e). Browser fixes found by the owner and CI: Brave's made-up memory no longer turns Low-end on; Inspector read-only rows no longer use label-for to nothing; Analysis fields named; `interest-cohort` dropped from Permissions-Policy; Firefox copy/cut/paste on the canvas (key-driven, event wins) |
| 6/8 | Frame budget gate in CI, frame-rate readout, Low-end check, Lighthouse re-run | ✅ CI (GitHub runner, 3×): 58.7–60.5 fps in every action, p95 16.8 ms, no long tasks — the test runs in the required job. View ▸ Show frame rate (status bar). Panels mount as transitions (start-up TBT ~600 → ~310 ms). Lighthouse studio: Perf 72–81, A11y/BP/SEO 100 (open issue) |
| 7/8 | User Manual section + deferred tests + PDFs | ✅ manual 2.1 (browser versions, notice), 7.7 (frame rate, Brave), new 7.10; deferred 31.1–31.14; both PDFs rebuilt |
| 8/8 | Owner final test → DEVLOG, merge | ✅ done (owner approved 2026-12-16 in Edge: frame rate, copy / paste, delete, undo; CI green in all six browser cells) |

Owner's test laptop (2026-12-16): Intel Core i7-8550U, 12 GB RAM, Intel UHD 620 + AMD Radeon 530, Windows 11. No Mac, no Linux desktop (WSL only): real Safari and a Linux desktop are deferred tests until the owner has a Mac.

## Day 30 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 026 — example gallery: examples as checked data in core, notes in the file (v8) | ✅ done (Accepted) |
| 2/8 | Core: `buildProject` (shared with the e2e circuits), 15 examples (Ohm's law → active low-pass filter), format v8 project notes | ✅ done (layouts checked as rendered drawings; supply joined by a VCC label where a wire would cross the feedback loop) |
| 3/8 | Textbook checks for every example (DC, held controls, transient, AC) run in CI | ✅ done (`examples.test.ts`: 36 checks, each from the hand formula; a held button is applied like the app does; 1359 unit) |
| 4/8 | Examples window (File ▸ Examples…, Ctrl + K, empty studio): thumbnails, level filter, search, opens a copy; Inspector ▸ Project ▸ Notes; e2e | ✅ done (`examples.spec.ts` 3/3: every example opens and solves in the browser with its textbook net voltages; owner tested 2026-12-16: divider 3.84 → 6 V and Undo, a second independent copy, button 13.14 mA held, filter Bode 20.00 dB / −3 dB at 1.59 kHz) |
| 5/8 | ngspice cross-check of every DC example; example links (`/studio#example=<id>`) | ✅ done (10 examples with exact SPICE cards join the reference set: 28 operating points, 8 AC; the other 5 use instruments / regulators / LM358, textbook checks only. Unknown example link → warning) |
| 6/8 | Gallery polish: keyboard, Low-end mode, Help ▸ Examples, home page link | ✅ done (focus starts in search, Tab to cards, Enter opens; reduced motion respected; home "Try an example" → `/studio#examples`; e2e 5/5, 1372 unit. Full local e2e 163/167: 4 Run-timing tests failed under load and pass alone 11/11) |
| 7/8 | User Manual section + screenshots + PDF; deferred checks | ✅ done (manual 8.23 with 6 owner shots; deferred 30.1–30.15 + PDF) |
| 8/8 | Owner final test → DEVLOG, squash-merge, new-session instructions (Days 31–35) | ✅ done (owner approved 2026-12-16: example link + Run, unknown link warning, home → keyboard → Zener 5.15 V, Help ▸ Examples) |

## Day 29 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 025 — export: one SVG writer in core, PNG from it, BOM grouping, CSV safety | ✅ done (Accepted) |
| 2/8 | Core: schematic → standalone SVG (`schematicSvg`): hex colours, real size in mm, light / dark, escaped text | ✅ done (every part exports in IEC and ANSI; 8 tests) |
| 3/8 | PNG (SVG drawn on a canvas, 150 / 300 / 600 dpi, 8 192 px cap); BOM (`buildBom`, `bomCsv`); shared safe file names | ✅ done (grouping by every electrical property, natural designator order, CSV formula-injection guard) |
| 4/8 | File menu + command palette entries; e2e; owner half-1 test | ✅ done (e2e `export.spec.ts` 5/5; 1259 unit; owner tested 2026-12-15: SVG, PNG 917 × 653, BOM in Excel, empty-project messages passed) |
| 5/8 | Export dialog: preview, theme, background, symbol style, PNG resolution | ✅ done (File ▸ Export schematic image…; segmented radio groups in `@robosim/ui`; choices kept in `robosim-export`; ADR 025 §9; e2e 6/6) |
| 6/8 | Compatibility: SPICE deck in LTspice, SVG in Inkscape / KiCad, CSV in Excel / LibreOffice | ✅ done (`compat.test.ts`: SPICE 3 cards only, plain SVG 1.1 for every part × style × theme, strict RFC 4180 read-back; 1269 unit. LTspice / Inkscape / LibreOffice not installed here: real-app checks go to deferred tests in Step 7) |
| 7/8 | User Manual section + screenshots + PDF; deferred checks | ✅ done (manual 8.22 with 4 owner shots; deferred 29.1–29.13 + PDF) |
| 8/8 | Owner final test → DEVLOG, squash-merge, note for Day 30 | ✅ done (owner approved 2026-12-15: window, PNG 1833 × 1305 transparent dark, remembered choices, palette → SVG) |

## Day 28 steps (8)
Plan changed 2026-12-14 (owner decision, ADR 024): no ngspice is shipped to users, because every ngspice build contains LGPL code (numparam). Our own engine does the analyses, and ngspice is a test reference in CI only.

| Step | Task | State |
|---|---|---|
| 1/8 | ADR 024 — SPICE: own analyses, ngspice as test reference (licence findings) | ✅ done (owner chose "own engine + CI check" 2026-12-14) |
| 2/8 | SPICE netlist export: a card in each part file; File ▸ Export SPICE netlist; tests | ✅ done (23 parts have an exact card; breakdown written as its own reverse branch; e2e `spice.spec.ts`) |
| 3/8 | ngspice reference harness: pinned Docker image + script; reference results in the repo; CI job | ✅ done (`tools/ngspice/Dockerfile`: official ngspice-47, SHA-256 checked; `scripts/spice-reference.mjs [--check]`; workflow `spice-reference.yml`) |
| 4/8 | Cross-check: our DC operating point vs ngspice on reference circuits; owner half-1 test | ✅ done (15 circuits agree within 1.25 µV; test allows 10 µV / 0.001 %; 1211 unit) |
| 5/8 | DC sweep in our engine; plot | ✅ done (`solveCircuitDcSweep`, warm start from the previous step; 7 sweeps vs ngspice `.dc` within 1.6 µV) |
| 6/8 | AC small-signal analysis and Bode plot in our engine; checked against ngspice | ✅ done (`solveCircuitAc`: every stamp fitted as g + c·h + d/h, no per-part AC code; 7 AC analyses vs ngspice `.ac` within 1e-11 (linear) / 4.9e-7 (junctions); inductor card now has its snubber; Analysis panel with uPlot, readout, −3 dB points, re-run on edit; e2e `analysis.spec.ts`) |
| 7/8 | User Manual section + screenshots + PDF; deferred checks | ✅ done (8.21 with 3 owner screenshots; tab-name tooltip in 7; deferred 28.1–28.20 + PDF) |
| 8/8 | Owner final test → DEVLOG, squash-merge, note for Day 29 | ✅ done (owner approved 2026-12-15; Bode charts side by side in a low panel and the tab-name tooltip added from the test) |

## Day 27 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 023 — polish: wire colours in the file format, datasheet links (choice and safety), UX review checklist | ✅ done (Accepted) |
| 2/8 | Pin-name tooltips in schematic and breadboard (part · pin · function · net · DC voltage) | ✅ done (`pinInfoText`, `pinNets`; a pin tooltip wins over a ratsnest line ending there) |
| 3/8 | Schematic wire colours (Inspector + palette), saved in the file (format v7, migration, tests) | ✅ done (6 colours + Auto; light/dark shades ≥ 3.6 : 1; cut wires keep the colour; multi-wire selection) |
| 4/8 | Datasheet links for every real part in the Inspector (https, known maker sites, safe new tab); owner half-1 test | ✅ done (9 parts, links checked by hand; AMS1117 none: maker serves HTTP only; e2e `polish.spec.ts`; 1189 unit) |
| 5/8 | Part artwork: refine breadboard bodies and Parts-panel icons (our own style) | ✅ done (shared sheen / dome shading, waisted resistor body; off in Low-end mode. Parts-panel icons already use our own symbols, unchanged. Owner request: typable breadboard zoom, shared `ZoomField`) |
| 6/8 | UX review checklist (`docs/testing/`) run over every panel; fix what it finds | ✅ done (15 rows; found and fixed: Breadboard zoom buttons had no tooltips and no F / + / − keys) |
| 7/8 | User Manual section + screenshots + PDF; deferred checks | ✅ done (manual 8.20, 4 owner shots; deferred 27.1–27.17) |
| 8/8 | Owner final test → DEVLOG, squash-merge, note for Day 28 | ✅ done (owner approved 2026-12-13; squash-merged, PR #37) |

## Day 26 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; STATUS; ADR 022 — view sync (per-view connectivity, ratsnest, cross-probing) | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Core: schematic-only and board-only connectivity, their difference as ratsnest pairs (shortest lines); tests | ✅ done (`breadboard/sync.ts`, 10 tests; 500 parts well under 400 ms) |
| 3/8 | Breadboard ratsnest: dashed lines for schematic connections not yet built, "N to build" counter; Canvas ratsnest for board-only connections | ✅ done (amber = to build / draw, red = conflict) |
| 4/8 | Help fix: click a ratsnest line → add the missing wire (schematic) or jumper (board); parts not yet on the board offered in the tray | ✅ done (2 e2e tests in `breadboard.spec.ts`; 1169 unit; owner half-1 test passed 2026-12-13: Section 1 breadboard → schematic, Section 2 schematic → breadboard) |
| 5/8 | Cross-probing: selection and net highlight in both views; zoom-to-fit after resize fix (open issue) | ✅ done (`probeNet`; fit measures the panel live and re-fits on a resize within 600 ms; sync line backdrop; status counts both directions) |
| 6/8 | Round-trip tests: random edits in either view, delete / undo / property edit / save–load keep one netlist; e2e | ✅ done (`sync-roundtrip.test.ts`, 120 seeded circuits; found and fixed: a fix wire ending under another wire joined its net, a jumper between already-joined strips; new `takeOffBoard` = Shift+Delete; 1178 unit, 6 breadboard e2e) |
| 7/8 | User Manual section + screenshots + PDF; deferred checks | ✅ done (manual 8.19 with 3 owner shots, 8.18 Shift+Delete; deferred 26.1–26.16) |
| 8/8 | Owner final test → DEVLOG, squash-merge, note for Day 27 | ✅ done (owner approved 2026-12-13; squash-merged, PR #36) |

## Day 25 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | ADR 021 — breadboard view; project format v6 (`part.board`, `project.breadboard`) | ✅ done |
| 2/8 | Connectivity model: strips (a–e, f–j per column, four rails), jumpers; netlist from both views; tests | ✅ done (`breadboard.test.ts`: LED on the board gives the schematic's current) |
| 3/8 | Breadboard drawing (our own style) and the Breadboard panel (tab beside Canvas) | ✅ done |
| 4/8 | Parts snap to holes: place from Parts / tray, drag, R turns about the middle, Delete, undo; hover lights the strip | ✅ done (e2e `breadboard.spec.ts`; 1158 unit, 150 e2e; owner tested 2026-12-12: passed) |
| 5/8 | Jumper wires: draw hole to hole, colours, delete | ✅ done (core addJumper / setJumperColor / removeBoardItems; e2e) |
| 6/8 | DC results on the breadboard; examples; e2e | ✅ done (voltage on hole hover, LED glow; 3 breadboard e2e tests; 1159 unit) |
| 7/8 | User Manual section + screenshots + PDF; deferred checks | ✅ done (manual 8.18, two owner shots; deferred 25.1–25.21) |
| 8/8 | Owner final test → DEVLOG, squash-merge, block-end instructions for Days 26–30 | ✅ done (owner approved 2026-12-12; merged into develop as `71dd23c`, PR #35) |

## Decisions (Day 26)
- ADR 022 accepted. Parts, selection, netlist and results are shared (one part list); only placements and each view's own connections differ. The difference is computed from the project after every edit (two `buildNetlist` runs + a Kruskal spanning tree per net), never stored.
- To build (breadboard, amber): one schematic net, several board groups. To draw (schematic, amber): one board net, several schematic nets; red **conflict** when both schematic nets are already wired elsewhere (or ground). Conflicts are explained, never auto-fixed.
- Fixes: a jumper between free holes of the two strips (closest pair, in the selected jumper colour); a schematic wire pin to pin with one corner (the corner passing over the fewest pins). One undo step each.
- Cross-probing (ADR 022 §6): one selected wire, label or jumper lights its whole net (full netlist) in both views and names it in both titles.
- Delete on the board removes the part from the project (as in Fritzing); **Shift+Delete** takes it off the board only (`projectEdits.takeOffBoard`).
- Fixes refuse what would connect more than the line shows: a schematic pin with another wire passing over it (ending a wire there cuts that wire, ADR 009), strips already joined.
- Owner final test (2026-12-13), found and fixed: a click on a breadboard part nudged it a hole (now a 4 px drag threshold); red conflict and amber to-build lines looked alike (conflicts are now thicker red dots, every line has a hover label); after Maximize / Restore the keyboard stayed on the header button, so F (zoom to fit) did nothing (focus now returns to the panel, `packages/ui` dock).
- The breadboard says "Matches the schematic" only when both directions are empty (found in my half-2 check: a board-only circuit showed it).
- Dev note: after a branch switch, Turbopack served an old `globals.css` (no breadboard rules) even after a restart; clearing `apps/web/.next/dev/cache` fixed the server, and the browser needed its cached CSS refreshed (same file name).

## Decisions (Day 25)
- ADR 021: one part list, one netlist (Fritzing model): breadboard strips and jumpers add connections next to the schematic's wires. A part may be in the schematic only; it joins the breadboard when placed there.
- Board on a 100-mil pitch; half board 30 columns (400 tie points), full 63 (830). Rails split in groups of five holes.
- Footprints per part type (pin offsets in pitches + a body kind); rotation in quarter turns, no flip. Off-board devices (supplies, instruments, motor, ground) are drawn as a box with leads.

## Day 24 steps (8)
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 020 — battery, linear regulator and fuse models | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Battery: EMF + internal resistance, capacity, time to empty; quantities mAh and h | ✅ done (`power-parts.test.ts`) |
| 3/8 | Linear regulator model: regulation, dropout, current limit, ground current; Newton limiting; fuzz | ✅ done (0.55 % unsettled in 2000 random power circuits) |
| 4/8 | Parts 7805 and AMS1117-3.3: symbol, readouts, ratings, dropout warning; 3.3 V rail example + e2e | ✅ done (e2e `power-parts.spec.ts`; owner tested 2026-12-11: passed) |
| 5/8 | Fuse: I²t melting, blows and stays open in Run, symbol drawn blown | ✅ done (fast 0.5 A²s / slow 3 A²s per A², holds 1.5 × rating; breakpoint at the melting moment) |
| 6/8 | Examples (rail with fuse, battery sag), fuzz, e2e | ✅ done (fused rail test + e2e; fuse in the power fuzz; 1140 unit tests) |
| 7/8 | User Manual section + screenshots + PDF; deferred checks | ✅ done (manual 8.17, 4 owner shots; deferred 24.1–24.16) |
| 8/8 | Owner final test → DEVLOG, squash-merge, note for Day 25 | ✅ done (owner approved 2026-12-12; merged into develop) |

## Decisions (Day 24)
- ADR 020 accepted. Battery = EMF + R_int (> 0, so batteries may be paralleled; the ideal cell is the DC voltage source). Capacity in mAh (new quantity `charge`, stored in C) and time to empty in hours (`hours`); no discharge curve over time.
- Regulator = one behavioural Newton stamp: pass current = sp(softmin(g·error, (V_in − V_do − V_out)/r_do, I_lim)), corners 10 mA wide in current; ground current 4 mA + 1 mA divider. Newton limits OUT − GND and IN − GND (step halves when the direction turns back): needed for two regulators in a row.
- New warning `dropout`: a regulator's output more than 2 % low names the input it needs (datasheet dropout 2 V / 1.1 V).

## Day 23 steps (10)
| Step | Task | State |
|---|---|---|
| 1/10 | Day branch; ADR 019 — output device models; units rpm and N·m | ✅ done (Accepted; owner delegated the choice) |
| 2/10 | DC motor model: R, L, back-EMF + inertia, Coulomb/viscous friction, load; DC and Run; tests vs closed form | ✅ done (`motor.test.ts`: 9000 rpm / 70 mA at 6 V, start-up curve within 1 %, coast-down) |
| 3/10 | Motor part: datasheet properties, shaft-load slider (% of stall torque), turning ring + rpm tag on the canvas | ✅ done (e2e `output-devices.spec.ts`) |
| 4/10 | Active buzzer: rated current, polarity, sounds from 3 V, 7 V rating; sound waves; tone while Run plays (View ▸ Play buzzer sound) | ✅ done |
| 5/10 | Relay SPDT: coil + snubber, pull-in 75 % / drop-out 10 %, operate 10 ms / release 5 ms; contact drawn from the result | ✅ done (owner tested 2026-12-10: passed) |
| 6/10 | 7-segment display (common cathode / anode) | ✅ done (LED array of 8 LED junctions; lit segments drawn; pin names on the symbol) |
| 7/10 | RGB LED (three dies, mixed glow) | ✅ done (R 2.0 V, G/B 3.2 V; additive glow) |
| 8/10 | Examples, fuzz + speed tests, e2e | ✅ done (`output-examples.test.ts`: PWM motor speed control, relay + transistor + motor, RGB yellow; fuzz covers the new parts; e2e 7-segment + RGB) |
| 9/10 | User Manual section + screenshots + PDF; deferred checks | ✅ done (8.16 with five owner screenshots; 8.14 grip; deferred checks 23.1–23.26) |
| 10/10 | Owner final test → DEVLOG, squash-merge, note for Day 24 | ✅ done (owner: 7-segment, RGB, PWM motor passed 2026-12-11) |

## Decisions (Day 23)
- ADR 019 accepted. Motor from datasheet values (R = V/I_stall, k = (V − I₀R)/ω₀, J = τ_m·k²/R); no-load friction half Coulomb, half viscous. DC: piecewise-linear two-terminal element; Run: speed is a state (backward Euler, folded into the step's branch equation).
- **Fixed (older than Day 23):** opening a switch in series with any coil stopped Run ("could not continue") — an ideal inductor's current had nowhere to go. Every coil now has a winding snubber (R = 10 kΩ, C = L/R², ζ = 0.5): no DC current, RL/RLC curves unchanged (0.02 %), a finite spike (≈ I·10 kΩ) that a flyback diode clamps (tested). Sized per coil after a fixed 1 pF rang almost undamped on a 0.1 H coil (25 000 steps per switch-off → 716).
- Units: speed stored in rad/s, shown in rpm; torque N·m. Quantities have an optional display scale (percent and rpm).
- Symbol states may be `result` states (drawn from a live result, never saved): the relay's contact.
- Parts search: an output part's main value is a rating, so "9V" still offers the voltage source first.
- 7-segment display and RGB LED are LED arrays (`circuit/led-array.ts`) of the single LED model; their segment / colour pins are optional (no warning when a digit leaves some open); symbols can print pin names (`pinText`).
- **Fixed (older than Day 23), found by the PWM motor example:** a coil switched by a PWM-driven MOSFET stopped Run. (1) the predictor kept the point before a jump; (2) trapezoidal ringing after a jump → 3 backward-Euler steps after every restart; (3) MOSFET Newton without limits → SPICE fetlim / limvds + noncon flag, and the body diode avalanches at V_DSS (2N7000 60 V, BS250 45 V); (4) a Run target 1e-18 s past an edge stopped the run. ADR 019 §7; tests in mosfet / generator / output-examples.
- Owner half-2 test (2026-12-10/11): 7-segment and RGB sections passed. Found and fixed: LED leakage shown as 4e-36 % (now 0 % below 1 nA); Run with a 500 Hz PWM motor crawled at 2 ms/s (time scale counted only the generator) → parts may give a settling time (motor 5τ), ADR 019 §8. Owner's PWM project (.rsim) with D1 wired backwards stopped Run at 45 / 103 ms: a corner inside a step → restart integration after 8 rejections in a row (ADR 019 §7.5, regression test). Owner: the control chip covered the circuit → chips drag by a grip, offset saved (project format v5, ADR 017).
- Buzzer sound: Web Audio square wave, only while Run plays, quiet (gain 0.04); View ▸ Play buzzer sound (on by default, saved in this browser). No permission needed.

## Day 22 steps (10 — step count chosen per Day, owner rule 2026-12-04)
| Step | Task | State |
|---|---|---|
| 1/10 | Day branch; ADR 018 — transistor and op-amp models | ✅ done (Accepted; owner delegated the choice) |
| 2/10 | BJT core model (Ebers–Moll + Early, NPN/PNP, limited exponentials) | ✅ done |
| 3/10 | BJT parts 2N3904 / 2N3906: symbols, readouts, region; tests vs hand calculations | ✅ done |
| 4/10 | MOSFET level 1 (N / P, body diode); parts 2N7000 / BS250; tests | ✅ done |
| 5/10 | Op-amp ideal + LM358-type macro (gain, GBW pole, rails, Rout); tests | ✅ done (owner tested 2026-12-08: passed) |
| 6/10 | Example circuits as tests: transistor switch + LED, CE amplifier, inverting / non-inverting, comparator | ✅ done (`semiconductor-examples.test.ts`; found and fixed: LM358 wind-up, no slew rate, `advanceTo(now)` bug) |
| 7/10 | Robustness: random circuits with transistors, messages, power warnings | ✅ done (0 bad in 40 000 random DC circuits; Norton op-amp output, GSHUNT + weak-pivot retries, island ties in Run; settle hints; LM358 40 mA warning) |
| 8/10 | Performance + Low-end mode | ✅ done (40 NPN inverters DC 184 ms; op-amp + CE 20 ms of Run in 276 ms; Low-end changes only the snapshot rate) |
| 9/10 | e2e + User Manual section + screenshots + PDF | ✅ done (`semiconductors.spec.ts` via generated .rsim files; manual 8.15 with 2 owner screenshots; 18 deferred checks 22.1–22.18) |
| 10/10 | Owner final test → DEVLOG, squash-merge, note for Day 23 | ✅ done (owner approved 2026-12-09; merged) |

## Decisions (Day 22)
- ADR 018 accepted. Shared `stampLinearized` (multi-pin Newton companion). BJT: limited exponentials above 10 A. MOSFET: level 1 + body diode; gate isolated (a gate on its own is a floating node).
- Op-amps: output driven from ground (`groundedPins`); the ideal output also counts as an ideal source to ground (`groundVoltagePins`) for the loop check. The LM358-type gain stage is **not** an unknown: x = (A₀·v_d + r·x_prev)/(1 + r) with r = τ/h, kept in the state array — a separate unknown could be lost to pivoting next to near-floating supply pins (found by the random-circuit test, seed 462).
- Half 2 (ADR 018 amended): LM358-type slew rate 0.3 V/µs and anti-windup; output as a Norton source (no branch); limits swap with too little supply. Solver: DC retries with GSHUNT (1 GΩ) and stiff floating ties, LU retries with a weak diagonal threshold (1e-12) before reporting singular; Run ties one node per groundless island and leaves hidden nodes out of the step error.
- Parts search: a whole word of a part name ("2n3904") beats a value reading of it (RKM 2.3904 n).
- e2e: the UI-kit specs (controls, theme, workspace) now open the page with `gotoHydrated` (`e2e/hydrated.ts`), which waits for React to hydrate. On the local dev server /ui-kit hydrates ~0.5 s after `goto` returns and early clicks were lost; CI (production build) was not affected.
- Found by the e2e run under load and fixed (older than Day 22): a project could be lost if the page was reloaded or closed while its autosave was being written. The write's timer was already cleared, so nothing was backed up, and the reload aborted the IndexedDB write. `flushForUnload` now also backs up saves in flight (`open-projects.test.ts`, ADR 005 amended).
- Zoom bar (owner request after the final test): the % value is a field — type 10–3200 and Enter; anything else is not applied and the status bar says why (`parseZoomPercent`, e2e). Replaces "click % = 100 %" (type 100).
- Wiring (owner, final test section 1): a new wire that passed over another wire's end was joined to it and shorted V2 to the generator. ADR 009 amended: wires join only at their ends. Starting or ending a wire on another wire (a click) cuts that wire there (`splitWireAt`); passing over joins nothing. Project format v4; migration 3 → 4 cuts old T-joints so old files keep their connections. Deferred checks 22.19–22.22.
- Dependencies: cross-spawn 7.1.1 and minimatch 11.0.10 overrides (new advisories 2026-12-08); `pnpm audit` clean.

## Day 21 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 017 — interactive parts (live properties, on-canvas controls) | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Live inputs: a running simulation takes switch / pot / light / temperature changes without restarting | ✅ done (`run.setProps`, `liveChanges`, worker `setLive`) |
| 3/8 | New parts: push button (NO / NC), LDR, NTC thermistor; tests vs datasheet formulas | ✅ done |
| 4/8 | On-canvas controls: toggle, press pad, sliders (mouse, wheel, keyboard); one gesture = one undo | ✅ done (owner approved 2026-12-04) |
| 5/8 | Tests: pot divider live, button + LED, LDR and thermistor dividers | ✅ done (e2e `interactive.spec.ts`, 4 tests; chips made compact so they do not cover neighbours) |
| 6/8 | Performance + Low-end mode | ✅ done (slider drag coalesced per frame; β shown as 3950 K) |
| 7/8 | e2e + User Manual section + screenshots + `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge, note for Day 22 | ✅ done (owner approved; merged) |

## Notes for half 2 (Day 21)
- Owner final check: Ctrl+Z after a drag seemed not to undo. Cause: a second press on the knob nudged the value (a new tiny gesture). Fixed: pressing the knob never moves it; it follows only when dragged (8 px grab zone); a press elsewhere on the track still jumps.
- ✅ β now shows as "3950 K" (new quantity kelvin).
- Dev build costs ~90 ms per edit (React development mode); production build measured 61 fps with 0 long tasks while dragging during Run, 60 fps in Low-end mode.

## Decisions (Day 21)
- **ADR 017** (Accepted 2026-12-03, owner delegated). Properties may be `live` (switch *Closed*, pot *Wiper
  position*, button *Pressed*, LDR *Light*, NTC *Temperature*): if only live values change while Run plays,
  the running transient swaps that part's device in place (`run.setProps`), re-solves at the present time
  and continues (BE restart like a source edge); anything else restarts from t = 0 as before.
- `momentary` properties (push button *Pressed*) are never saved, never undoable, hidden in the Inspector;
  held in `held-controls.ts` and overlaid on the drawing; released on window blur.
- New parts: `switch.push-button` (NO), `switch.push-button-nc` (NC), `sensor.ldr` (R₁₀ 10 kΩ, γ 0.7, dark
  1 MΩ, log slider 1 lx–100 klx), `sensor.ntc-thermistor` (10 kΩ, β 3950 K, −40…125 °C). New quantity lx.
- On-canvas control chips under each interactive part (HTML overlay, our own style); a drag, a wheel burst or
  a key burst (< 600 ms apart) is one undo step (history merge key). Bare ohm values in the parts search still
  rank plain resistors first.

## Day 20 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 016 — oscilloscope and function generator; uPlot 1.6.32 (MIT, no deps, audit clean) | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Function generator (sine / square / triangle / PWM): time-varying sources, edges hit exactly, DC = average | ✅ done |
| 3/8 | Oscilloscope part (A–D + COM, 10 MΩ inputs, display settings), every solver step recorded and sent to the studio | ✅ done |
| 4/8 | Oscilloscope panel: uPlot screen, time/div, V/div, trigger (source, slope, level, Auto / Normal / Single) | ✅ done |
| 5/8 | Tests: RC on the scope vs the formula; square wave into RC; sine through RC (amplitude and phase) | ✅ done |
| 6/8 | Performance (12–19 → 55 fps) and Low-end mode (≈8 scope redraws/s); panel opens when a scope is placed | ✅ done |
| 7/8 | e2e + User Manual 8.13 (two owner screenshots), Alt + 6, screenshots refreshed, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge; next-session instructions (end of block) | ✅ done (owner approved; merged) |

## Decisions (Day 20)
- **ADR 016** (Accepted 2026-12-02). Function generator `source.function-generator` (XFG): ideal source following a
  waveform; value at an edge = the level before it (left limit), so at t = 0 a square is low and rises right after;
  `Device.nextBreakpoint` makes the transient land exactly on every edge and restart there (BE, small step, fresh
  history); DC results use the average; Run shows ~5 periods of the slowest generator (`PERIODS_ON_SCREEN`).
- Oscilloscope `instrument.oscilloscope` (XSC): channels A–D (optional pins: unused ones are not a warning) to COM
  (reference pin, ADR 015) through 10 MΩ; settings are **display properties** (`PropertyDefinition.display`): saved,
  undoable, in the Inspector, but stripped from the circuit input (`solverProps`), so changing them never restarts Run.
- Recording: `run.trace(ids)` / `run.takeTrace()` (every accepted step, ≤ 100 000 points between reads); the worker
  sends it with each snapshot (`CircuitSnapshot.trace`); `scope-store.ts` keeps ≤ 200 000 samples per scope.
- Screen: `sweepStart` (trigger 1 div from the left, Auto / Normal / Single, 1 % trigger hysteresis, incremental
  search memo) and `thinTraces` (min/max per screen column on one shared time axis) in `@robosim/core`.
- Never freeze: `MAX_STEPS_PER_ADVANCE` = 50 000 per `advanceTo` → plain-word "could not continue … too many tiny
  time steps" (found by the random-circuit test, seed 456).
- Panel performance: the control strip and screen are memoised, a hidden panel skips drawing (redraws when shown);
  measured Run with a scope 12–19 → 55 fps (dev build).
- Owner test found: the Oscilloscope tab could be closed and the scope then looked broken → placing a scope now opens
  and shows the panel (`ScopeAutoOpen`); shortcut Alt + 6.
- Layout: Oscilloscope is a tab beside the Console (offered once to saved layouts); showing it makes that row ≥ 340 px.
  Voltage tags are no longer drawn on a lone pin with nothing connected.

## Day 19 steps (complete)
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 015 — instruments: multimeter part, COM reference, wrong use, current-flow dots | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Multimeter part (V / A / Ω, one branch model), reference pin, `meter-misuse` checks | ✅ done |
| 3/8 | Studio: LCD panel under each meter (4 digits, autorange, OL), live in DC and while Run plays | ✅ done |
| 4/8 | Tests: every mode vs hand calculation, no-ground Ω, transient, wrong use; e2e `multimeter.spec.ts` | ✅ done |
| 5/8 | Current-flow dots: per-wire current from pin currents (KCL on each net's wire tree) | ✅ done |
| 6/8 | Dots: performance, Low-end mode and reduced motion | ✅ done |
| 7/8 | e2e + User Manual, screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge | ✅ done (owner approved; merged) |

## Decisions (Day 19)
- **ADR 015** (`docs/adr/015-instruments-multimeter-and-current-flow.md`, Accepted 2026-12-01): the multimeter is an
  ordinary part (`instrument.multimeter`, designator XMM, red probe + / black probe COM). One model for all modes:
  V(+) − V(COM) = E + R·i — V: 1 GΩ input, A: 1 mΩ shunt, Ω: 1 V test source behind 1 kΩ (reading = V / current).
  Near-ideal defaults; *Input resistance* and *Shunt resistance* are properties (to show loading).
- **COM is a reference** (`ComponentDefinition.referencePin`): a part of the circuit with no ground but with a meter is
  tied to 0 V at the meter's COM — one tie, so no current and every difference exact. "A resistor and a meter on Ω"
  needs no ground symbol. Circuits without a meter still need a ground.
- **Wrong use** (new issue code `meter-misuse`, warning): A across a voltage (> 10 A fuse) and Ω in a circuit with a
  source. A meter with both probes on one wire is not a "shorted part".
- Display: 4 significant digits, autorange (lowest ranges mV, µA, Ω), "OL" above 1000 V / 10 A / 100 MΩ; the meter
  always shows its reading (also with View → Show DC results off).
- **Upright symbol marks** (`SymbolDefinition.upright`): the meter letter (V / A / Ω) stays readable when the meter is
  turned or mirrored (found in testing: a turned meter showed "<" instead of "V").
- **Current-flow dots** (Steps 5–6): every result carries `pinCurrents` (current into each pin); `wireGraph` builds the
  net's wire graph once per edit (ADR 009 rules: wire ends, T-junctions, labels, ground) and `currentsOn` spreads
  the pin currents over a spanning tree in one typed-array pass (< 5 ms for 3 000 wire pieces). Dots move along
  conventional current, speed 60 mil/s at 1 nA + 50 per decade (max 600); one rAF loop sets dash offsets (no React
  render per frame); frozen while paused; off with View → Show current flow, Low-end mode or reduced motion.
- Owner test found: an upright meter's LCD covered its COM wire → the panel now sits beside an upright meter.
- **Security (2026-12-02):** new critical advisory GHSA-ghv9-86vm-4v8m in `cross-spawn` 7.0.x (via ESLint) made CI's
  `pnpm audit` fail. Fixed with a pnpm override to **7.1.0** (the first patched version older than our 3-day
  `minimumReleaseAge`; 7.1.1/7.1.2 were too new). Move to ^7.1.2 (or drop the override when ESLint ships it) after
  2026-12-03.
- Known (Day 20): `controls.spec` (the `/ui-kit` number field) failed locally, also without the Day 20 UI
  changes — the dev server compiles `/ui-kit` slowly; it passed in CI on Day 19. Watch it in CI.
- Known: the `/ui-kit` toolbar-focus e2e test failed locally twice under load (also without the Day 19 changes);
  the dev server serves `/ui-kit` in 1.2–4.9 s under load (`/studio` ~0.3 s), so its checks time out. Watch it in CI.

## Day 18 steps (complete)
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 014 — transient analysis (companion models, adaptive step, start at t = 0) | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Capacitor and inductor parts (initial conditions, ratings, series resistance) | ✅ done |
| 3/8 | Transient engine: Newton per time point, BE then trapezoidal, LTE-controlled adaptive step | ✅ done |
| 4/8 | RC / RL / RLC / LC against analytic curves; random-circuit test in time | ✅ done |
| 5/8 | Studio: Run drives the transient (worker), live values / glow at time t, Stop → DC | ✅ done |
| 6/8 | Studio polish: circuit time + scale in the status bar, Step tooltip, no empty readout box | ✅ done |
| 7/8 | e2e + User Manual, screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge | ✅ done (owner approved; merged) |

## Decisions (Day 18)
- **ADR 014** (`docs/adr/014-transient-analysis.md`, Accepted 2026-11-30): start from initial conditions at t = 0
  (capacitors at Initial voltage, inductors at Initial current — "switched on at t = 0"); trapezoidal integration with
  backward Euler on the first step; adaptive step from a Milne local-truncation-error estimate (predictor through the
  last points), tolerance 1e-5 relative + 1 µV / 1 nA, step ×¼…×2, Newton failure → ⅛; minimum step 1e-15 s, then
  "The simulation could not continue at t = …". The live DC results remain the settled state (t → ∞).
- Step 2 — `capacitor` (C, 1 µF default, Initial voltage, Voltage rating 50 V → new `maxVoltage` rating check) and
  `inductor` (L, 1 mH, Series resistance 0.1 Ω so DC is a resistor — an inductor across a supply is a short-circuit
  warning, not an unsolvable loop — Initial current, Max current 1 A). Device interface: `initialState`, `accept(…,
  dt, method)`, `report(solution, state?)` (capacitor current from its state).
- Step 3 — `circuit/transient.ts` (`createTransient` / `createCircuitTransient` → `advanceTo`, `sample`, `stats`);
  `placeDevices` / `readResults` shared with the DC solver; Newton gets a starting guess and a cache so the ordering is
  computed once per run. t = 0 is a backward-Euler solve with a vanishing step (consistent node voltages).
- First tolerance 1e-4 gave a 1.2 mV global error on the RC curve (73 steps); 1e-5 gives 0.28 mV for about twice the
  steps — test limits set to ~2× the measured error so any loss of accuracy fails.
- Step 4 — `transient.test.ts` (15): RC charge (0.6 mV of 5 V, 63.2 % at τ), current = C·dv/dt, discharge from the
  initial voltage, RL build-up and decay, RLC under-damped (overshoot, ωd) and critically damped (no overshoot), LC tank
  keeps its energy for 20 periods (trapezoidal), settles to the DC operating point, LED fading in, efficiency
  (5 τ < 400 steps), plain errors; plus 500 random circuits in time (never NaN). Search test: "dc current" now also
  finds the capacitor and inductor by description, after the current source.
- The DC view of a resistor in series with a capacitor showed "5 pV, 0.005 pA" (the node shunt of ADR 013 leaking).
  Fixed at the source: the shunt is now applied only when a matrix is singular (retry), so ordinary circuits get
  exact zeros; new test. The dense-LU speed test got a 3 s budget (it shares the CPU with the random-circuit tests).
  869 unit, 116 e2e.
- Owner tested the first half (2026-11-30): all 5 sections passed; one unit timing check failed on the owner's machine
  (2 000 parts: 1.25 s of 1 s) while the random-circuit tests shared the CPU. Fixed for good: Vitest `projects` run
  `*.fuzz.test.ts` as a second group after the others; all nine speed checks use `speedBudget()` (2× headroom).
- Step 5 — `settlingSpan` (look-ahead: earliest decade from which every value stays within 0.1 % of the end) and
  `timeScaleFor` (span over ~5 s, ≤ real time); sim host `loadCircuit` (circuit model, snapshot with nets / parts /
  circuit time / scale / failure); studio: Run loads the drawing (`getCircuitDrawing`, compared by content so moving
  parts does not restart), `useLiveResults` (time t while playing, else DC) for canvas and Inspector, edits restart from
  t = 0, project switch stops, failures to the Console. Checked in the real app: RC values equal 5·(1 − e^(−t/RC)) at
  every sample (a first probe that read time and value 100 ms apart looked like a 220 µs offset — not a bug).
- Step 6 — status bar "t 1.982 ms (2 ms/s)", Step tooltip in circuit time, the demo's readout box hidden when empty.
- Step 7 — e2e `transient.spec.ts` (3: RC curve vs formula, restart on edit, refusal with reason); User Manual 8.11
  (Run, time scale, controls, RC example, capacitor / inductor) and 7.6; screenshot `transient-rc`; all 36 screenshots
  re-captured, PDF rebuilt.
- Full-suite e2e found three of my own regressions, fixed before the owner saw them: (1) the circuit model solved once
  per 1 kHz tick (2 µs each) — under load it ran at ~10 % speed; now each tick only sets the target time and the
  circuit catches up in its own steps when a snapshot is taken (~30/s); (2) `useLiveResults` made the whole canvas
  re-render on every simulation update (demo frame rate 122 → 57); now it reads only the circuit being played
  (`useSimSelect`), null for the demo; (3) a speed chosen before Run was lost (nothing loaded yet); the studio now keeps
  the chosen speed and applies it after every load. Host unit tests for the circuit model (2). 875 unit, 123 e2e.
- The look-ahead sampled whole decades only, so doubling R1 made Run play 10× faster (2 → 20 ms/s); it now samples the
  1-2-5 series (1, 2, 5, 10 µs … 100 s), so the scale follows the circuit (τ ×2 → 4 ms/s); new test.
- Owner final test (2026-12-01): all sections passed (RC on the formula at every reading, 2 → 4 ms/s on R ×2, RL
  10 ms/s to 22.72 mA, refusal without ground). The empty readout box seen earlier came from a tab with old page code
  (gone after Ctrl+Shift+R). The screenshot showed "PART: ⌄1": the left column at 240 px had exactly 180 px for tabs
  of 101 + 79 px, so Parts slipped into Dockview's overflow menu. Fixed: side panels get a minimum width (264 px,
  `setConstraints`), also for saved layouts, re-opened and moved panels; e2e drags the divider and reloads.

## Day 17 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 013 — non-linear DC solve and junction models | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Newton–Raphson on the sparse solver; convergence; Gmin / source stepping; "did not settle" message | ✅ done |
| 3/8 | Diodes 1N4148 / 1N4007 (series resistance, breakdown); tests vs an independent reference | ✅ done |
| 4/8 | Zener diode and LED (6 colours, brightness, max current → burn-out warning); tests | ✅ done |
| 5/8 | Studio: LED glow from current, burn-out look; colour names | ✅ done |
| 6/8 | Example circuits (LED + resistor, Zener regulator, rectifier) as automated tests | ✅ done |
| 7/8 | e2e + User Manual, screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge | ✅ done (owner approved; merged) |

## Decisions (Day 17)
- **ADR 013** (`docs/adr/013-nonlinear-dc-and-junctions.md`, Accepted 2026-11-29): Newton–Raphson with SPICE's
  fallbacks (Gmin stepping, source stepping), convergence 1e-6 relative + 1e-9 absolute, ≤ 100 iterations per attempt
  and 3 000 in all; junctions in exact closed form with series resistance (Lambert W: never overflows, slope ≤ 1/Rs,
  which is the step limit); GMIN 1e-12 S across junctions; a relative node shunt (1e-12 × the node's largest
  conductance). Parts: 1N4148, 1N4007, Zener (5.1 V at 5 mA, 7 Ω, 500 mW), LED (red … white, 2.0–3.2 V at 20 mA, n 2,
  Rs 10 Ω, brightness = I / 20 mA, max current 30 mA).
- Step 2 — `circuit/newton.ts` (`solveNewton`); `solveDc` runs every circuit through it (linear circuits: one solve).
  "The circuit with X1 did not settle on an answer." names the non-linear parts; a singular matrix is reported only if
  met at the very first step (a wild guess can also make one).
- A global 2 V-per-iteration step limit was tried and removed: the random-circuit test showed a −14 kV supply needing
  thousands of iterations (88 of 3 000 circuits did not settle). Without it all 3 000 settle, ≤ 7 ms each.
- The random-circuit test also found that a node joined by 1 mΩ but grounded only through a junction's 1 pS (ratio
  1e15) was lost to rounding ("cannot be worked out"); fixed by the relative node shunt.
- Steps 3–4 — `circuit/junction.ts` (Lambert W in log form, forward and breakdown branches, `createJunctionDevice`),
  parts `diode.1n4148`, `diode.1n4007`, `diode.zener`, `led` with IEC / ANSI symbols (`diodeBody` in `draw.ts`);
  `maxCurrent` ratings checked like `powerRating`. 16 circuit tests against an independent bisection reference (LED
  220 Ω on 5 V: 13.99 mA, 1.921 V, 69.97 %; bridge rectifier; Zener regulator; LED without resistor ~0.3 A, finite).
  843 unit; parts e2e updated (10 parts).
- Owner tested the first half (2026-11-30): all 6 sections passed.
- Step 5 — LED glow (`ledGlows`, `LedLight` in `dc-overlay.tsx`): a radial gradient in the LED's light colour
  (`LED_LIGHT`) behind the symbol, opacity √(I / 20 mA), slightly larger when brighter, a white-hot core above 20 mA;
  hidden with View → Show DC results. Choice options shown by name (`optionLabels`, checked by `checkDefinition`):
  Red … White.
- Step 6 — physical examples as tests: R = (Vs − Vf) / 20 mA gives exactly 20 mA for every colour on 3.3 / 5 / 9 / 12 V;
  an LED is dark below turn-on and brighter with the supply; reverse-polarity protection; Zener load regulation and
  drop-out. (The example gallery itself is Day 30.)
- Step 7 — e2e `led.spec.ts` (3 tests); User Manual 8.10 "Diodes, Zener diodes and LEDs" + parts table; screenshots
  `led-glow`, `led-burnout`; all 35 screenshots re-captured, PDF rebuilt. 847 unit.
- Owner final test (2026-11-30): all sections passed, but the studio showed a bigger, different font. Cause: the dev
  server could not reach Google Fonts, so `next/font/google` fell back to a system font. Fixed: IBM Plex stored in
  the repo (`apps/web/src/app/fonts`, OFL, `next/font/local`; ADR 002 amendment) + `e2e/fonts.spec.ts`; all 35
  screenshots re-captured with the real fonts. Also: a deleted supply showed "-1.78e-18 pV" tags (rounding noise);
  `formatSI` now shows values under 0.001 pico as 0.

## Day 16 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 012 — sparse solver + beginner diagnostics | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | Sparse MNA + sparse LU (minimum degree, Gilbert–Peierls, threshold pivoting); tests vs dense | ✅ done |
| 3/8 | `solveDc` on the sparse solver; limit 50 000 unknowns; residual check + refinement | ✅ done |
| 4/8 | Diagnostics: floating parts left out (warning), unwired part, shorted part, short circuit, singular wording | ✅ done |
| 5/8 | Studio: highlight the parts / pins an issue names | ✅ done |
| 6/8 | "Never NaN" fuzz test (thousands of random broken circuits) | ✅ done (3 000 per run) |
| 7/8 | e2e + User Manual, screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge | ✅ done (owner approved; merged) |

## Decisions (Day 16)
- **ADR 012** (`docs/adr/012-sparse-solver-and-diagnostics.md`, Accepted 2026-11-26): KLU-style sparse LU, floating
  parts left out with a warning (a 1 S tie keeps the matrix regular, no values shown for them), new warnings
  `shorted-part`, `short-circuit` (> 10 A), `low-accuracy`; singular-matrix names the voltage or current that
  cannot be worked out.
- Step 2 — `circuit/sparse.ts`: `createSparseMna` (same `MnaContext`; stamping now shared with the dense MNA via
  `createStampContext`), CSC matrices, `analyzeSparse` (exact minimum degree on A + Aᵀ) reused across re-solves,
  `factorSparse` (left-looking Gilbert–Peierls, scaled threshold pivoting 0.1, singular → original unknown).
  Matches the dense LU on random circuit matrices; 20 000-unknown ladder ~0.1 s with linear fill.
- Step 3 — `solveDc` uses the sparse solver; `MAX_UNKNOWNS` 50 000 (a drawing is still ≤ 2 000 parts, ADR 007);
  `solveChecked`: residual check, one refinement step, else a `low-accuracy` warning.
- Step 4 — `floating-node` is now a warning ("R3 and R4 are not connected to ground, so they are left out of the
  results."), the rest solves; such parts have `floating: true` and no readouts, their nets are not listed;
  Inspector shows "Not grounded". A part with no wire: one warning "R3 is not connected to anything yet.".
  Shorted parts ("R2 is short-circuited: a wire joins its two pins…"; rheostat wiring is not flagged). Short
  circuits after the solve ("V1 is short-circuited through SW1: 5 kA would flow."). Singular: "The voltage where
  R2 and X1 meet cannot be worked out." / "The current through X1 cannot be worked out.", with the check warnings.
  809 unit; e2e `dc.spec.ts` updated (+1 test).
- Owner tested the first half (2026-11-26): all 6 sections passed. The open switch shows 5 nA: correct (1 GΩ
  leakage model), explained.
- Step 5 — studio: amber halos for every warning about a part (short circuit, shorted part, not grounded, over
  rating; loose pins only show their open end), rings on the pins an issue names, pointing at (or focusing) a problem
  in the DC list highlights its parts and pins (`ProblemFocus`). e2e extended.
- Step 6 — `dc.fuzz.test.ts`: 3 000 seeded random circuits (every part, extreme / invalid values, shorts, loose pins,
  no ground): never a throw, NaN, simulator fault or bad message; asserts both outcomes and every beginner code
  occur. Plus every part at its min / max values.
- Step 7 — User Manual 8.9: new warnings, "Not grounded", rings and highlights, new wording table; screenshots
  `dc-short-circuit`, `dc-left-out`; all 33 screenshots re-captured, PDF rebuilt. 811 unit.
- Owner final test (2026-11-29): an unwired **closed** switch gave the error "The voltage at SW1 cannot be worked
  out." The 1e-12 S floating tie was too weak beside the switch's 1 kS for the scaled pivot check. Fixed: the tie is
  `FLOATING_TIE` = 1 S (values of floating nets are never shown). The fuzz test now fails on any singular matrix
  from real parts (it caught this on the old code at seed 4); 2 regression tests. 813 unit.

## Day 15 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 011 — DC solver (LU, operating point, analysis worker) | ✅ done (Accepted; owner delegated the choice) |
| 2/8 | LU solver with scaled partial pivoting + singular check; unit tests | ✅ done |
| 3/8 | DC operating point: netlist → checks → stamps → solve → V / I / P per part | ✅ done |
| 4/8 | 20 textbook DC circuits as tests (hand results, < 0.1 %) | ✅ done (22) |
| 5/8 | Analysis Web Worker: validated messages, latest result wins, timeout | ✅ done |
| 6/8 | Studio: net voltages on the schematic, V / I / P in the Inspector, problems in the Console | ✅ done |
| 7/8 | e2e + unit; User Manual (DC results), screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge; instructions for the next session (Days 16–20) | ✅ done (owner approved; merged) |

## Decisions (Day 15)
- **ADR 011** (`docs/adr/011-dc-solver.md`, **Accepted 2026-11-26**, owner delegated the choice): dense LU with scaled partial pivoting (no library; Day 16 adds
  the sparse solver behind the same factor / solve interface); `solveDc` = `checkCircuit` first (no solve on
  errors), then devices from the registry, stamp, factor, solve; singular → `singular-matrix` issue naming parts;
  results by net name, all finite. A separate analysis worker (Comlink, Zod-validated input, sequence numbers so the
  latest edit wins, 2 s timeout → restart). Live DC results, **View → Show DC results** (default on).
- Step 2 — `circuit/lu.ts`: `factorLu(matrix, size)` copies and factors once (P·A = L·U in one array), `solve(b)`
  for any number of right-hand sides; pivot = largest entry relative to its row's largest (1 mΩ next to 1 GΩ stays
  exact); pivot < 1e-13 × row scale or a zero row → `SingularMatrixError` with the undetermined unknown; rejects
  non-finite input, never returns NaN. Tests: exact small systems, voltage-source zero diagonal, 1 mΩ / 1 GΩ via
  real MNA stamps, many right-hand sides, singular and nearly singular, random systems (‖Ax − b‖ < 1e-9), 500
  unknowns fast. 746 unit.
- Owner (2026-11-26): "you choose the best option … don't keep any issues". ADR 011 accepted with live DC results
  shown by default (as interactive teaching simulators do), with a View switch to hide them.
- Step 3 — `circuit/dc.ts`: `solveDc(netlist, lookup)` and `solveCircuitDc(input, lookup)` (from the drawing;
  netlist errors become issues). `checkCircuit` first — errors return issues without solving; devices from the
  registry (branches / state in netlist order); > 1 024 unknowns → new issue `too-large` ("too big to solve yet");
  singular matrix → "The circuit around X1 … cannot be solved as drawn." naming the parts on the undetermined node
  or branch; results are plain data (nets with name, voltage, pins; parts with V / I / P readouts), −0 → 0, all
  finite. Ratings: a part above its `powerRating` gets the over-limit warning ("R1 is beyond its rating: 810 mW
  of 250 mW.").
- Step 4 — `circuit/dc.test.ts`: 22 textbook circuits within 0.1 % of hand results (Ohm, divider, series,
  parallel, series–parallel, balanced and unbalanced Wheatstone, current source, current divider, superposition,
  nodal two-source, Thévenin, Norton, ladder, two-source mesh with a charging source, resistor power + rating
  warning, SPICE source sign, switch closed / open, potentiometer unloaded / loaded, negative supply, 1 MΩ / 1 Ω),
  plus no ground, source loop, stranded current source, invalid value, broken drawing, empty circuit, a forced
  singular matrix (plain message, never NaN) and 300 resistors in < 1 s. The test solver of Day 14 stays for
  device tests. 776 unit.
- Step 5 — analysis worker (`apps/web/src/sim/analysis-worker.ts`, Comlink, same origin): `solveDc(seq, input)`
  → `solveCircuitDc` (input re-validated by the circuit schema inside `buildNetlist`). Client
  (`analysis-client.ts`): sequence numbers, only the newest answer is delivered; > 2 s → worker terminated, new
  issue `timeout` ("took longer than 2 s and was stopped"), next request starts a fresh worker; a crash becomes a
  `model-error` issue; dispose drops answers on the way (4 unit tests with a fake worker). `DcAnalysis` (mounted
  with the active project) solves 60 ms after parts / wires / labels change (renames do not re-solve) and keeps the
  answer in a small store (`useDcResults`).
- Step 6 — results in the studio (`dc-overlay.tsx`): a voltage tag per net (new `--schematic-voltage` blue, on the
  net's longest wire segment, else beside a pin; ground skipped; hidden while dragging and when too small to read);
  parts named by an error get a red dashed halo, over-rating parts an amber one; DC chip bottom-left ("DC · solved"
  / "DC · 2 warnings" / "DC · cannot solve") opens the problem list with hints, a click selects the parts.
  Inspector: the part's Voltage / Current / Power live (4 digits), a wire's net voltage, "Not solved: see the
  problems" when it cannot be solved. Problems go to the Console once the drawing has been still for 1.5 s, each
  only once. **View → Show DC results** (+ command palette), remembered. 780 unit, 114 e2e (new `dc.spec.ts`:
  divider solved live and follows edits, no ground → reason + undo, overload → amber halos, View switch).
- Step 7 — User Manual 8.9 "Live DC results" (tags, Inspector rows, DC chip, SPICE signs, warnings and problems with
  what to do, switch / potentiometer notes, View switch) with 3 new screenshots; all 31 screenshots re-captured, PDF
  rebuilt; every picture ≤ 120 mm. Every quoted message checked against the code. Owner rule (2026-11-26): from
  Day 16 each prompt does half a Day (Steps 1–4, then 5–8) with a detailed, verified manual test (CLAUDE.md updated).
- Step 8 — DEVLOG entry; 780 unit, 114 e2e, `pnpm audit` clean; merge after the owner’s final test.
- Owner final test, section 2 (screenshots): values correct. Fixed two things it showed: (1) a source showed
  "Voltage" twice (setting and result) → live results now sit under their own heading "DC operating point · live"
  at the end of the part section; (2) an old warning stayed in the status bar after the circuit was fixed → the
  Console now says "Circuit solved: all problems fixed.", and problems are written least important first so the
  status bar shows the most important one (caught by e2e). Manual 8.9 and screenshots updated.
- Owner final test, sections 3–7 passed. Two polish fixes: the Console now logs problems as ERROR and warnings
  as WARN (it used WARN / INFO, unlike the DC chip), and the Inspector's "Not solved" text is short enough to
  fit. Sections 8–9 passed; fixed what they showed: (1) when an error was fixed but an already-reported warning
  stayed, the status bar kept the old error → now writes "Circuit solved with 1 warning: …" (new e2e, fails on the
  old code); (2) "Wiper voltage (to pin 2)" and "Not solved (see…)" were cut off → "Wiper (to 2)", "Not solved".
  780 unit, 115 e2e. Sections 10–14 still to test.


## Day 14 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 010 — part registry (one file per part) | ✅ done (Accepted by owner) |
| 2/8 | Registry in core; resistor, DC V, DC I, ground as one file each; "1 file is enough" tests | ✅ done |
| 3/8 | New parts as proof: SPST switch, potentiometer | ✅ done |
| 4/8 | Parts drawer: searchable panel, categories, symbol previews, keyboard | ✅ done |
| 5/8 | Place from the drawer (click, drag and drop), recently used; palette keeps Select / Wire / Label | ✅ done |
| 6/8 | Property inspector from the part's properties (numbers, choices, switches; multi-edit) | ✅ done |
| 7/8 | e2e + unit; User Manual (parts library, inspector), screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge into `develop` | ✅ done (owner approved; PR #18) |

## Decisions (Day 14)
- **ADR 010** (`docs/adr/010-part-registry.md`, **Accepted by the owner 2026-11-26**): one TypeScript file per part in
  `packages/core/src/parts/library/`, `definePart({ type, name, description, category, keywords,
  designatorPrefix, symbol, model | role })`; `checkPart` (ADR 007 checks + symbol pins = model pins, 100-mil grid,
  bounds, value label, prefix, keywords); index generated by `pnpm parts` (Node script, Prettier-formatted), a test
  fails when a file is missing from it; registry `PARTS`, `COMPONENTS`, `partFor`, `componentFor`, `symbolFor`,
  `designatorPrefix`, `requirePart`.
- Step 2 — resistor, DC voltage source, DC current source and ground moved unchanged (same types, pins, properties,
  artwork), so saved projects open as before; `circuit/reference-parts.ts`, the symbol constants and the designator
  table are gone; connectivity, placement, symbols and tests read the registry. Every library part is walked
  symbol → placement (designator, defaults) → netlist → ERC → device → MNA stamp by one parameterised test.
  716 unit, 100 e2e.
- Step 3 — two new parts, one file each (proof of ADR 010): **SPST switch** (`switch.spst`, SW, boolean
  `closed`, default open; 1 mΩ closed / 1 GΩ open, SPICE-style so the matrix stays solvable; IEC lever, ANSI
  contacts with circles) and **potentiometer** (`resistor.potentiometer`, RV, pins 1 / 2 / wiper `w`, total
  resistance 10 kΩ, wiper position 0–100 %, 1 mΩ minimum per half; wiper arrow on top, labels stacked below).
  Solver tests: switch closed → 9 mA, open → ~0; wiper at 0 / 25 / 50 / 100 % → 10 / 7.5 / 5 / 0 V. The small test
  solver moved to `circuit/testing.ts` (test-only, not exported).
- Step 4 — `parts/catalog.ts`: categories in drawer order, `groupParts`, `searchParts` (every word must match;
  ranked name > prefix > word > keyword > designator > type > category > description; ties: fewer pins first).
  Typing a value ("10k", "4k7", "9v", "2mA") matches parts that can take it and gives it as the starting value
  (case kept for prefixes: m ≠ M; "9v" read as 9 V; bare numbers with a prefix mean ohms). Studio: new **Parts**
  panel (tab beside Explorer, Alt+5, View menu; added once to saved layouts): search box (combobox + listbox,
  ↑ / ↓ / Home / End / Enter / Esc), category headings, symbol previews in the chosen IEC / ANSI style, one-line
  description, designator prefix, value chip; click or Enter starts the canvas place tool (with the value) through
  `part-placement.ts`; refuses politely when the Canvas is closed. Inspector and canvas read part names from the
  registry. A reopened Explorer joins the Parts column. 732 unit, 104 e2e.
- Step 5 — drag a part from the drawer onto the canvas: live ghost while dragging (the drawer tells the canvas what
  is dragged, since browsers hide drag data until the drop), drop places it on the grid, selects it, returns to the
  select tool. Drop data is untrusted (any page can drag): size-limited JSON, type must be in the library, only
  known properties with valid values kept (`decodePartDrag`, unit-tested). "Recently used" group (5 newest, this
  browser, checked on load). Palette: Select, Wire, Label and **Add part (A)** — A or the button jumps to the
  parts search; while placing, the button shows that part's symbol. The four temporary part buttons and
  `PLACEABLE_PARTS` are gone; e2e and manual tests place parts through the drawer (`e2e/part-helpers.ts`).
  Default left column 280 px (tab titles and search hint were cut off at 240 px, owner screenshot). Search ignores
  brackets around words ("Switch (SPST)").
- Step 6 — Inspector rows generated from the part file: numbers (typed with units, allowed range as tooltip, plain
  message when refused), choices (select), on / off (switch, Yes / No). Several parts of one type: section
  "Selection · 2 × Resistor", the same rows, "Mixed" where values differ, one undo step (`setPartsProp`, "Set
  resistance of 2 parts"). Symbols can change with a property (`states`, `bodyFor`): the switch is drawn closed when
  Closed is on; `checkPart` checks states. 736 unit, 110 e2e.
- Step 7 — tests: parts drawer (6), inspector (4), drag data (unit), catalogue, registry, models; all e2e and
  manual screenshots now place parts through the drawer. User Manual: 8.2 rewritten (Parts panel, search, search by
  value, three ways to place, Add part, recently used, table of the six parts), 8.4 rewritten (every property, range
  hints, on / off, several parts at once), tool palette, window parts and shortcuts (Alt + 5, A); 5 new screenshots,
  all 28 re-captured, PDF rebuilt. The UI-kit symbol gallery now names and values parts from the registry (was "X1"
  for new parts), and the manual screenshot hides the sticky section menu that covered it. 736 unit, 110 e2e.
  Owner review: the "several parts" picture showed only black in the PDF (a tall, narrow Inspector column stretched
  to full page width overflowed the page). Fixed: tall pictures are cropped to their content (Parts panel to its
  last part; Inspector shown with the canvas, down to the Selection section) and the PDF no longer stretches
  narrow pictures (max 120 mm tall, natural shape). Search hint shortened so it fits the panel.
- Step 8 — CodeQL flagged `/ohm|r$/` in the value search (anchor only on the `r` alternative); replaced by explicit
  checks (word "ohm", RKM codes 220R / 4R7) with tests; 0 open alerts before the merge. 737 unit, 110 e2e.

## Day 13 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; ADR 009 — wires and connectivity | ✅ done (Accepted by owner) |
| 2/8 | Project format v3 (wires, net labels) + migration; wire / label / group edits + tests | ✅ done |
| 3/8 | Connectivity in core: drawing → `CircuitInput` → netlist; junction dots; "nets computed correctly" tests | ✅ done |
| 4/8 | Wire tool (W): L-preview, corners, auto-finish on pins / wires, Backspace, Esc; connected pins lose their circle | ✅ done |
| 5/8 | Rubber-band wires when parts move; select / move / delete wires; Inspector shows the net | ✅ done |
| 6/8 | Net labels (L) and copy / cut / paste / duplicate (validated clipboard JSON) | ✅ done |
| 7/8 | e2e + 50 parts with wires performance test; User Manual 8.6–8.8, screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge into `develop` | ✅ done (owner approved; PR #17) |

## Decisions (Day 13)
- **ADR 009** (`docs/adr/009-wires-and-connectivity.md`, **Accepted by the owner 2026-11-25**): geometric connectivity like KiCad / Altium /
  LTspice — a wire end connects to a pin end, a wire end or the inside of another wire (T-junction, dot); two pins at
  one point connect; crossing wires do not; labels with the same name join; `GND` / `0` = ground. Wire tool W
  (L-preview, `/` switches posture), labels L, rubber-banding, copy/paste through a validated `robosim-clipboard` JSON.
- **Project format v3:** `wires: [{ id, points }]` (2–64 points, orthogonal, 50-mil grid, no repeats) and
  `labels: [{ id, x, y, name, rotation }]`; ids unique across parts, wires and labels; migration v2 → v3 adds empty
  lists. Limits 4 000 wires, 2 000 labels. `core/schematic/wires.ts`: `simplifyWire` (repeats, straight runs,
  back-tracking), `routeL`, `isOrthogonal`, `onSegment`, `segmentAt`. Edits: `addWire` (cleaned + validated),
  `setWirePoints`, `addLabel`, `renameLabel`, `removeItems` / `moveItems` (parts + wires + labels, one undo step,
  moves in whole 50-mil steps); `addPart` now checks ids across all three. 667 unit, 85 e2e.
- Step 3 — `core/schematic/connectivity.ts`: `connectivityOf(project)` → `CircuitInput` for `buildNetlist` + junction
  dots + connected pins + wire/label groups (`groupOf`, `groupPin` for naming a wire's net). Union-find over pins,
  wires and labels; pins by point (hash map); segments indexed by row / column, so lookups are fast (500 parts +
  1 000 wires well under 1 s). Rules exactly as ADR 009: wire ends connect to pins, wire ends and segment insides;
  pin-on-pin; crossings and a wire merely passing over a pin do not; labels on pins / wire ends / segments; same name
  joins; GND label grounds. Dots where ≥ 3 arms meet (wire end 1, wire through / corner 2, pin 1). Parts without a
  symbol are left out; unusable names become X1… for the netlist. 15 "nets computed correctly" tests.
- Step 4 — wire tool (W, palette button with our own icon): click to start, dashed L-preview to the pointer
  (horizontal first, `/` switches), click fixes a corner, reaching a pin or a wire ends the wire by itself, double-click
  or Enter ends it, Backspace undoes exactly the last click (the tool keeps its own click history — first version
  dropped merged corners, caught by e2e), Esc cancels / a second Esc leaves the tool, right-click cancels. Wires in a
  new `--schematic-wire` green, junction dots 40 mil, open pin circles hidden once connected. 682 unit, 95 e2e.
- Step 5 — rubber-banding (`core/schematic/rubber-band.ts`, inside the move / rotate / mirror edits, one undo step):
  a wire END on a moved pin, or on a wire that moves with the selection, follows it; one corner is added next to the
  moved end so the neighbouring segment keeps its direction; a wire whose two ends move alike is translated; a wire
  that shrinks to a point is removed; a point that is also an unmoved part's pin stays. Free labels on such points
  follow. Live preview while dragging (recomputed per grid step only; parts still move by transform). Wires are
  selectable (click, Shift/Ctrl, box, Ctrl+A), highlighted, move with arrows / drag, Delete; undo labels say
  "Move 2 parts" / "Delete 1 wire" / "… items". Inspector: Wire → net name, pins on the net (R1.2, V1.+), length,
  corners; mixed selection → counts. `hitTestWire`, `wiresInRect`, `netNameOf`.
- Step 6 — net labels: tool L (palette button, own icon) asks for the name in an inline box (Enter, Esc; checked like
  the file format), then each click places a label; names ending in a number count up (D0 → D1); R turns the next
  label, N / Enter asks for a new name. KiCad-style local label: name along the wire, small square at its point, own
  `--schematic-label` violet in both themes; selectable / movable / rotatable (R); the Inspector renames it and shows
  how many labels share the name. Copy / cut / paste use the browser's copy / paste events (no clipboard permission
  needed): plain-text `robosim-clipboard` JSON, read back size-limited (2 MB) and strictly validated with the
  project schemas (`core/schematic/clipboard.ts`); pasted items get new ids and free designators (R1 → R3), land
  centred on the pointer (else +200 mil) and are selected; Ctrl+D duplicates. Edits `addItems`, `rotateLabels`.
  706 unit, 99 e2e.
- Step 7 — performance: 50 parts + 45 wires opened from a share link, half box-selected and dragged for 2 s while
  5 wires stretch live: frame rate kept, no long tasks, all pins still connected afterwards (isolated e2e). Manual
  8.6 wires, 8.7 moving / editing wires (Inspector net), 8.8 net labels and copy / paste, 4 new screenshots, PDF
  rebuilt. The label name box sits at the bottom centre of the canvas so it never hides the drawing's top.
  706 unit, 100 e2e.

## Day 12 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; evaluate React Flow vs own SVG canvas → ADR 008 | ✅ done (Accepted by owner) |
| 2/8 | Project format v2 (`flip`) + migration; group move / rotate / flip / delete edits + tests | ✅ done |
| 3/8 | Canvas panel: grid, pan/zoom (wheel, middle/Space drag, F fit, zoom %), cursor position, Low-end | ✅ done |
| 4/8 | Own part symbols R / V / I / ground (IEC + ANSI), pins, designator + value labels, auto designators | ✅ done |
| 5/8 | Place parts from a temporary list: ghost preview, grid snap, Esc cancels | ✅ done |
| 6/8 | Selection (click, Shift/Ctrl, box) and editing (drag, arrows, R, X/Y, Delete), undoable; Inspector | ✅ done |
| 7/8 | 50-part performance test, e2e tests, User Manual section + screenshots, `pnpm manual` | ✅ done |
| 8/8 | Owner review → DEVLOG, squash-merge into `develop` | ✅ done (owner approved; PR #16) |

## Decisions (Day 12)
- **ADR 008** (`docs/adr/008-schematic-canvas.md`, **Accepted by the owner 2026-11-24**): our own SVG schematic engine instead of React Flow
  (PLAN names React Flow). React Flow 13.0.3 is MIT but a node graph (no wire-to-wire T-junctions, HTML nodes awkward to
  rotate/flip), pulls `d3-zoom/drag/selection/interpolate` (**ISC** — outside our MIT/Apache/BSD rule) and is a new major
  from 2026-11-16. Conventions: 1 unit = 1 mil, grid 100 mil (2.54 mm) / fine 50; y down; transform = rotate(cw 90° steps)
  ∘ mirror-X; group rotate/flip about the grid-snapped centre; wheel zoom about the cursor, middle / Space drag pan, F fit,
  box select (L→R inside, R→L touching), R, X/Y, Delete, arrows; one undo step per action.
- **Project format v2:** parts have `flip: boolean`; migration v1 → v2 adds `flip: false` (old files and saved
  projects open unchanged). Edits: `setPartFlip`, `moveParts`, `removeParts`, `rotateParts(ids, quarterTurns)`,
  `flipParts(ids, "x" | "y")` — one undo step each, labels "Rotate R1" / "Rotate 3 parts". Group centre is snapped to the
  grid with half-to-even rounding, so flipping twice is an exact undo; four rotations of an odd-sized group can end one
  grid step away (same as other EDA tools), always on the grid. 600 unit tests.
- Step 3 — `core/schematic/viewport.ts`: 1 mil units, 100 % = real size at 96 dpi, zoom 10–3 200 % about the cursor,
  wheel step limited per event, zoom steps, fit (max 400 %), grid level (×5/×2 when dots < 8 px; 16 px in Low-end),
  grid snap, mm/inch formatting. Web `schematic-canvas.tsx`: one `<svg>`, one viewport matrix, memoised parts layer,
  dot grid + major lines as screen-space patterns, origin cross, wheel zoom (Shift+wheel pans), middle / Space + drag
  pan, F / Home fit, + / − keys, floating zoom toolbar (−, %, 100 %, +, fit), header "SCHEMATIC · IEC · n parts".
  Status bar: grid-snapped cursor in mm or inch. Tokens `--schematic-*` in both themes.
- Step 4 — `core/schematic/symbols.ts`: our own artwork as primitives for resistor, DC V source, DC I source, ground in
  IEC 60617 and ANSI/IEEE 315; pins on the 100-mil grid; `placePoint` (mirror → rotate cw → move), SVG transform,
  placed pins / bounds; upright labels, stacked when on one side ("V1" over "9 V"); designator prefixes and lowest free
  number (R1, R2…). Lines have a real 6-mil width, ≥ 1.4 px when zoomed out; labels hidden when too small.
  View → Schematic: IEC / ANSI symbols, units mm / inch (remembered, `lib/schematic-prefs.ts`). Symbol gallery on
  `/ui-kit#schematic-symbols`. 632 unit, 83 e2e (new `schematic.spec.ts`: zoom, fit, pan, style, units).
- Step 5 — `core/schematic/selection.ts`: `PLACEABLE_PARTS` (resistor, DC V, DC I, ground — temporary until the Day 14
  library), `createPart` (lowest free designator, definition defaults stored explicitly), `partBounds`, `hitTest`
  (topmost part, tolerance), box select (`boxModeOf`: L→R inside, R→L touching; `partsInRect`). Canvas: vertical tool
  palette with our own symbol icons; place tool with ghost on the grid, R / Shift+R turns and X / Y mirrors the ghost,
  click places (stays in the tool, like EDA), Esc or right-click ends it. One undo step per part ("Add R2").
- Step 6 — select tool: click, Shift-click (add), Ctrl-click (toggle), click inside a group narrows to that part, box
  select (solid = inside, dashed = touching), drag by whole grid steps (one "Move" step), arrows nudge 100 mil (Shift ×10),
  R / Shift+R rotate, X / Y mirror, Delete, Ctrl+A, Esc; palette buttons Rotate / Mirror / Delete; hover highlight;
  selected parts in brand colour with a soft box. Selection = shared view state (`schematic-selection.ts`, never saved
  or undone). Inspector: Part section (name, type, value typed like "4k7" with plain-word range errors, position,
  orientation) or Selection (count, names). Fixed in the UI kit: toolbar toggle items inside tooltips now show their
  "on" state (`aria-checked`). 645 unit, 89 e2e.
- Step 7 — **50-part performance test** (`e2e/schematic.isolated.spec.ts`, runs alone): place 50 resistors with the
  tool, select all, drag 2 s, pan 2 s — normal and Low-end. First run found real jank (drag 68, pan 67 of 122 frames);
  fixed: (1) the selection is its own SVG layer whose `transform` is set directly during a drag (no React render; one
  `moveParts` edit on release, offset cleared in a layout effect so nothing jumps); (2) panning moves the already-drawn
  picture with a CSS transform (picture drawn with a half-screen margin, redrawn only when the margin runs out or on
  release); (3) the canvas uses a setter-only cursor context and reports the pointer only when its grid position
  changes (the full context re-rendered the canvas on every move). Now: drag 121 / 122, pan 121 / 122 frames, worst gap
  17–33 ms, no long tasks (also in Low-end). User Manual: new chapter 8 *Drawing a schematic* (8.1–8.5, 4 new
  screenshots), chapter 7 updated, *If something goes wrong* → chapter 9; PDF rebuilt. Manual screenshot of the UI-kit
  tooltip now retries the hover (was flaky). 645 unit, 91 e2e.

## Day 11 steps
| Step | Task | State |
|---|---|---|
| 1/7 | Day branch; study old RoboSim (read-only) and scope the model | ✅ done |
| 2/7 | Draft ADR 007 — Circuit model | ✅ done (Accepted by owner) |
| 3/7 | Netlist types + Zod schema in `packages/core/src/circuit/` + tests | ✅ done |
| 4/7 | Component interface (`MnaContext`, `stamp()`, state) + reference R/V/I stamps as fixtures | ✅ done |
| 5/7 | Units: RKM code ("4k7"), quantity-aware `parseQuantity` with range checks + tests | ✅ done |
| 6/7 | Beginner error model: issue codes, messages, netlist graph checks + tests | ✅ done |
| 7/7 | Lint/typecheck/tests; owner review → DEVLOG, squash-merge into `develop` | ✅ done (owner test 5 files / 119 tests; PR #15) |

## Decisions (Day 11)
- Old RoboSim has **no circuit simulator** (no MNA/netlist code) — nothing to port; new design.
- **ADR 007** (`docs/adr/007-circuit-model.md`): circuit document (saved: parts + wires/labels/ground;
  wires added Day 13 with a format bump) → derived **netlist** (`buildNetlist`, union-find, deterministic node
  numbering, ground = node 0); part = **definition** (pins, typed properties) + **device** (`branches`, `stateSize`,
  `stamp`, `stampNonlinear?`, `stampTransient?`, `accept?`, `report`) writing only via `MnaContext`; state in one
  `Float64Array`; SI numbers inside and in files, text only at input/display (RKM "4k7" added); `CircuitIssue`
  with 13 codes, graph checks before solving, results never NaN. PLAN's "ADR-002" name → 007 (002 was taken).
- Owner rule (2026-11-24): design everything to world-class industry standard. ADR 007 §5 adds: reference
  designators (R1, C1, U1…), stable net names, SPICE sign conventions + default tolerances (RELTOL/ABSTOL/VNTOL/GMIN,
  27 °C), gmin/source stepping, SPICE `.model` parameter names, ratings/tolerance/E-series, ERC pin types,
  IEC 60617 + ANSI symbol styles, ISO 80000 unit display. **Accepted by the owner 2026-11-24.**
- Step 3 — `packages/core/src/circuit/netlist.ts`: `buildNetlist(input)` (input = parts with pin ids in definition
  order + connections + labels; Zod-validated); union-find; ground symbols (`type: "ground"`) and labels `GND`/`0`
  → node 0; same label = same net; names = smallest label or `N_<designator>_<pin>` (never clashes with a label);
  numbering independent of drawing order; broken references throw `NetlistError` (document bug, not a learner
  mistake). `parseNetlist` validates netlists crossing a boundary. Limits: 2 000 parts, 256 pins/part, 8 000 nodes.
- Step 4 — `mna.ts`: `MnaContext` (`conductance`, `current`, `voltageSource`, `vccs`, `vcvs`, raw `matrix`/`rhs`;
  ground dropped; non-finite values or unknown nodes throw `MnaStampError`), dense implementation (≤ 1 024 unknowns,
  tests/small circuits), `createSolution`. `component.ts`: definition (pins with ERC types, typed number/choice/boolean
  properties, designator prefix, branches, stateSize) + device (`stamp`, optional non-linear/transient/accept hooks,
  `report` readouts); `resolveProps` (defaults, per-property problems), `createDevice`, `checkDefinition`.
  `reference-parts.ts`: resistor, DC voltage source, DC current source. End-to-end test: 9 V divider 1 k/2 k →
  6 V, 3 mA, battery −27 mW (SPICE sign). 500 unit tests.
- Step 5 — `units.ts`: `parseRKM` (IEC 60062: "4k7", "1M5", "4n7", "R47"; R only for Ω, F only for F) and `parseSI`
  falls back to it ("4k7" otherwise reads as 4 with unit "k7"). `circuit/quantities.ts`: unit spellings per quantity
  (Ω/Ω-sign/ohm/R, µ/u, Hz/hz, °C/C, %), `parseQuantity(text, quantity, range)` → value or plain-word message
  ("Resistance must be more than 0 Ω.", "\"abc\" is not a resistance. Try 4.7k, 4k7 or 220 Ω."), wrong units refused
  ("4.7 kF" for a resistor); `formatQuantity` (ISO 80000: "4.7 kΩ", "5 %", "27 °C"); round-trip tested.
- Step 6 — `circuit/issues.ts`: `checkCircuit(netlist, lookup)` → `CircuitIssue` (code, severity, message, hint, parts,
  pins, nets), errors first, deterministic, ≤ 100. Checks: empty circuit, no ground, open pin ("Pin 2 of R2 is not
  connected to anything." / "The Positive (+) pin of V1 …"), floating group (DC paths, incl. capacitor-only nodes),
  shorted / parallel / looped voltage sources, current source with nowhere to send its current, invalid values,
  duplicate designators, unknown part types. Messages for solver issues (singular, no convergence, over-limit,
  model error) ready. Definitions gained `dcPaths` / `voltagePairs` (noted in ADR 007 §4). 583 unit tests.

## Day 10 steps
| Step | Task | State |
|---|---|---|
| 1/8 | Day branch; capability detection in core (memory, cores, WebGL2, software graphics) + tests | ✅ done |
| 2/8 | Improved Low-end mode (performance profile, auto notice + reasons) + Help → System information | ✅ done |
| 3/8 | Global error boundary (studio + app), friendly error screen | ✅ done |
| 4/8 | Landing page v0 | ✅ done |
| 5/8 | Lighthouse check (≥ 90) and fixes | ✅ done (studio performance 85–88 accepted by owner) |
| 6/8 | e2e tests; User Manual; `pnpm manual` | ✅ done |
| 7/8 | Owner review → DEVLOG, merge into `develop` | ✅ done (PR #11) |
| 8/8 | Release v0.0.1 to `main` (owner's OK), Vercel check, phase review; next-session instructions | ✅ done |

## Decisions (Day 10)
- `packages/core/src/capabilities.ts`: `assessCapabilities(hints)` → memory, cores, WebGL2, renderer (≤ 200 chars),
  software graphics (SwiftShader / llvmpipe / softpipe / Microsoft Basic Render …), Low-end reasons (memory ≤ 4 GB,
  ≤ 2 cores, no WebGL2, software graphics); unknown hints never count as weak. `performanceProfile(lowEnd)`: animations,
  readout 100 / 250 ms, worker snapshots 33 / 66 ms, max pixel ratio 2 / 1, antialias, shadows — one switch for every
  heavy feature. `detectLowEnd` / `resolveLowEnd` in status.ts now use it. 30 tests.
- Web: `lib/device-capabilities.ts` probes once (WebGL2 context, renderer name, then `loseContext`); hints stay on the
  computer. Low-end auto-on posts once *why* ("graphics drawn without a graphics card") and shows "· auto" + reasons in
  the status-bar button; switching it is remembered as the user's choice. Simulation follows the profile (readout rate,
  new host `setSnapshotInterval` 16–1000 ms, tested). **Help → System information** window (memory, cores, WebGL2,
  graphics, drawn by GPU/CPU, recommendation, Low-end on/off + source, toggle). On the owner's laptop: 8 GB+, 8 cores,
  Intel UHD 620, GPU → no Low-end.
- Test browsers render WebGL in software → they auto-enable Low-end. e2e and manual screenshots now start from
  `e2e/fixtures/low-end-off.json` (normal computer); `system-info.spec.ts` clears it to test the automatic path.
  456 unit, 72 e2e.
- Masked graphics names (Brave "Brave", Safari "Apple GPU", "WebKit WebGL"…): `isMaskedRenderer`; System information
  says "Hidden by the browser (privacy protection)" and "Drawn by: Unknown" instead of showing the browser name.
  (Owner's test in Brave showed "Graphics: Brave", "7 cores" — Brave changes both for privacy.)
- Error screens: shared `components/error-screen.tsx` (no stack traces, only the Next.js error code); `app/error.tsx`
  (any page: Try again / Home / Report a problem), `app/global-error.tsx` (own html/body, full reload), `app/not-found.tsx`
  (404 with links), `app/studio/error.tsx` ("Your projects are safe", Reload the studio), and a **per-panel**
  `PanelErrorBoundary` (one broken panel shows "Try again", the rest keeps working). Dev-only `?crash=studio|inspector`
  switch (`useDevCrash`, compiled out of production) for the e2e tests, which skip in CI's production build.
  Links moved to `lib/links.ts`.
- Landing page v0 (`app/page.tsx`): header (logo, GitHub, Open the studio, theme), hero with a **real chart of the demo
  simulation computed at build time** (`kernel-preview.tsx`, no client JS), "Ready today" (6 built features), the 10 labs
  with one-line descriptions marked "Phase N · planned", principles (MIT, private by default, ordinary laptops), CTA,
  footer (version, MIT licence, source, UI kit). Static page. 464 unit, 76 e2e; production build OK.
- **Lighthouse 13.6.0** (run once via `npx`, not added to the repo; production build on port 3101, desktop preset):
  home **100 / 100 / 100 / 100** (Performance / Accessibility / Best Practices / SEO; mobile Performance 87–88 — phones
  are not a target); studio **85–88 / 100 / 100 / 100** (was 89 / 82 / 96 / 100). Fixes: faint text colour token
  raised to ≥ 4.5:1 contrast in both themes; project tabs — tablist holds only tabs (× hidden from assistive tech,
  **Delete** closes the focused tab, 24 px target); Console `role=log` on a wrapper (list semantics); sr-only Inspector
  h2 (heading order); **Zod `jitless`** (its `new Function` probe was a CSP violation); WebGL probe moved to idle
  time; status messages in their own context (no full-studio re-render per message); memoised workspace. Tried a
  lazy "studio loader" (dynamic import + transition): A/B showed it **worse** (74–77) → removed.
  Remaining studio TBT ≈ 260–320 ms = React + Dockview building the studio at start-up → open issue.
- Step 6: User Manual — chapter 3 rewritten for the new home page; 7.3 Delete closes a tab; 7.7 automatic Low-end mode
  + System information (screenshot); shortcut table; new chapter 8 "If something goes wrong" (screenshot); PDF rebuilt.
  464 unit, 77 e2e.
- **Release v0.0.1 (owner's OK, 2026-11-24):** `release/v0.0.1` (version 0.0.1 everywhere, CHANGELOG.md, manual, ignore
  `apps/web/AGENTS.md`) → squash into `develop` (PR #12) → **merge commit** `develop` → `main` (PR #13, `d799331`) → tag
  + GitHub release `v0.0.1`. Owner changed GitHub settings: `protect-main` allows Merge (linear history off) and the
  repo allows merge commits. Live check on robosim-studio-lemon.vercel.app: v0.0.1, /studio, 404, headers, simulation
  worker 1002 steps/s, no console errors.
- **Security catch:** CodeQL alert #2 (high, js/incomplete-multi-character-sanitization in `scripts/build-manual.mjs`)
  had been open on `develop` since Day 04 — fixed in PR #12 (heading ids via marked's TextRenderer, HTML-escaped).
  Open alerts now 0. New rule: check open CodeQL alerts before every merge/release.
- Phase review: `docs/reviews/phase-0-review.md`.
- Day 09 merged into `develop` as `8dec085` (PR #10).

## Next action
**Day 32** (Release v0.1), same session (Days 31–35). First: studio start-up to Lighthouse ≥ 90 (profile the first render; load Analysis / Oscilloscope / Breadboard as separate code; keep hidden panels unmounted). Then: changelog, docs page, tag v0.1, deploy, phase review. New branch `feat/day-32-release-v0-1` from `develop`.
Release flow: Day branches squash into `develop`; releases = PR `develop` → `main` with a merge commit + tag.

## Open issues
- CI Windows runners are slow: Firefox there needed one test worker (lost clicks, Playwright Firefox crashes). Watch the Windows jobs' flaky count; Playwright Firefox does not start on the owner's Windows 11 build (mozglue side-by-side error), so Firefox runs in CI only.
- Day 31 editing budget locally (owner's laptop, 2.5×, loaded): drag one part with stretching wires 48–55 fps, pan 53–56 — CI runner passes; recheck with the real low-end laptop (deferred 31.13).
- Run speed of regulator circuits: the fused-rail circuit (7805 + AMS1117 + fuse) runs at about 0.04 × real time at 1× on a laptop (measured Day 25: ~200 ms of circuit time per 5 s), so its e2e test waits up to 75 s on slow CI runners (Day 31: Firefox runs it about half as fast, so 150 s there). Profile the transient step (Newton iterations of the regulator stamps, time-step control) with the motor-control lab work (Phase 4) or earlier if a lab example feels slow.
- 3D breadboard view (owner request 2026-12-12; owner chose to build it with the 3D lab, Day 111+): a 2D ⇄ 3D switch in the Breadboard panel on the same React Three Fiber engine, loaded only when 3D is switched on, off in Low-end mode; 3D models for every footprint.
- Run speed of a PWM-driven motor: a few hundred solver steps per PWM period (every edge restarts the integration; ADR 019 §7), so a 1 kHz PWM motor runs well below real time on a laptop. Fine for single circuits now; optimise with the motor-control lab (Phase 4: e.g. averaged PWM model or larger first steps after an edge).
- Short-circuit warning threshold is a fixed 10 A (`SHORT_CIRCUIT_CURRENT`, ADR 012). Revisit when the power-electronics
  parts arrive (motor drivers and power stages legitimately carry more): make it per-source (current limit / internal
  resistance) then.
- ✅ Day 32: studio start-up fixed (CI Lighthouse studio 97, gate ≥ 90 in CI). Old entry: **Studio start-up performance — dropped further (Day 31: Lighthouse Perf 72–81 after the transition fix; TBT 310–630 ms, a ~210 ms first-render task remains).** **Owner decision 2026-12-16: fix before tagging v0.1 (Day 32, first).** Target Lighthouse desktop Performance ≥ 90. Plan: profile the first render, load the Analysis / Oscilloscope / Breadboard panels as separate code, keep hidden panels unmounted.
  Earlier: **(owner: accepted 85–88 for v0.0.1, 2026-11-24 — "optimize in future when needed").**
  Lighthouse desktop Performance 85–88 (target 90): start-up TBT ~300 ms from React + Dockview building the workspace
  in one go. Home page is 100. **Must be revisited:** re-run Lighthouse whenever a lab adds panels (first in Phase 1)
  and optimize (profile, split the first render) as soon as it drops further or blocks a release; at the latest Day 173.
- `apps/web/AGENTS.md` is generated by `next dev` (Next.js agent notes) and left uncommitted — owner to decide:
  commit it or add it to `.gitignore`.
- CSP still allows `script-src 'unsafe-inline'` (Next.js inline bootstrap on static pages). Move to
  nonce/hash-based CSP on Day 173 (security hardening) — or earlier if Next.js static hashing lands.
- The old RoboSim (robosim-bd.vercel.app) runs Next.js 16.2.6 with the same critical advisories. It is
  read-only for us; the owner decides whether to upgrade it.
- Math findings F1–F13 in `docs/MIGRATION.md` are fixed during porting (Days 113–115), not in the old RoboSim.
- Old RoboSim stays unchanged, including its premium flow (owner decision 2026-11-20). Its issues are
  listed in the local `E:\My Projects\robosim\IMPROVEMENTS.md`.
- PRD open questions Q1–Q7 (§11), each with its decision Day.
- `docs/PLAN.md` is generated from the owner's private plan source — never edit it by hand.
- Dev note: Turbopack can miss CSS edits in `packages/ui`; restart `pnpm dev` after editing them.
