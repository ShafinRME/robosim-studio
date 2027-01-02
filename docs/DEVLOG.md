# Devlog

One short entry per finished Day: what was built, what was learned, what's next.

<!-- Newest entries on top. Template:
## Day NN — <topic> (YYYY-MM-DD)
- Built:
- Learned:
- Next:
-->

## Day 53 — ESP32 board and its pins in the studio (2027-01-02)
- Built: the part *ESP32 DevKit* (38 pins, 3.3 V, blue LED on GPIO 2) on the schematic and the breadboard; its chip runs
  in step with the circuit; Verify and Upload, Serial Monitor at 115200, blocks; three examples (48 now); manual 9.18.
- Warnings that teach: more than 3.6 V on a pin (3.8 V on a Pico), output or pull-up on GPIO 34–39, GPIO 0 LOW or 12 HIGH
  at the start, anything on the flash pins 6–11.
- Learned / fixed: running the example's own tip showed that 5 V behind a resistor was not warned about. The owner's
  final test showed an old bug: after an upload the last run's warnings were written once more.
- Limits: PWM, analog, touch, buses, interrupts and Wi-Fi come on their Days and say so. The input's switching points
  are an estimate.
- Process: owner tests passed 2027-01-02 in Brave (3.119 V, 6.006 mA; 3.333 V and 3.895 V at GPIO 34; GPIO 35).
- Next: Day 54 — LEDC PWM and servo on the ESP32.

## Day 52 — ESP32 compiler in the service, Blink (2027-01-01)
- Built: the compile service builds ESP32 sketches (clang and wasm-opt behind arduino-cli) against our own core, now with
  Serial input, `String`, numbers, text and digital pins; `/esp32-preview` compiles and runs your own sketch, with error
  marks and the LED of GPIO 2; old 2.x functions get a message that says what to write instead.
- Measured on the laptop at Render's limits (0.1 CPU, 512 MB): Blink 5.8–6.2 s, as on the Uno; a sketch with `String`,
  `map` and `vector` 34 s. Render itself is not measured yet.
- Learned / fixed: the sketch check missed raw strings and digit separators, for every board: closed. The gallery's
  sketches, compiled for the ESP32 and compared with their golden traces, showed that `B0`…`B11111111` were missing.
- Limits: PWM, analog, interrupts, buses and Wi-Fi come on their Days and say so; pins 6–11 and 34–39 are not
  restricted yet.
- Process: owner test passed 2027-01-01 in Brave (blink 1–15, `ledcSetup` explained on line 7, blink again).
- Next: Day 53 — the ESP32 board and its pins in the studio.

## Day 51 — ESP32 strategy and first sketch (2027-01-01)
- Built: ADR 045 and the map of ESP32 functions by Day (`docs/esp32-api.md`); our own small ESP32 core, compiled to
  WebAssembly (`pnpm esp32:build`); a checked and watched runner; hello world on `/esp32-preview`.
- Measured first, as the Phase 2 review asked: Emscripten needs 27 s and 402 MB at Render's limits, clang with wasm-opt
  7.2–8.3 s and 90 MB. So the ESP32 fits the free plan, in the service we have.
- Learned: clang leaves the time check out of simple loops unless told not to (`no-prune`); JSPI does not fit a
  synchronous simulation; CI's Linux Chromium loses the tab at a memory fault, so the core checks its stack itself.
- Limits: functions are imitated, not cycles; the time of a calculation is an estimate, not compared with a real board.
- Next: Day 52 — the ESP32 compiler in the compile service, Blink.

## Day 50 — Release v0.2.0, the Microcontroller Lab (2026-12-31)
- Built: the review of Phase 2 (`docs/reviews/phase-2-microcontroller-lab.md`), changelog, version 0.2.0, and the home
  page, docs page, README and manual for two finished labs.
- Learned / fixed: the home page still promised that nothing is sent to a server, wrong since Day 36: a C++ sketch
  goes to the compile service, which keeps no copy. All texts say so now, and an e2e test checks the sentence.
- Checked on a production build; a project saved by the live v0.1.1 opens in it.
- Open: the ESP32 core may not fit the free compile service; measure it before building on it (Phase 3).
- Process: staircase light and page texts passed 2026-12-31.
- Next: Day 51 — Phase 3, the IoT Lab (ESP32).

## Day 49 — Example sketches with golden pin traces (2026-12-31)
- Built: ADR 044. All **20 sketches for the Uno**, compiled by the real compiler and run in their circuits, must
  move every pin as recorded (within 20 µs), write the same text and show the same picture. `pnpm golden`
  records, CI only compares. **Seven sketches broken on purpose** must be caught in every run.
- **Six new examples** (45 in all): traffic light, colour mixer, temperature alarm, counter, reaction game,
  staircase light. They are only sketches: **Run compiles and uploads** what is not on the board yet.
- Learned / fixed: the bits of I2C and SPI are not on the simulated pins, so a display's trace is its picture; a
  relay's unused contact warned for nothing; the owner found the View menu cut off in a short window, with
  *Play buzzer sound* out of reach: menus scroll now. The CI compile job went from 17 to 5½ minutes.
- Open: current dots from 1 nA on also show the leak of an open contact.
- Process: traffic light and temperature alarm tests passed 2026-12-31.
- Next: Day 50 — release v0.2 (docs, changelog, deploy, phase review).

## Day 48 — Block coding (2026-12-31)
- Built: ADR 043. A **Blocks** view in the Code panel (Blockly 13.5.1, one package, 204 kB, loaded when it opens):
  32 blocks in plain words for the Uno, Nano, Mega and Pico. Core turns them into readable **Arduino C++**, shown
  beside them; Upload runs it. Saved with the project (format 12), one Undo for circuit and program.
- **Help for students**: a yellow sign and a sentence for pins that cannot do it or are taken twice; compile
  errors on their block. Examples 17–20 (39 in all).
- The C++ does what the blocks say where plain C++ would not: 5 ÷ 2 is 2.5, 300 × 200 is 60 000. Every block is
  compiled by the real compiler and run on the emulated Uno and Pico in CI.
- Learned / fixed: Ctrl+Z at once after a change took back the one before it; the dock's "more" arrow kept
  itself alive after a restore; a Pico pin not set up yet gave a level warning; Blockly draws its signs at 60 %,
  and the owner rightly asked where the yellow one was.
- Open: no blocks for displays, interrupts or own functions; no blocks to MicroPython; words in English only.
- Process: Blink from blocks and the final test passed 2026-12-31.
- Next: Day 49 — 20 example sketches with golden pin-trace tests in CI.

## Day 47 — Arduino sketches on the Raspberry Pi Pico (2026-12-31)
- Built: ADR 042. The compile service also compiles **C++ sketches for the Pico** (arduino-pico 6.5.0, only in
  the image on the server), and the emulated chip runs them. The Code panel has a switch *Python | C++*; a Pico
  keeps both programs (project format 11). Example 33 does one task in both (35 in all).
- **PIO in the chip's own time**: `Servo` pulses, `tone` and Python's `rp2` programs are exact to the cycle,
  checked against rp2040js step by step; a servo sketch runs 19 times faster.
- Seven gallery sketches run unchanged on all four boards in CI; all 14 libraries work on the Pico.
- Learned / fixed: rp2040js runs PIO by the browser's timers and never empties its queues; it saw pin edges
  where nothing changed; our boot ROM had no double precision. Most of a Pico compile was reading: 47,596
  lines of boards and half the Pico SDK (29 → 22 s on 0.1 CPU, warm-up 58 → 26 s, on the laptop).
- Open: the Pico's I2C and SPI reach no device yet; the second core; the compile time on Render is not measured.
- Process: Blink in C++ and the servo test passed 2026-12-31. js-yaml advisory (high) → override.
- Next: Day 48 — block coding (Blockly, generates Arduino C++).

## Day 46 — Raspberry Pi Pico with MicroPython (2026-12-30)
- Built: ADR 041. A **Raspberry Pi Pico** (part 43) runs the official MicroPython 1.29.0 in the circuit, with
  **no server**: rp2040js, our own boot ROM from the datasheet, and an instruction loop about 3.4 times
  faster, checked against rp2040js instruction by instruction.
- **The >>> prompt** in the Serial Monitor (blocks, Ctrl+C, Ctrl+D), **Python files** in the Code panel (Upload
  without a compiler; a traceback marks and links its line), `machine.Pin`, `PWM` and `ADC`. Examples 30–32
  (34 in all).
- Learned / fixed: Raspberry Pi's boot ROM is not wholly BSD; MicroPython waits for USB frames and for its
  second core, neither of which the emulator had; an output pin read back 0; pin states of a big board could
  outgrow the project format; a drawing was cut off when a panel took room.
- Open: a Pico's I2C, SPI and UART reach no device yet; no second core (`_thread`); a loop without `sleep`
  runs below real time.
- Process: Blink, button and the final test passed 2026-12-30. PRD Q1: Pico 2 and Uno R4 not in v1.0.
- Next: Day 47 — Arduino C++ on the Pico.

## Day 45 — Logic analyzer (2026-12-29)
- Built: ADR 040. The emulated chip **records every pin change at its clock cycle**, always and within a fixed
  limit. New panel *Logic Analyzer* (tab *Logic*, Alt+L): pins in use on a timeline, live or held; frequency
  and duty, the pulse under the pointer, two cursors that land on changes; *Pins* shows the whole board.
- **▷| runs to the next change** of a pin shown and stands exactly there, circuit included.
- Tests: all 27 PWM pins of the three boards read back at once; the compiled Potentiometer sketch in CI.
- Learned / fixed: avr8js runs `cbi` one cycle too fast; a step's answer can overtake the snapshot before it;
  averaged light shows the moment before a change; saved layouts keep old tab names; on-canvas controls hid
  below 100 % zoom; the compile service could lose its answer to a too large sketch (likely cause fixed).
- Open: the bits of serial, I2C and SPI are not drawn; proposed: the macOS browser job after a merge.
- Process: half 1 and the final test passed 2026-12-29. End of the block Days 41–45.
- Next: Day 46, in a new session.

## Day 44 — Arduino Nano and Mega 2560 (2026-12-28)
- Built: ADR 039. **AVR chips as data**: the emulation is built from a description of ports, timers, serial
  ports and interrupts, so the ATmega2560 needed no copy of the code. Two parts (42): *Arduino Nano*, which
  plugs into the breadboard, and *Arduino Mega 2560* with all 70 pins. Examples 28 and 29 (31 in all).
- **Verify and Upload for each board**; every library is built for both chips. CI compiles seven gallery
  sketches unchanged for the Uno, Nano and Mega and runs them on each, and every library's example on the
  Uno and the Mega: 43 programs.
- Learned / fixed: timers now wake only when something happens (12–20 % faster, equal to avr8js edge for
  edge in a random test); avr8js never sets the third PWM unit HIGH in fast PWM, mended; a sketch compiled
  by the Arduino core walked all 70 pins and proved the pin table.
- Open: the Mega with an LCD runs at 53–86 % of real time on the owner's laptop; `Serial1`–`Serial3` reach
  nothing yet; a Mega needs a full-size breadboard; Render needs the new compile image.
- Process: Nano, Mega and the final test passed 2026-12-28.
- Next: Day 45 — logic analyzer.

## Day 43 — Libraries: Servo, LCD and the Libraries window (2026-12-27)
- Built: ADR 038. **Fourteen Arduino libraries** in the compile service, pinned and precompiled; the LGPL
  ones only on the server (owner decision). Two parts (40): *Servo motor*, which measures its pulses in the
  circuit, and *LCD 16×2 (I2C)* with the HD44780's instruction table. Examples 15 and 16 (29 in all).
- **Libraries window** in the Code panel: search, *Add* writes the `#include` lines, *Example* opens a small
  project. Every library has an example: CI compiles all eleven at 0.1 CPU and runs them on the emulated board.
- Learned / fixed: those tests found three pins joined in the stepper example; circuits taller than a laptop
  canvas lose their labels and buttons after Fit; Fit put sliders under the tool palette; a DHT sketch did not
  link; CodeQL found an `#include` pattern that long lines could slow down.
- Open: five libraries have no part yet (DHT, DS18B20 and 1-Wire, MAX7219, six-wire LCD); `ServoKnob.ino`
  runs at 63–69 % of real time with the dev server on the owner's laptop.
- Process: half 1 (servo, LCD) and the final test passed 2026-12-27.
- Next: Day 44 — Arduino Nano and Mega.

## Day 42 — Virtual devices: I2C, SPI and the SSD1306 OLED (2026-12-27)
- Built: ADR 037. **Virtual devices on the board's buses**, wired and powered in the circuit: own I2C port
  with real byte times (ACK / NACK, status codes), hardware and software SPI. Two parts, *OLED display
  128×64 (I2C)* and *(SPI)* (38 parts), with the SSD1306's full command table and a supply current that
  follows the lit pixels. The Console says why a display stays dark. Examples 24 and 25 (27 in all).
- **Adafruit SSD1306, GFX and BusIO** in the compile service, precompiled: 40–49 s → 14–20 s at 0.1 CPU
  (27–33 s in the owner's test). Adafruit's own I2C and SPI examples run unchanged. Progress in percent
  while compiling (owner request). Manual 9.12, deferred 42.1–42.11.
- Learned / fixed: the breadboard showed at-rest values while a circuit ran; the OLED sketch skipped
  letters it did not know (all 95 ASCII now); software SPI took 58 s per simulated second → ≈ 3 s, as
  pins that go only to a display no longer stop the solver; one browser test for all examples outgrew
  its time limit → four parallel tests.
- Open: software SPI is slower than real time; the PWM motor example too (Day 41).
- Process: half 1 (after the missing capital F was fixed) and the final test passed 2026-12-27.
- Next: Day 43 — libraries: Servo, LiquidCrystal_I2C and a library list.

## Day 41 — Interrupts & timing: attachInterrupt, pulseIn, contact bounce (2026-12-26)
- Built: ADR 036. **Interrupts from the circuit**: attachInterrupt on D2/D3 (RISING, FALLING, CHANGE,
  LOW) and pin-change interrupts on every pin; source edges arrive exactly on time, slow voltages
  within 20 µs. `pulseIn` from about 10 µs. Timing tests: `delay(250)` within 0.005 % (goal 0.1 %).
  Push buttons have *Contact bounce*; example 22 *Button interrupt (debounce)* (25 in all) with its
  built-in program and sketch. Manual 9.11, deferred 41.1–41.11.
- Slow PWM motor (ADR 034 §6): an error limit against the part's recent peak, only with a board in the
  circuit: ≈ 440 → 74 solver steps per PWM period, same speed and current; studio 6–8 % → 21–33 % of
  real time.
- Learned / fixed: `INPUT_PULLUP` read LOW on the next line and fired a false interrupt; avr8js mixed up
  the pin-change registers; a square wave on a pin could stop the run, and a source edge within 0.5 µs of
  the board's own pin change made it hang.
- Open: the PWM motor example is still below real time (chip emulator and the edges themselves).
- Process: half 1 (button and 100 Hz wave; motor at five duties) and the final test (3 presses = 3;
  without debounce one press = 4, letting go + 3) passed 2026-12-26.
- Next: Day 42 — I2C / SPI virtual devices and the SSD1306 OLED.

## Day 40 — ADC: analogRead samples the circuit (2026-12-25)
- Built: ADR 035. **analogRead reads the circuit's own node voltage** at the conversion's
  sample-and-hold moment (avr8js `AVRADC`, 1.5 / 13.5 ADC clocks): the chip stops there, the circuit
  goes exactly there and answers. 10 bits, 104 µs a reading. References DEFAULT (the board's 5 V
  rail), INTERNAL 1.1 V, EXTERNAL (AREF pin); Console warnings for unsafe AREF wiring. Inspector rows
  *A0 analogRead / voltage / reference*. Built-ins *Potentiometer* and *Night light* with their
  sketches; examples 13 and 14 (24 in all). Manual 9.10, deferred 40.1–40.13.
- Learned / fixed: a pin used with analogRead no longer gets the HIGH-or-LOW warning. Our own 1 GΩ
  pin leak made 2.5 V read 511 → 0.02-step tolerance. The no-graphics-card e2e test depended on the
  machine's cores → pinned.
- Not modelled: source resistance, noise; an unwired pin reads 0 (ADR 035).
- Process: the repository was private for two days (CodeQL off, Vercel blocked, slower CI machines)
  → public again. Half 1 (0 / 256 / 512 / 768 / 1023 = meter) and the final test (night light at five
  light levels; 102 with the AREF warning, 155 at 3.3 V) passed 2026-12-25.
- Next: Day 41 — interrupts and timing accuracy, and the slow PWM motor (ADR 034 §6).

## Day 39 — Timers & PWM: analogWrite, tone(), motor speed (2026-12-22)
- Built: ADR 034. **PWM reaches the circuit**: a timer-driven pin is read from the port's output
  value, so all six PWM pins switch at their own cycle (D5/D6 976.6 Hz, the others 490.2 Hz).
  **What a person sees**: LED glow, buzzer and multimeter show time averages, the Inspector keeps
  the instantaneous values and adds *analogWrite / PWM duty / frequency / average* per PWM pin.
  **tone()**: new part *Buzzer (passive)*, heard at the frequency of its voltage. Built-ins *Fade*
  and *Melody* (the Arduino core's Timer2 arithmetic: 262 Hz plays 262.6 Hz); examples 11, 12 and
  20 (22 in all, 36 parts). Manual 9.8 and 9.9, deferred 39.1–39.17.
- Solver: MNA structure built once, KLU-style refactor, unwired board pins stamped alone: ≈ 4×
  faster per PWM edge with stored energy. Step error checked only on what parts store, as SPICE
  does. ngspice references unchanged.
- Learned / fixed: a meter averaging circuit time lags in slow motion → averages run in watching
  time. Long Inspector labels were cut off (owner's screenshot) → short rows. A passive buzzer kept
  sounding through the 50 ms gaps and growled at 37 Hz at each note's start; the tests had only
  covered the long pause → 4 missed periods are silence, two agreeing periods make a pitch. An
  unloaded motor runs near full speed at almost any duty: physics, explained in the manual.
- Open: PWM into a coil with a flyback diode runs at ≈ 5–8 % of real time (fix Day 41, ADR 034 §6).
- Process: half 1 (fade, meter, PWM rows) and the final test (Melody by ear and 330.7 Hz; motor
  7560 rpm at 1.742 s, 5871 rpm at 56.86 % duty) passed; owner approved 2026-12-22.
- Next: Day 40 — ADC: analogRead samples the circuit's node voltage (10-bit, AREF).

## Day 38 — Serial Monitor and Serial Plotter (2026-12-21)
- Built: ADR 033. The chip's serial port (avr8js USART, 9600 = 9615 baud as on a real Uno, TX/RX
  bytes with their chip time, D1 idles HIGH, D0 an input). Snapshots carry serial chunks and ports;
  studio `serial-log` (UTF-8 across chunks, ≤ 2 000 lines, garbled at a wrong baud rate) per
  project and board. **Serial Monitor** (Alt+9): status, timestamps, autoscroll, Clear, baud
  300–250 000 with a mismatch bar + *Use N*, send box with line endings and ↑↓ history. **Serial
  Plotter** (Alt+0): Arduino IDE 2 line format (`a b`, `name:value`), ≤ 8 curves, 5 000-point
  ring, legend with last values and click-to-hide, Pause keeps new points, 50–2 000 points, theme
  colours `--ch5…8`. Built-ins *Serial echo* / *Serial plotter* (own assembly, + `sbrs/sbrc/call`)
  with their sketches; examples 9 and 10 (19 in all). Manual 9.6 (owner screenshots), deferred
  38.1–38.17, e2e `serial.spec`.
- Learned / fixed: panels offered to an older saved layout were never saved, so they vanished on
  the next load (bug since Day 14). Garbage from a wrong baud rate ran into the next good line → a
  baud change starts a new line. A flood at 115 200 baud (~725 lines/s) made 64 long frames per 15 s:
  both panels re-rendered whole per snapshot (Radix selects ≈ 10 ms) and append-only DOM lines forced
  layout → selective store subscriptions, plotter drawn outside React, Monitor as a virtual list:
  0 long frames, 60 fps, chip at 1.00× real time, 0 bytes lost. View shortcuts now bring a hidden
  tab to the front before closing it.
- Process: half 1 (echo, counter share link: Count 17 at 8.70 s, 87 at 43.93 s) and the final test
  (plotter: 220 points at 10.05 s, period 1.9 s, hide, pause *63 new points kept*, 50/2 000 points,
  Clear; flood: mismatch bar, n up by 1 per line, sawtooth period 1.39 s, 5 000 points) passed;
  full Chromium e2e 185/185; owner approved 2026-12-21.
- Next: Day 39 — PWM (analogWrite) on the Uno pins; owner to decide on the fast AVR core first.

## Day 37 — Code editor: CodeMirror 6, sketches saved in the project, errors on their lines (2026-12-20)
- Built: ADR 032 (owner chose CodeMirror 6 over Monaco: lighter, strict CSP as it is, our own look).
  Project format v9 `sketches`: one sketch per board, 1–16 files with the compile service's own
  names and limits, and the uploaded program. **Code panel** (tab beside Canvas, Alt+8): Arduino C++
  highlighting and completion with explanations (`Serial.` members, snippets), studio theme with
  AA-contrast syntax colours, file tabs (add / rename / delete, Undo), **Verify (Alt+R) / Upload
  (Alt+U)**: Upload saves the program and switches the board to *Sketch (Code panel)*, one undo
  step. Errors: wavy marks + gutter dots, Problems list with the compiler's hints, Console lines
  that open the file at line and column. Examples 8 *Arduino: Blink* (new) and 15 *button and LED*
  carry their sketches and keep the built-in program (offline, no Arduino-core binary). Share links
  keep sketches. Manual 9.3 (owner screenshot), deferred 37.1–37.19, e2e `code-editor.spec`.
- Learned / fixed: core's zod `eval` switch was dropped from every production bundle (a re-export
  in a `sideEffects`-free package) — Firefox CI reported the CSP violation once Day 37 built a
  schema early; zod now comes from one module with `z` as its own value, plus a CSP-violation e2e.
  `next/dynamic` and Dockview both fetched the editor (177 KB gzip) at every studio start → React.lazy
  + first visibility: start 539 KB lighter. Ctrl+R is the browser's, Ctrl+/ belongs to the editor.
  Typing merged into one undo step now keeps two copies, not one per keystroke. Undo of an upload
  restarts a running circuit once. CI runs the chip far below real time: e2e waits and tells
  programs apart by circuit time.
- Measured: typing 0.1 ms median per key (max 6 ms); local 0.1-CPU compiles 4–26 s (first after
  idle), Render warm ≈ 2 s.
- Process: half 1 (two-file sketch, inverted LED proves the sketch runs; errors + Undo) and the final
  test (marks, both jumps to line 11, upload + run, Ctrl+/) passed; owner moved Render to `develop`;
  approved 2026-12-20.
- Next: Day 38 — Serial monitor (send / receive) and serial plotter.

## Day 36 — Compile service v1: arduino-cli in Docker on Render, cache, limits (2026-12-19)
- Built: ADR 031. `apps/compile`: node:http, no npm runtime dependencies; strict request checks and a
  source guard (no absolute / `..` / computed includes, no .incbin); arduino-cli 1.6.0 +
  arduino:avr 1.8.8 in a non-root Docker image (tini, ulimit wrappers: 384 MB, 60 s CPU, 64 MB
  files; 60 s wall clock kills the process group); diagnostics as file:line:column with server
  paths hidden; SHA-256 result cache; one compile at a time; per-visitor rate limits; allowed
  origins only; warm-up compile at start. CI builds the image and smoke-tests it at 0.1 CPU.
  Studio: **Program → From file (.hex or .ino)** compiles a sketch on the server and runs it;
  errors in the Console on their lines; CSP connect-src adds only the service's origin. Render
  Blueprint + guide; live at robosim-compile.onrender.com (free, Singapore). Manual 9.3 (owner
  screenshot), deferred 36.1–36.15.
- Learned / fixed: arduino-cli rebuilds the whole core with `--build-path` (25 s at 0.1 CPU) but
  reuses its cached core with the default build folder (≈ 4–8 s); `GOMAXPROCS=1` keeps its
  garbage collector from wasting a throttled CPU; the 62 MB library index is parsed on every
  compile. Real firmware exposed a Day 35 bug: pin warnings compared the circuit's LOW edge with
  the chip's later HIGH (pinMode → digitalWrite 4 µs apart) and reported a 96.4 mA short; pins are
  now checked against the applied drive. CI: a 413 kept the socket open; CodeQL file race on the
  HEX read; the smoke test met its own rate limit; on macOS WebKit an edit's delayed restart fired
  just after Run and restarted the new run (every warning written twice) → it now does nothing when
  the loaded circuit already is the drawing.
- Measured: local 0.1 CPU warm median 7.1–7.7 s; owner's laptop 4.6 s; **Render live: warm median
  2.0 s, cached 64 ms**, warm-up 2.2 s.
- Process: half 1 (Docker smoke on the owner's PC), final Section 1 (studio: errors 4:1 + 7:3,
  FastBlink 8.3 s, LED 12.64 mA, cache) and Section 2 (Render live) passed; owner set up Render and
  the Vercel variables; approved 2026-12-19.
- Next: Day 37 — code editor (Monaco, Arduino C++ highlighting, multi-file sketches, errors on lines).

## Day 35 — Pin bridge: digital in/out, INPUT_PULLUP, 5 V levels, current warnings (2026-12-18)
- Built: ADR 030. Every Uno pin is the ATmega328P pin in Newton: saturating driver (25 Ω, ≈ 100 mA
  into a short), 35 kΩ pull-up, clamp diodes (junction with 20 Ω series, no leakage between the
  rails). Inputs read back before every 1 ms quantum through the Schmitt trigger (2.6 / 2.2 V).
  Edge fast path: a circuit with no stored energy is solved once per pin change, none in between
  (was ≈ 34 steps per button edge). Built-in **Button** program and example 14 *Arduino: button
  and LED* (checks run the chip). Pin warnings in the Console, each once per run: > 20 mA,
  > 40 mA (red), group / chip sums, clamp current, inputs held between 1.5 V and 3 V. Manual 9.1,
  9.2, new 9.5 *Reading a button* (owner screenshot), 9.6 *Pin warnings*; deferred 35.1–35.12.
- Learned / fixed: the upper clamp's reverse leakage lifted an open input to ≈ 50 mV; the browser
  kept an old simulation worker until a full reload; a board whose GND joins nothing floated to
  −5 V (owner) → its pins now stay inputs, and the circuit check's GND warning is the only one.
- Process: half 1 (button and LED) and the final test (100 Ω warning, 10 Ω error, GND not wired)
  passed in Brave; approved 2026-12-18.
- Next: Day 36 — compile service v1 (arduino-cli in Docker on Render, cache, limits).

## Day 34 — avr8js integration: the Arduino Uno runs Blink in the circuit (2026-12-18)
- Built: avr8js 0.21.1 (MIT) in core; strict Intel HEX loader with plain messages and line
  numbers; our own Blink in AVR assembly (no LGPL Arduino-core binary) with Arduino-style millis;
  chip runner (CPU, Timer0–2, ports B/C/D, stop on pin change, board reset keeps time).
  Co-simulation in the worker: the chip's cycle counter is the clock, pin edges applied at their own
  time, 1 ms input quantum, 0.5 µs coalescing, ≤ 4 boards. Arduino Uno R3 part (pins as Norton
  sources to the board's GND, new `driven` property flag that is never saved or shown). Inspector:
  Program (Blink / From .hex file / No program), **Load .hex…**, Flash used, **Reset board**; status
  bar shows the measured **Speed NN %** instead of "Behind". ADR 029, manual chapter 9, deferred
  34.1–34.15, e2e `mcu.spec.ts` and a "sketch running" frame-budget case (CI: 60 fps at 3×).
- Learned / fixed: the transient engine's first step after a live change had no floor and stopped
  at t ≈ 41 s (also the Day 33 62.5 ns issue) → fixed; a generated jump-table decoder was slower
  than avr8js and was dropped; the emulator runs ≈ 55–63 % of real time on the dev server and
  ≈ 80 % in production on the i7-8550U, varying with laptop heat and load.
- Process: half 1 passed in Brave (D13 4.684 V / 12.64 mA); the owner's "Behind" led to the speed
  readout; the final test found the program-file row cut to one letter → own rows. Approved
  2026-12-18.
- Next: Day 35 — pin bridge: digital in/out, INPUT_PULLUP, 5 V logic levels, current-limit
  warnings; Button + LED example.

## Day 33 — Microcontroller Lab architecture: ADR 028, board files, professional pin model (2026-12-17)
- Built: ADR 028 (accepted). Board file format `robosim.board/1` (zod, cross-field checks) with the
  Arduino Uno R3 (31 pins, PWM / ADC / interrupts, on-board L LED, D0/D1 1 kΩ to the USB chip,
  RESET / AREF parts, VIN 7–12 V, USB 500 mA). Professional ATmega328P pin model in
  `mcu/electrical.ts`: saturating 25 Ω driver (I_sc 100 mA), Schmitt input 2.6 / 2.2 V with the
  0.3–0.6 Vcc band flagged, PUD bit, clamp diodes judged by current (AVR182, 1 mA), pin / group /
  supply limits; 38 tests.
- Learned (measured prototypes): avr8js runs 1–2× real time on the i7-8550U; with the chip cycle
  counter as the clock, `millis()` is 0.006 % off; plain PWM averaging is 31–73 % wrong for a hobby
  motor (discontinuous conduction) → envelope following (≤ 0.3 % error, 6–9× less work). Found an
  engine bug: a 62.5 ns step right after a live change does not converge (Day 35).
- Process: owner accepted the four Phase 1 plan adjustments; after half 1 asked for a professional
  pin model, which replaced the simple one; final review approved 2026-12-17.
- Next: Day 34 — avr8js in a worker: load a .hex, run / pause / reset, blink an LED.

## Day 32 — Release v0.1.0: faster start-up, docs page, Phase 1 review (2026-12-16)
- Built: studio start-up made lighter — dialogs and the Breadboard / Oscilloscope / Analysis panels
  load and mount when first used (dialog code prefetched when idle), the Oscilloscope tab is added
  inactive, top bar and status bar memoized. CI Lighthouse gate (`scripts/lighthouse-check.mjs`,
  Lighthouse 12.8.2 pinned, median of 5): studio 97, home 100, A11y / BP / SEO 100. Version 0.1.0,
  CHANGELOG, `/docs` page, README status, manual 2.2 / chapter 3, Phase 1 review with proposed
  plan adjustments, deferred 32.1–32.7. Home page now says what is released (`RELEASED_PHASE`).
- Learned / fixed: closed dialogs did work on every start-up (an examples filter with a Unicode
  regex, the graphics probe); Lighthouse on a laptop varies ±10 and extensions cost ~30 points —
  judge in CI and in Incognito; GitHub's macOS arm64 runners can be unavailable for hours.
- Process: half 1 (owner Lighthouse 92 in Incognito on the i7-8550U) and the final test (docs, manual
  link, v0.1.0 everywhere) passed; the owner's screenshot caught the stale Phase 0 home page.
- Released v0.1.0 (#45, tag, GitHub release). Owner then asked for a way back from the studio:
  logo → home page, Help → Home page / Documentation, shipped as v0.1.1.
- Next: Day 33 — MCU architecture ADR.

## Day 31 — Cross-device test: every engine in CI, 60 fps on low-end laptops (2026-12-16)
- Built: ADR 027 (Chrome / Edge 114+, Firefox 128+, Safari 17+; budget ≥ 55 fps, p95 ≤ 20 ms, no
  task ≥ 50 ms at a calibrated CPU slowdown: 3× on a CI runner, 2.5× on the owner's i7-8550U).
  Playwright projects for Firefox and WebKit (`E2E_BROWSERS`, `E2E_PORT`); CI runs the suite on
  Linux (Chromium, Firefox, WebKit), Windows (Chromium, Firefox) and macOS (WebKit) — all green.
  Frame-budget test (62 parts, 61 wires, running) in the required job: 58.7–60.5 fps on the runner.
  **View ▸ Show frame rate** in the status bar; a notice for browsers that are too old. User
  Manual 2.1, 7.7, new 7.10; deferred 31.1–31.14.
- Speed (2–24 fps → 55–60 at the low-end setting): memoized toolbars and grid; wheel zoom on the
  compositor; a separate overlay SVG for what changes every frame; pure-move drags by transform;
  memoized wires; live values as transitions, throttled during gestures, with stable per-part
  values; current-flow dots as a CSS animation (a script setting 100 dash offsets per frame cost
  half the frames). Panels mount as transitions (start-up TBT ~600 → ~310 ms).
- Learned / fixed: WebKit lost canvas focus after a click on a part, ignored custom drag types,
  committed stale number-field text and had an empty clipboard; Firefox sends no copy / paste
  events to the canvas (keys now trigger them); Safari UA on Windows showed ⌘ (platform wins);
  Brave's made-up memory turned Low-end on; Inspector labels pointed at nothing; the CSP's
  upgrade-insecure-requests broke WebKit on http://localhost (now only on the HTTPS site);
  `interest-cohort` dropped; Mac shortcuts read "⌥4"; overlapping wires gave duplicate React keys.
  Measuring on the dev server or with Low-end mode switched on by itself misleads: measure a
  production build in normal mode.
- Process: half 1 test (Brave, 60 fps while running) and final test (Edge: frame rate, copy /
  paste, delete, undo) passed. 1400 unit; 171 e2e per engine. Owner chose to fix studio start-up
  (Lighthouse 72–81) before tagging v0.1.
- Next: Day 32 — start-up speed to Lighthouse ≥ 90, then release v0.1.

## Day 30 — Example gallery: 15 checked circuits, project notes (2026-12-16)
- Built: ADR 026. Examples are data in core (`buildProject`, now shared with the e2e circuits): 15
  circuits from Ohm's law to an active low-pass filter, each with textbook checks (36: DC, a held
  button / turned pot / light level, transient, AC) run in CI; 10 of them also cross-checked
  against ngspice (28 operating points, 8 AC in the reference set). **File / Help ▸ Examples…**:
  live thumbnails, level filter, search, keyboard-first; an example opens as a copy. Example links
  `/studio#example=<id>`, home page "Try an example". Project format v8: **notes** (Inspector ▸
  Project). User Manual 8.23 with six owner screenshots; deferred 30.1–30.15.
- Learned / fixed: a held button never reaches a saved project (ADR 017), so checks apply settings
  to the solver input; labels and voltage tags collided (moved); a supply wire crossed the
  feedback loop (now a VCC net label); Next.js client navigation drops the hash before the studio
  mounts (the home link is a full page load).
- Process: half 1 (gallery, copies, notes, divider / button / Bode) and the final test (example
  link + Run, unknown link, home → keyboard → Zener, Help menu) passed. 1372 unit, 5 gallery e2e.
- Next: Day 31 — Cross-device test (new session, Days 31–35).

## Day 29 — Export: schematic SVG / PNG, bill of materials (2026-12-15)
- Built: ADR 025. One SVG writer in core (`schematicSvg`: real size in mm, hex palettes, light /
  dark, IEC / ANSI, transparent or solid); PNG drawn from it on a canvas at 150 / 300 / 600 dpi,
  capped at 8192 px. **File ▸ Export schematic image…**: one window with a live preview, segmented
  choices (format, theme, background, symbols, resolution) and the size in mm or px; choices kept in
  `robosim-export` (validated on read). **File ▸ Export bill of materials**: grouped lines, UTF-8 CSV
  (RFC 4180, formula guard). User Manual 8.22 with four owner screenshots; deferred 29.1–29.13.
- Compatibility (`compat.test.ts`): SPICE decks use only SPICE 3 cards and plain numbers; every
  part × style × theme is plain SVG 1.1; the CSV reads back exactly with a strict parser.
- Learned / fixed: a blob preview URL in an effect broke the lint rule on setState in effects (now a
  data URL, form mounted on open); the dark transparent preview needed a dark checkerboard; the
  palette test expected exactly three "theme" matches.
- Process: half 1 (SVG, PNG 917 × 653, BOM in Excel, empty project) and the final test (export
  window, transparent dark 600 dpi PNG, remembered choices) passed. 1269 unit, export e2e 6/6.
- Next: Day 30 — Example gallery: 15 circuits, each with an automated test (ends this session).

## Day 28 — SPICE: netlist export, DC sweep, AC / Bode, checked against ngspice (2026-12-15)
- Built: ADR 024. No ngspice ships to users (every ngspice build contains LGPL numparam code):
  **our own engine** does the analyses and ngspice-47 is a **test reference only** (pinned Docker
  image, SHA-256-checked source; `scripts/spice-reference.mjs [--check]`; CI job). **File ▸ Export
  SPICE netlist**: a SPICE card in each part file (23 exact; the inductor card includes its snubber).
  **DC sweep** (`solveCircuitDcSweep`, warm-started) and **AC small-signal analysis**
  (`solveCircuitAc`: every stamp fitted as g + c·h + d/h at four step sizes, so no part needs AC
  code). **Analysis panel**: uPlot charts, readout under the pointer, −3 dB points, re-run on every
  edit; Bode charts stacked when tall, side by side when low and wide. User Manual 8.21 with three
  owner screenshots; deferred 28.1–28.20.
- Agreement with ngspice: 18 operating points within 1.25 µV; 7 DC sweeps within 1.6 µV; 7 AC
  analyses within 1e-11 (R/L/C) and 4.9e-7 (with junctions).
- Owner request: a long project name shows in full in a tooltip when you point at its tab (only
  when it is cut short).
- Learned / fixed: the inductor snubber makes the matrix go as 1/h, so the AC fit needed the d/h
  term. The ngspice CI job could not read its decks (Linux mkdtemp is 0700). CodeQL flagged a
  polynomial regex in the export file name (now a loop). A short panel squashed the Bode charts.
- Process: half 1 (export) and the final test (RC Bode, Zener sweep) passed. 1247 unit, analysis e2e.
- Next: Day 29 — Export: schematic PNG / SVG, BOM CSV (SPICE netlist already done).

## Day 27 — Polish: pin names, wire colours, datasheets, part artwork (2026-12-13)
- Built: ADR 023. **Pin names on hover** in both views from one core function (`pinInfoText`,
  `pinNets`): part · pin · name · net · DC voltage; on the board the hole comes first, and a pin's
  label wins over a sync line ending there. **Wire colours** (format **v7**): Auto + red, orange,
  yellow, green, blue, purple, each with a light / dark shade ≥ 3.6 : 1; one undoable edit for a
  selection; split wires keep their colour; older apps refuse v7 files clearly. **Datasheet links**
  for 9 real parts (1N4007, 1N4148, 1N47xx Zener, 2N3904, 2N3906, 2N7000, BS250, LM358, 7805):
  HTTPS to an allow-list of makers, from our code only, opened with noopener/noreferrer; each link
  checked by hand (AMS1117 none: its maker serves HTTP only). **Part artwork**: shared sheen /
  dome shading and a waisted carbon-film resistor body, left out in Low-end mode. **UX review
  checklist** (15 rows) run over every panel. User Manual 8.20 with five owner screenshots;
  deferred 27.1–27.17.
- Owner request: the breadboard zoom is now the Canvas's typable % field (shared `ZoomField`).
- Learned / fixed: the UX review found the breadboard zoom buttons had no tooltips and the board had
  no F / Home / + / − keys at all (now the Canvas toolbar and the same keys). The dark-theme Auto
  swatch looked like Green, so Auto became a labelled button. Core has no DOM `URL` type: the
  datasheet check is a bounded regex instead.
- Process: owner tested half 1 (pin tooltips, wire colours, datasheet link, board tooltips) and the
  final test (zoom field and keys, tooltips, shading, Low-end, dark theme): passed. 1189 unit, 150 e2e.
- Next: Day 28 — SPICE engine: ngspice in WebAssembly, netlist export, DC sweep, AC analysis, Bode plot.

## Day 26 — View sync: schematic ⇄ breadboard (2026-12-13)
- Built: ADR 022. One part list and one netlist were already shared (ADR 021); now the two views **compare** their
  connections for the parts on the board (`breadboard/sync.ts`: two `buildNetlist` runs + a Kruskal spanning tree per
  net). **Ratsnest lines**: amber dashes on the breadboard for schematic connections still to build, amber dashes on
  the schematic for board-only connections, thicker **red dots** for conflicts (the board joins two nets the schematic
  wires elsewhere); hover labels name each line. **Click to fix**: a jumper between free holes of the two strips, or a
  one-corner schematic wire; conflicts are explained, never auto-fixed. Status in both views ("Matches the schematic",
  "N to build", "N not in the schematic yet", "N still to build on the breadboard"); schematic-wired parts first in
  the tray. **Cross-probing**: one selected wire, label or jumper lights its whole net in both views. **Shift+Delete**
  takes a part off the board only (`takeOffBoard`). User Manual 8.19 with four owner screenshots; deferred 26.1–26.16.
- Tests: `sync-roundtrip.test.ts` (Day 26 done-when) — 120 seeded random circuits built with the real edits: following
  the ratsnest ends with schematic nets = board nets and the full netlist = the schematic's; every fix makes progress;
  undoing every fix restores the first ratsnest; save–load, delete, take-off and value edits stay consistent.
  1178 unit, 154 e2e.
- Learned / fixed: the round-trip tests found a fix wire ending on a pin that another wire passes over would cut that
  wire and silently join its net (now refused with a message), and jumpers between already-joined strips. My own check
  found the board claiming "Matches" for a board-only circuit. The owner's final test found: a click nudged a board
  part a hole (4 px drag threshold now), amber and red lines looked alike (red dots + labels), and after Maximize the
  keyboard stayed on the header button so F did nothing (focus returns to the panel). Zoom to fit after a resize
  measures the panel live (open issue closed). Turbopack once served a stale `globals.css` after a branch switch:
  clearing `apps/web/.next/dev/cache` fixed it.
- Process: owner tested half 1 (breadboard → schematic, schematic → breadboard) and the final test (conflict, net in
  both views, Shift+Delete, zoom to fit): passed. Link + parts first, steps after the owner's OK (new rule).
- Next: Day 27 — polish: wire colours, part artwork, pin-name tooltips, datasheet links.

## Day 25 — Breadboard view (2026-12-12)
- Built: ADR 021 and project format v6 (`part.board`, `project.breadboard`; 5 → 6 identity). One part list, one
  netlist: breadboard strips (a–e / f–j per column, four rails in groups of five) and jumpers join the circuit next to
  the schematic's wires. Footprints for all 34 parts (pin offsets on the 100-mil pitch, body kinds, quarter turns),
  resistor colour bands. **Breadboard** panel beside Canvas (Alt + 7): our own board drawing, parts placed from Parts
  or the "Not on the breadboard" tray, snapped to holes, dragged, turned about their middle, deleted with undo; lead
  rings (green / orange / red); hovering a hole lights everything joined to it and shows its **DC voltage**; **jumper
  wires** drawn hole to hole in eight colours; lit LEDs glow. User Manual 8.18 with three of the owner's screenshots;
  deferred checks 25.1–25.21.
- Learned / fixed: the short-circuit warning now names breadboard strips too. A saved layout from an older tab can hide
  a new panel — View ▸ Breadboard / Alt + 7 bring it back. CI: the zoom bar's delayed `select()` re-focused the input
  after a fast Enter (fixed); the fused-rail circuit runs at ~0.04 × real time, so its test waits longer (open issue).
- Decided: a 3D breadboard view (owner's idea) is built with the 3D lab (Day 111+), loaded only when switched on.
- Process: owner tested half 1 (nets on the board, placing and turning) and the final test (drawing a jumper lights the
  LED, voltage tag, recolour, delete, undo): passed. 1159 unit tests, 151 e2e.

## Day 24 — Power parts: battery, 7805, AMS1117-3.3, fuse (2026-12-12)
- Built: ADR 020. **Battery** as EMF + internal resistance (capacity in mAh, time to empty; batteries may be paralleled).
  **7805** and **AMS1117-3.3** as one behavioural pass element (regulation, dropout, current limit, quiescent current,
  heat) with a new **dropout** warning ("U1 cannot hold 5 V: IN is 5.9 V, it needs at least 7 V."). **Fuse** with a
  thermal I²t model (fast / slow-blow, holds 1.5 × rating), blows in Run at a breakpoint, stays open until Stop, drawn
  broken, Console message; DC warns "would blow". Quantities with a scale (mAh, h). 3.3 V rail and fused-rail examples
  as tests, power fuzz, e2e. User Manual 8.17 with four of the owner's screenshots; deferred checks 24.1–24.16.
- Learned / fixed: soft corners must live in current units (a 1 mV softplus on a scaled headroom shifted dropout by
  16 mV; a tanh current limit squeezed currents 5 % below it — replaced by softmin). Flat regions at light load and a
  regulator feeding another needed per-regulator Newton limiting of OUT−GND and IN−GND with noncon.
- Process: owner tested half 1 (3.3 V rail, weak battery) and half 2 (fused rail: DC warning, blow in Run, stays open,
  Stop restores): passed. Test circuits now come as share links with a parts list. 1140 unit tests.
  `pnpm audit` clean, 0 open CodeQL / Dependabot alerts.
- Next: Day 25 — breadboard view (our own breadboard style; rails and rows connectivity); done when parts snap to holes
  and nets are correct. End of block: instructions for the Days 26–30 session.

## Day 23 — Output devices: motor, buzzer, relay, displays (2026-12-11)
- Built: ADR 019 (accepted; owner delegated the choice). **DC motor** from datasheet values (R, L, back-EMF, inertia,
  Coulomb + viscous friction, shaft load in % of stall torque; speed a state in Run), turning ring and rpm on the canvas.
  **Active buzzer** (polarity, sounds from 3 V, Web Audio tone while Run plays). **Relay SPDT** (pull-in / drop-out,
  operate / release times, contact drawn from the result). **7-segment display** and **RGB LED** as arrays of the LED
  junction model (common cathode / anode, optional segment pins). Example circuits as tests (PWM motor speed control,
  relay + transistor + motor, RGB mixing), fuzz and e2e. On-canvas control chips can be dragged by a grip (offset saved,
  project format **v5**). User Manual 8.16 with five of the owner's screenshots, 8.14 grip; deferred checks 23.1–23.26.
- Learned / fixed: every coil gets a winding snubber (opening a switch in series with a coil stopped Run). A PWM-switched
  coil exposed four transient-solver gaps: predictor history across a jump, trapezoidal ringing (3 backward-Euler
  steps after each restart), MOSFET Newton limiting (fetlim / limvds) plus body-diode avalanche at V_DSS, a target a
  rounding error past an edge. From the owner's tests: LED leakage read 4e-36 % (now 0 % below 1 nA); Run with a
  PWM motor crawled at 2 ms/s (parts now give a settling time, motor 5τ → 20 ms/s); the owner's own .rsim (flyback
  diode reversed) stopped Run at 45 ms — a corner inside a step, now Run restarts its integration there.
- Process: owner tested half 1 (motor, buzzer, relay) and half 2 (7-segment, RGB LED, PWM motor at every shaft load):
  passed. 1107 unit tests, 139 e2e. `pnpm audit` clean, 0 open CodeQL / Dependabot alerts.
- Next: Day 24 — power parts (battery with internal resistance, 7805 and AMS1117-3.3 regulators, fuse); done when the
  3.3 V rail example works.

## Day 22 — Semiconductors: BJT, MOSFET, op-amps (2026-12-09)
- Built: ADR 018 (accepted; owner delegated the choice). **BJT** Ebers–Moll with Early effect and limited
  exponentials (2N3904 NPN, 2N3906 PNP): symbols, region readout (cut-off / active / saturation), hFE, ratings.
  **MOSFET** level 1 with body diode (2N7000, BS250). **Op-amps**: ideal, and an LM358-type macro model (gain 100 000,
  1 MHz GBW, 0.3 V/µs slew rate, output 20 mV … V+ − 1.5 V, Norton output, anti-windup, 40 mA warning). Shared
  multi-pin Newton stamp. Solver hardening: DC retries with GSHUNT and stiff ties on floating nodes, LU retry with a
  weak diagonal threshold, one tie per groundless island in Run, `advanceTo(now)` fix. Example circuits as tests
  (switch + LED, CE amplifier, inverting / non-inverting, comparator, MOSFET PWM); random-circuit fuzz (0 bad in
  40 000 DC circuits); speed tests. e2e `semiconductors.spec.ts` from generated .rsim files. User Manual 8.15 with
  three of the owner's screenshots; deferred checks 22.1–22.22.
- Learned / fixed from the owner's tests: a new wire drawn straight over another wire's end was joined to it and
  shorted a source. **ADR 009 amended**: wires join only at their ends; starting or ending a wire on another wire
  cuts that wire there (a T-joint is three wire ends), passing over joins nothing; project format **v4** with a
  migration that keeps old T-joints. The full e2e run under load found an older autosave race (a project could be
  lost if the page closed during its database write): saves in flight are now backed up at unload. UI-kit e2e specs
  wait for hydration. Parts search ranks a part number ("2n3904") above a value reading of it.
- Process: owner tested half 1 (transistor switch, op-amp amplifier) and half 2 (LM358 comparator in Run): passed.
  1041 unit tests, 138 e2e. `pnpm audit` clean (cross-spawn and minimatch overrides).
- Next: Day 23 — output devices (DC motor, buzzer, relay, 7-segment, RGB LED); done when motor speed follows voltage.

## Day 21 — Interactive parts (2026-12-04)
- Built: ADR 017 (accepted; owner delegated the choice). **Live properties**: switch *Closed*, pot *Wiper position*,
  push-button *Pressed*, LDR *Light*, NTC *Temperature*. While Run plays, changing only these goes straight into the
  running transient (`liveChanges` → worker `setLive` → `run.setProps`: the part's device is swapped in place,
  re-solved at the present time, then the integrator restarts like after a source edge); time keeps counting and a
  charged capacitor stays charged; any other edit still restarts from t = 0. New parts: **Push button (NO / NC)**
  (*Pressed* is momentary: held in the studio only, never saved, never undoable), **LDR** (R₁₀ 10 kΩ, γ 0.7, dark
  1 MΩ), **NTC thermistor** (10 kΩ, β 3950 K, −40…125 °C); quantities lx and K. **On-canvas control chips** under
  each interactive part: toggle, press pad, sliders (drag, wheel, keyboard; log scale for light); a whole drag or a
  burst of wheel notches / keys is one undo step (history merge key); one edit per frame while dragging.
  Tests: live run (switch mid-run on an RC, pot, refused changes), `liveChanges`, worker `setLive`, datasheet curves,
  history merge, control helpers; 4 e2e (`interactive.spec.ts`). User Manual 8.14 with four of the owner's screenshots.
- Learned: the first e2e run showed a wide slider chip covering the next part (chips made compact). The production
  build drags at 60–61 fps with no long tasks, also in Low-end mode; the ~90 ms per edit seen while developing is
  React development mode only. The owner's final check found that pressing a slider's knob nudged its value (a tiny
  extra undo step, so Ctrl+Z looked broken): pressing the knob now never moves it.
- Process (owner rules, 2026-12-03): manual tests only for what is ≥ 40 % important, one section at a time with a
  wiring drawing; smaller checks go to `docs/testing/deferred-tests.md` (+ PDF), run before v1.0. 969 unit tests.
- Next: Day 22 — semiconductors (BJT Ebers–Moll, MOSFET level 1, op-amp ideal + macro model).

## Day 20 — Instruments II: oscilloscope and function generator (2026-12-03)
- Built: ADR 016 (accepted; owner delegated the choice). **Function generator** (`source.function-generator`, XFG):
  sine / square / triangle / PWM; `stampTransient` now gets the time, `nextBreakpoint` makes the transient land
  exactly on every edge and restart there; the DC results use the wave's average; Run shows ~5 periods of a generator.
  **Oscilloscope** (`instrument.oscilloscope`, XSC): inputs A–D (optional pins) to COM (reference, 10 MΩ);
  settings are *display properties* (saved, undoable, never restart Run). Every accepted solver step of the traced
  scopes is recorded (`run.trace` / `takeTrace`) and sent with each worker snapshot; the studio keeps a rolling
  buffer. **Oscilloscope panel** (uPlot 1.6.32, MIT): time/div, V/div per channel, trigger source / slope / level,
  Auto / Normal / Single, 1 % trigger hysteresis; opens by itself when a scope is placed; Alt + 6. Tests: waveforms,
  exact edges, square wave into RC within 1 mV, sine through RC (amplitude and phase), scope view (trigger,
  incremental search, min/max thinning), worker trace; 4 e2e. User Manual 8.13 with two of the owner's screenshots.
- Also: the random-circuit test found a circuit that kept the transient busy for minutes (a capacitor with one
  plate open held only by a weak input): every `advanceTo` now has a 50 000-step budget and stops with a plain-word
  message, so Run can never freeze. Profiling showed Run with a scope at 12–19 fps — the control strip (~90 select
  options) re-rendered on every snapshot; memoised, incremental trigger search, hidden panel idle → 55 fps.
  Owner's tests: the scope tab could be closed and then the scope looked broken (now it opens itself); a 100 µF
  instead of 100 nF capacitor showed the RC acting as a strong low-pass filter (correct physics). 940 unit.
- Next: Day 21 — interactive parts (switch, push button, potentiometer, LDR, thermistor) in a new session (Days 21–25).

## Day 19 — Instruments I: multimeter and current flow (2026-12-02)
- Built: ADR 015 (accepted; owner delegated the choice). The **Multimeter** part (`instrument.multimeter`, XMM, red
  probe + / black COM): one branch model for V (1 GΩ input), A (1 mΩ shunt) and Ω (1 V test source behind 1 kΩ);
  a 4-digit autoranging LCD on the schematic (OL above 1000 V / 10 A / 100 MΩ), live in DC and while Run plays;
  the V/A/Ω letter is an upright symbol mark (new `SymbolDefinition.upright`). COM is a reference pin: an island
  with no ground is tied at one point, so "a resistor and a meter on Ω" needs no ground. New warning code
  `meter-misuse`: A across a voltage (10 A fuse) and Ω in a powered circuit. **Current-flow dots**: every result
  carries `pinCurrents`; `wireGraph` (once per edit, ADR 009 rules incl. T-junctions, labels, ground) and
  `currentsOn` (one typed-array pass, < 5 ms for 3 000 wire pieces) give each wire piece its current; dots move along
  conventional current, faster per decade, frozen on Pause, off with View → Show current flow, Low-end mode or reduced
  motion. Tests: every mode against hand calculations, KCL on wires (series, T-split, labels, loops), 4 e2e.
  User Manual 8.12 + parts table, four screenshots (one is the owner's own, cropped to the app).
- Also: a new critical advisory (GHSA-ghv9-86vm-4v8m, cross-spawn via ESLint) broke CI's audit the same day —
  overridden to 7.1.0, the first fix older than our 3-day minimumReleaseAge. Owner's tests found two layout issues
  (fixed): the meter LCD covered wires below the meter (now narrower, and beside an upright meter). The owner's wiring
  mix-up (a wire ending on a part's lead, not its pin) led to step-by-step pictures with exact click points. 916 unit.
- Next: Day 20 — oscilloscope (uPlot, 4 channels, trigger, timebase) and function generator; end of the Days 16–20
  block.

## Day 18 — Transient analysis (2026-11-30)
- Built: ADR 014 (accepted; owner delegated the choice). Core: `transient.ts` — the circuit switched on at t = 0 from
  initial conditions, a Newton solve per time point (ordering reused for the whole run), backward Euler on the first
  step then trapezoidal, adaptive step from a Milne error estimate (1e-5 relative); capacitor (initial voltage,
  voltage rating) and inductor (series resistance so DC is a resistor, initial current, max current); `settlingSpan`
  look-ahead and `timeScaleFor` (settling over ~5 s on screen, never faster than real time). Studio: Run plays the
  drawing in the simulation worker (`loadCircuit`, untrusted input validated), tags / Inspector ("Simulation · t =
  1.982 ms") / LED glow follow time, status bar shows circuit time and scale, an edit restarts from t = 0, a broken
  circuit refuses to run with the reason, Stop returns to DC; an empty project still runs the demo. Tests: RC / RL /
  RLC / LC against analytic curves (RC within 0.6 mV of 5 V), 500 random circuits in time, 3 e2e for Run.
  User Manual 8.11 + 7.6, one new screenshot.
- Also: random-circuit tests run as their own Vitest group after the others, and every speed check uses one
  `speedBudget` (2× headroom) — the owner's machine had failed a timing check while 15 s of fuzzing shared the CPU.
  The node shunt (ADR 013) now applies only to a singular matrix, so ordinary circuits show exact zeros.
  Three regressions of my own caught by the full e2e run and fixed: one solve per 1 kHz tick (now the circuit catches
  up once per snapshot), the canvas re-rendering on every simulation update (now it reads only the circuit played), and
  a speed chosen before Run being lost. 875 unit, 123 e2e.
  Owner's final test: all sections passed; a side panel could be narrower than its two tabs (Parts slipped into an
  overflow menu at 240 px) — side panels now have a minimum width.
- Learned: global error is what learners see: a per-step tolerance of 1e-4 looked fine but added up to 1.2 mV; 1e-5
  costs 2× the steps for 10× the accuracy. "When has it settled?" is "when is it close to where it ends", not "has
  it stopped changing between two looks". A probe that read two numbers 100 ms apart looked like a 220 µs bug —
  measure atomically before chasing a bug.
- Next: Day 19 — Instruments I (multimeter V / A / Ω, probes, animated current-flow dots).

## Day 17 — Non-linear parts (2026-11-30)
- Built: ADR 013 (accepted; owner delegated the choice). Core: `solveNewton` — Newton–Raphson on the sparse solver
  (ordering reused), convergence 1e-6 relative + 1e-9, SPICE's Gmin and source stepping as fallbacks, a plain
  "The circuit with D1 did not settle on an answer." message; a relative node shunt (1e-12 × the node's largest
  conductance). `junction.ts`: Shockley with series resistance in exact closed form (Lambert W in log form — never
  overflows, slope ≤ 1/Rs, which is the step limit), Zener breakdown branch, GMIN across junctions. Parts: Signal
  diode (1N4148) and Rectifier diode (1N4007) from published SPICE models, Zener diode, LED (6 colours, brightness =
  I / 20 mA, max current → burn-out warning via a new `maxCurrent` rating check). Studio: LEDs glow in their colour
  (perceived brightness, white-hot core above 20 mA), choice options shown by name (`optionLabels`). Tests against an
  independent bisection reference (red LED + 220 Ω on 5 V: 13.99 mA, 1.921 V, 70 %), the LED resistor rule exact
  for every colour and supply, bridge rectifier, Zener regulation and drop-out. User Manual 8.10, 2 new screenshots.
  847 unit, 119 e2e, `pnpm audit` clean.
- Owner's final test fixes: fonts now stored in the repo (a failed Google Fonts download had switched the studio to a
  wider system font); values under 0.001 pico show as 0 (no "-1.78e-18 pV"). 850 unit, 120 e2e.
- Learned: the random-circuit test earned its keep again: it showed that a global 2 V-per-iteration step limit made
  high-voltage circuits fail to settle (88 of 3 000), and a 1e15 conductance ratio lost to rounding; both fixed
  before the owner saw them. The exact closed-form junction removes the overflow that SPICE needs `pnjlim` for.
  Parallel LEDs of different colours give the textbook lesson (only one lights) without any special code.
- Next: Day 18 — transient analysis (capacitor, inductor, time stepping on the same Newton loop).

## Day 16 — Solver robustness (2026-11-26)
- Built: ADR 012 (accepted; owner delegated the choice). Core: KLU-style sparse LU (`sparse.ts`: exact minimum-degree
  ordering reused across re-solves, left-looking Gilbert–Peierls, scaled threshold pivoting, singular check naming the
  original unknown); dense and sparse MNA share one stamping implementation; `solveDc` on the sparse solver (50 000
  unknowns), with a residual check, one refinement step and a `low-accuracy` warning as the last guard. Diagnostics:
  parts with no path to ground are left out with a warning (a 1 S tie keeps the matrix regular, no values shown) and the
  rest still solves; one warning for a part with no wire; `shorted-part` (rheostat wiring not flagged) and
  `short-circuit` (> 10 A: "V1 is short-circuited through SW1: 5 kA would flow."); singular circuits say which
  voltage or current cannot be worked out. Studio: "Not grounded" in the Inspector, amber halos for part warnings,
  rings on problem pins, pointing at a problem highlights its parts and pins. "Never NaN" fuzz test: 3 000 random
  broken circuits per run. User Manual 8.9 updated, 2 new screenshots. 813 unit, 116 e2e, `pnpm audit` clean.
- Owner's final test found one bug: an unwired closed switch was "cannot be worked out" because the floating-node
  tie (1e-12 S) was too weak beside 1 kS; now 1 S, and the fuzz test rejects any singular matrix from real parts.
- Learned: the real cost in a sparse LU is often bookkeeping, not arithmetic: caching the factor arrays per column
  made it 10× faster. A fuzz test needs its own checks: the first generator never built a solvable circuit, and its
  "invalid" values were outside the input schema, so it tested nothing useful until both were fixed and asserted.
  Leaving floating parts out (instead of refusing the whole circuit) makes a half-drawn circuit useful at once.
- Next: Day 17 — non-linear parts (Newton–Raphson with step limiting; diode, Zener, LED with glow and burn-out
  warning), built on `analyzeSparse` / `factorSparse` reuse.

## Day 15 — DC solver (2026-11-26)
- Built: ADR 011 (accepted; owner delegated the choice) — dense LU with scaled partial pivoting, DC operating point,
  a separate analysis worker, live results shown by default. Core: `factorLu` (singular check names the undetermined
  unknown, never NaN), `solveDc` / `solveCircuitDc` (beginner checks first; plain-word issues for no ground, floating
  parts, source loops, invalid values, singular circuits naming parts, too large, timeout; power-rating warnings).
  22 textbook DC circuits match hand results within 0.1 % (Ohm, dividers, bridges, superposition, Thévenin, Norton,
  ladder, mesh, switch, potentiometer…). Studio: analysis worker with latest-wins requests and a 2 s timeout /
  restart; blue voltage tags on nets, V / I / P in the Inspector, a DC chip with the problem list, red / amber halos,
  Console messages once, View → Show DC results. User Manual 8.9. 780 unit, 115 e2e.
- Owner's final test fixes: results under their own "DC operating point · live" heading (a source showed
  "Voltage" twice); the status bar always follows the current state ("Circuit solved: all problems fixed." /
  "Circuit solved with 1 warning: …"); Console levels match the DC chip (ERROR / WARN); Inspector labels fit.
- Learned: running the solver behind the existing checks keeps almost every failure a friendly message; the forced
  singular-matrix test proved the last safety net. "Latest wins" plus a timeout makes a worker safe for live
  results without freezing anything. Verifying manual-test numbers by running the exact circuits first gave the
  owner a test they can trust. Owner set two new working rules: I choose the best technical option myself, and each
  prompt now does half a Day with a detailed manual test.
- Next: Day 16 — solver robustness (sparse matrix solver, clearer floating-node / short-circuit messages, never NaN).
  Starts a new session (Days 16–20).

## Day 14 — Parts library & inspector (2026-11-26)
- Built: ADR 010 (accepted) — one TypeScript file per part (`packages/core/src/parts/library/`): catalogue entry,
  IEC / ANSI symbol (with artwork per state) and electrical model in one `definePart`, checked by `checkPart`;
  generated index (`pnpm parts`) guarded by a test; registry (`PARTS`, `partFor`, `componentFor`, `symbolFor`…).
  The four existing parts moved unchanged (projects open as before); two new parts prove "1 file": SPST switch and
  potentiometer, with solver tests. Search over names, keywords, categories and typed values ("10k", "4k7", "220R",
  "9V", "2mA" → part with that value). Studio: Parts panel beside Explorer (groups, symbol previews, keyboard,
  recently used, Alt+5), click / Enter / drag-and-drop placing with a live ghost (drop data validated), Add part (A)
  replaces the four temporary buttons; Inspector rows generated from the part's properties (numbers with ranges,
  choices, on/off), several parts of one type edited at once (one undo step); the switch is drawn closed when
  closed. User Manual 8.2 and 8.4 rewritten. 737 unit, 110 e2e.
- Learned: making "1 file" true needed a generated index plus a test, because bundler globbing is not available
  everywhere core runs. Browsers hide drag data until the drop, so the canvas preview needs a side channel while
  the drop itself is still validated as untrusted. Owner review caught two things tests could not: a narrow
  screenshot stretched to page width came out black in the PDF, and the search hint was cut off. CodeQL caught an
  ambiguous regex (`/ohm|r$/`) in the value search.
- Next: Day 15 — DC solver (MNA with LU in a Web Worker for R, V, I and the new switch / potentiometer; 20 textbook
  circuits within 0.1 %). Last Day of this session block.

## Day 13 — Wiring (2026-11-26)
- Built: ADR 009 (accepted) — geometric connectivity like KiCad / Altium / LTspice: a wire END connects to a pin,
  a wire end or the inside of a wire (T-junction, dot); pin-on-pin connects; crossings and a wire merely passing over
  a pin do not; same-name labels join; GND = ground. Project format v3 (`wires`, `labels`, migration). In core:
  wire geometry (`simplifyWire`, `routeL`), `connectivityOf` (union-find, row / column segment index, junction
  dots, connected pins, wire groups → net names; 500 parts + 1 000 wires well under 1 s), rubber-banding inside the
  move / rotate / mirror edits, wire / label hit-testing and box selection, validated `robosim-clipboard`
  (size-limited, strict schemas, new ids, free designators), `addItems`, `rotateLabels`. In the studio: wire tool W
  (L-preview, `/`, corners, ends by itself on pins / wires, Backspace, Enter, Esc), connected pins lose their circle,
  live rubber-band preview while dragging, selectable / movable / deletable wires and labels, Inspector wire net with
  its pins, net label tool L (inline name box, D0 → D1), Ctrl+C / X / V / D through browser copy / paste events (no
  clipboard permission). User Manual 8.6–8.8. 706 unit, 100 e2e (new: 50 parts + 45 wires drag test).
- Learned: e2e caught that Backspace must undo a *click*, not the last stored corner (corners merge when simplified),
  so the tool keeps its own click history. Rubber-banding is simplest as part of the edit itself (one undo step), and
  the drag preview can just run that same edit on a copy once per grid step — no second algorithm. Using the
  browser's copy / paste events instead of the Clipboard API avoids a permission prompt and keeps clipboard reads
  tied to a real user action. Looking at the screenshots moved the name box off the drawing.
- Next: Day 14 — parts library & inspector (component registry: symbol + model + properties; searchable parts
  drawer replacing the temporary palette list; property inspector; adding a part = 1 file).

## Day 12 — Schematic canvas (2026-11-25)
- Built: ADR 008 (accepted) — our own SVG schematic engine instead of React Flow (node-graph model, ISC-licensed d3
  dependencies, brand-new major). Project format v2 (`flip`, migration) and group edits (move / rotate / flip / delete,
  one undo step). In core: viewport maths (mils, 100-mil grid, zoom about the cursor, fit, grid levels), our own
  IEC 60617 and ANSI symbols for R, DC V, DC I and ground with upright, stacked labels, designators (R1, R2…),
  hit-testing, box selection, part factory. In the studio: schematic canvas with dot grid, wheel / middle / Space
  pan, F fit, zoom bar; place tool with ghost (R / X / Y while placing); click, Shift/Ctrl and box select (inside /
  touching), drag by grid steps, arrows, R, X/Y, Delete, Ctrl+A; Inspector part section (value typed like "4k7");
  View → Schematic (IEC / ANSI, mm / inch); symbol gallery in the UI kit. User Manual chapter 8. 645 unit, 91 e2e.
- Learned: a measured "done when" pays off again — the 50-part test showed 68 / 122 frames while dragging and 67 while
  panning; fixed with editor techniques (move a selection layer directly, pan the already-drawn picture with a CSS
  transform and a margin, never re-render the canvas for the status-bar cursor) → 121 / 122 in both, also in Low-end.
  Visual checks in the browser caught what tests did not: labels sharing one line on a rotated source, a selection
  that would not narrow on click, and a tooltip hiding the toolbar's "on" state. React Flow looked like a shortcut
  but would have fought T-junctions, rotation and the breadboard view.
- Next: Day 13 — wiring (orthogonal wires, junction dots, net labels, copy/paste, rubber-band dragging; nets computed
  correctly in tests).

## Day 11 — Circuit model (2026-11-24)
- Built: ADR 007 (accepted) — circuit document → derived netlist; part = definition (pins with ERC types, typed
  properties, designator prefix) + device writing MNA stamps only through `MnaContext`; SI numbers inside, text only
  at input/display; beginner error model; industry conventions (designators, SPICE signs and tolerances, `.model`
  names, E-series, ERC, IEC/ANSI symbols, ISO 80000 display). In `packages/core/src/circuit`: `buildNetlist`
  (union-find, ground = node 0, labels, numbering independent of drawing order), dense `MnaContext`, component
  contract with reference resistor / V / I sources (9 V divider exact, SPICE signs), `parseQuantity` with RKM codes
  ("4k7", "2R2", "4n7") and plain-word range messages, `checkCircuit` (no ground, open pins, floating groups,
  shorted / parallel / looped sources, current-source cutsets, invalid values, duplicate designators). No UI yet.
  583 unit tests (+119).
- Learned: the old RoboSim had no circuit simulator, so the model is new; "4k7" also matches "4 with unit k7", so RKM
  must be tried whenever plain parsing fails; graph checks need two facts per part (`dcPaths`, `voltagePairs`) —
  "all pins joined" is the safe default so a new part never raises a false alarm; a test-only Gaussian solve is
  enough to pin down stamp signs before the real solver exists.
- Next: Day 12 — schematic canvas (React Flow: grid, pan/zoom, place / rotate / flip / delete, multi-select; 50
  parts smoothly).

## Day 10 — Low-end mode & landing page (2026-11-24)
- Built: capability detection in core (memory, cores, WebGL2, software / privacy-hidden graphics) and one
  `performanceProfile` for Low-end mode; Low-end switches itself on with a stated reason; Help → System information.
  Error screens for any page, the studio (projects are safe), each panel (one broken panel stays inside its panel)
  and 404. Landing page v0 with a chart computed by the real kernel at build time. Lighthouse: home 100 / 100 / 100 /
  100; studio 85–88 / 100 / 100 / 100 (owner accepted; performance follow-up in STATUS). User Manual chapters 3, 7.7, 8.
  464 unit tests, 77 e2e.
- Learned: test browsers draw WebGL in software, so they rightly get Low-end mode — tests now start from a stored
  "off"; Brave hides the GPU name and changes the core count — show "hidden by the browser" instead of guessing;
  Lighthouse caught a CSP violation from Zod's `new Function` probe (`jitless`), dim "faint" text and a tablist with
  close buttons inside; measure performance changes A/B on a quiet machine — a "lazy loader" looked clever and made
  the studio slower (74–77 vs 85–88); one shared React context for messages re-rendered the whole studio per message.
- Next: release v0.0.1 to `main` (owner's OK), phase review; then the next session (Days 11–15).

## Day 09 — Simulation kernel (2026-11-24)
- Built: ADR 006. In `@robosim/core`: fixed-step scheduler (1 ms steps, integer step count, real-time factor
  0.1–10×, per-frame step budget with a "behind" signal instead of freezing), typed double-buffered **Signal Bus**
  (model order never changes results), `createSimulation` (models + bus + scheduler) and a spring/driver demo.
  In the web app: Web Worker host with **Comlink 4.4.2** (snapshots at ~30/s, every argument checked, models only
  by id), studio Run/Pause, Step, Stop, speed, status-bar time and steps/s, live values on the canvas, shortcuts.
  User Manual §7.6. 436 unit tests, 70 e2e.
- Learned: the "done when" check works — 1005 steps/s with 121 of 122 frames kept on the main thread; but timing
  tests are meaningless with 4 parallel browsers on one CPU (17 frames), so they run in their own Playwright
  project, alone and after the rest, against an idle baseline; send display-rate snapshots, never per-step
  messages; keep fast-changing state out of React's main tree (external store). Repeating the jank test found
  real jank (41–88 of 122 frames): 30 text updates per second in the status bar made the browser lay out the
  whole page — fixed with CSS containment and 10 Hz text readouts (state changes still instant): now 120–121.
  Also fixed: "New project" clicked while saved projects were still opening was lost (now waits).
- Next: Day 10 — Low-end mode & v0.0.1 (capability detection, error boundary, landing page, Vercel deploy,
  phase review); last Day of this session block.

## Day 08 — Persistence & sharing (2026-11-23)
- Built: ADR 005; **Dexie 4.4.7**, **fflate 0.8.3**, fake-indexeddb (dev) — audit 0. Browser project database
  (validated reads, recent list, open tabs); autosave 1 s after an edit, same tabs back after a reload;
  `.rsim` files (zip: manifest + project) with File → Export / Import; share links with the project packed in
  the URL fragment; Recent projects window (open, delete with confirm, Alt+O). Imports and shared links always
  open as a copy with a new id. User Manual §7.5. 345 unit tests, 66 e2e.
- Learned: an IndexedDB write started while the page closes never finishes — unsaved edits are also written
  synchronously to localStorage on `pagehide` and put back on load; never trust sizes written inside a zip —
  count the real inflated bytes (tested with 30 MB and 5 MB bombs); fflate < 0.8.3 could loop forever on a crafted
  ZIP64; lists built from the database must save pending edits first; a modal dialog hides the page from
  assistive tech (and from role-based tests).
- Next: Day 09 — Simulation kernel (fixed-step scheduler, Web Worker host, signal bus).

## Day 07 — Project model & undo/redo (2026-11-23)
- Built: ADR 004; **Zod 4.6.7**, **Zustand 5.1.0**, **Immer 11.2.10** in `@robosim/core` (MIT, audit 0). Versioned
  project format v1 with a strict schema (size, count, range and key limits) and a migration runner that refuses
  newer versions. Patch-based undo/redo (`history.ts`, 200 steps, no snapshots) and a vanilla Zustand project store
  with validated, named edits. Acceptance test: 100 random edits undo back to the initial project (5 seeds). Studio:
  one store per project tab, project name in the Inspector, Edit → Undo/Redo, Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z.
  User Manual §7.4. 281 unit tests, 56 e2e.
- Learned: Zod 4 silently drops `__proto__` keys from records (safe, now tested); random-edit tests must count
  recorded edits, not attempts (no-op edits are not history); in a text box Ctrl+Z belongs to the text box;
  `next dev` writes an `apps/web/AGENTS.md` file (left uncommitted).
- Next: Day 08 — saving and opening projects.

## Day 06 — Studio workspace shell (2026-11-23)
- Built: `/studio` workspace (ADR 003) on **Dockview 8.9.1** (MIT) in our own Signal style — dock, split,
  tab, float, maximize; popout off. Layout saved in `localStorage`, validated in `@robosim/core` before
  restore (default layout + a status-bar warning on any problem), Reset layout. Top bar with File / Edit /
  View / Help menus, disabled run controls and theme switch; project tabs (max 12); status bar (state,
  messages, canvas X/Y, Low-end mode, version) and a Console log. Command registry + fuzzy search and our
  own Ctrl+K palette; shortcut registry with a conflict / browser-reserved check and a Keyboard shortcuts
  window. User Manual chapter 7 with 6 screenshots. 191 unit tests, 50 e2e, audit 0.
- Learned: `dockview` has no React bindings (`dockview-react` does); Dockview's `initialWidth` is only a
  hint — set sizes explicitly, and again after the first layout pass; subscriptions belong in effects, not
  `onReady`, to survive Strict Mode; many Ctrl shortcuts belong to the browser, so the studio uses Alt;
  Turbopack can miss CSS edits in `packages/ui` — restart the dev server.
- Next: Day 07 — Project model & undo/redo (Zod schema with migrations, Zustand + Immer store,
  command-pattern undo/redo).

## Day 05 — Design system (2026-11-22)
- Built: "Signal" design language (ADR 002) — tokens, IBM Plex fonts, dark/light/system themes with a
  switcher, blueprint grid and glow; final "Kinematic Frame" logo + favicon (4 design rounds); 12 own
  robotics icons; controls (buttons, inputs, select, switch, slider, tabs, tooltip, badge, kbd) and an
  engineering NumberField (`parseSI`/`formatSI` in core); Panel, Toolbar, Inspector; live UI kit at
  `/ui-kit`; User Manual chapters with auto-captured screenshots. **Security baseline:** 34 known
  vulnerabilities (5 critical, mostly Next.js 16.2.6) → 0; SHA-pinned actions, CodeQL, Dependabot,
  audit gate, security headers with an e2e guard, 3-day release-age guard, SECURITY.md, GitHub
  security settings.
- Learned: copying RoboSim's versions brought its vulnerabilities — audit first, security beats parity;
  a logo must be unmistakable at a glance and different from RoboSim's arm; shadcn 4.7 output needs
  restyling and import fixes; shell-escaped regexes lose backslashes — edit files directly; CodeQL caught a
  ReDoS in our own SI-unit regex (ambiguous `s*`/digit groups) — fixed with an unambiguous pattern, a
  64-character cap and a regression test.
- Next: Day 06 — Studio workspace shell (Dockview docking, top bar, tabs, status bar, command palette),
  in a **new session** (Days 06–10).

## Day 04 — CI/CD & quality gates (2026-11-21)
- Built: Vitest unit tests; Playwright browser smoke tests; GitHub Actions CI (format, lint, typecheck,
  unit tests, build + e2e on the production build); Conventional Commits PR-title check; PR template;
  Changesets (fixed `@robosim/*` versions); Vercel project with a preview URL on every PR and
  production = `main` only (robosim-studio-lemon.vercel.app); branch protection on `develop` and `main`.
- Learned: pushing workflow files needs the `workflow` scope on the GitHub CLI token; things installed
  outside the repo (Playwright browsers) must be installed from the owner's own terminal; `pnpm add`
  crashes a running dev server, so stop it first; the new title check immediately caught our own PR title.
- Next: Day 05 — Design system (our own tokens, theme, icons, logo, panel/toolbar components).

## Day 03 — Monorepo scaffold (2026-11-21)
- Built: pnpm + Turborepo monorepo; `apps/web` (Next.js 16.2, React 19.2, strict TS, port 3100);
  `packages/core` (framework-free, lists the 10 labs) and `packages/ui` (shadcn Button, `cn`, theme CSS);
  Tailwind 4 + shadcn/ui (monorepo setup); one ESLint 9 config (no `any`, core can't import React) +
  Prettier with Tailwind class sorting; User Manual source + `pnpm manual` → PDF with screenshots.
- Learned: background installs on a slow connection can crash a running dev server (restart it after);
  shadcn 4.7 suggests a 0.x `cn` package — we kept clsx + tailwind-merge; a fixed-height flex cover
  breaks Chrome PDF printing — normal flow + `break-after: page` is reliable.
- Next: Day 04 — CI/CD & quality gates (GitHub Actions, Vitest, Playwright smoke, Vercel previews).

## Day 02 — Product spec (2026-11-21)
- Built: `docs/PRD.md` (vision, problem, principles, 4 personas, the 10 labs, boards and platforms,
  non-goals, success metrics, constraints, risks, open questions); ADR 001 fixing the 10 labs.
- Changed the plan (owner requests): new **Gesture Control Lab** (P9, Days 146–155): webcam hand/body
  tracking moves simulated and real robots in real time. Plan is now 190 Days / 13 phases, v1.0 ≈
  2027-07-27. Target = desktops/laptops only, 8 GB RAM. Budget: free tiers while developing, up to
  ~3,000 BDT/month if truly needed.
- Learned: decide what counts as a "lab" by subject + engine + workspace, not by board; that settled
  Control vs Power and made Gesture Control a lab of its own.
- Next: Day 03 — Monorepo scaffold (pnpm + Turborepo + Next.js 16).

## Day 01 — RoboSim audit (2026-11-20)
- Built: repo bootstrap (`main`, `develop`, MIT license, CLAUDE.md, docs); `docs/MIGRATION.md` with a
  Reuse / Refactor / Drop decision for every RoboSim file (math, UI, routes, auth/database, tutorials,
  config) plus a port schedule.
- Learned: the RoboSim math has real bugs (IK mixes radians and degrees, SCARA prismatic joints scaled
  by π/180, quiz answer key comes from the browser). These get fixed while porting (Days 113–128), with
  tests. Paid tiers are dropped: Studio is free. The old RoboSim stays unchanged (owner decision);
  its issues are listed in RoboSim's local `IMPROVEMENTS.md`.
- Next: Day 02 — Product spec (`docs/PRD.md`).
