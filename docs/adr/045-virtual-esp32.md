# ADR 045 — Virtual ESP32: sketches compiled to WebAssembly, paused with Asyncify

- Status: accepted (Day 51, owner's review 2027-01-01)
- Deciders: Claude (technical design, under the owner's industry-standard and security-first rules); owner (review)
- Builds on: ADR 028 (the chip leads, the circuit follows), ADR 031 (compile service), ADR 044 (golden traces)
- Function list and days: `docs/esp32-api.md`

## Context
There is no open emulator we could use for the ESP32's Xtensa processor, so PRD 5.3 chose the level of the
Arduino functions: the sketch is compiled to WebAssembly against our own core, and the core talks to a simulated
ESP32. The plan named Emscripten. The Phase 2 review asked to measure it first: the service runs on Render's free
plan (0.1 CPU, 512 MB).

### Measurements (2027-01-01, i7-8550U, Docker; "0.1 CPU" = `--cpus=0.1`, 512 MB)
| Hello-world sketch | Toolchain on disk | 0.1 CPU | Peak memory |
|---|---|---|---|
| Emscripten 7.0.5, `emcc` with Asyncify (1 run) | 1.68 GB (`/emsdk`) | 27.1 s | 402 MB |
| clang from wasi-sdk 35 + `wasm-opt`, through arduino-cli (3 runs) | 241 MB | 15.9–17.1 s | 94 MB |
| **the same, library scan without the C++ headers** (3 runs) | 241 MB | **7.2–8.3 s** | **90 MB** |

- For comparison, an Uno sketch takes 7.1–7.7 s on the same laptop and limits (ADR 031), and 2.0 s on Render.
  The ESP32 has not been measured on Render itself yet (Day 52).
- Without the precompiled `Arduino.h` the sketch alone costs 12.6 s, with it 0.9 s.
- A sketch with `<map>` and `<vector>` takes 20–22 s. A wider precompiled header did not help.

| In the browser (fastest of 3) | Chromium 158 | WebKit 27.2 |
|---|---|---|
| Hello world, 3 s of sketch time | 35 ms (one run) | 6 ms (one run) |
| Heavy computing, no time check | 384 ms | 223 ms |
| The same with the time check (§3), Asyncify | 1 484 ms | 1 697 ms |
| The same with the time check, JSPI | 1 103 ms | 506 ms |
| Longest time without giving control back, with the time check | 2.8 ms | 3 ms |

Firefox was **not** measured: Playwright's Firefox does not start on this laptop (known since Day 31). CI runs it
in the second half of Day 51.

## Decision

### 1. Toolchain: clang and `wasm-opt`, not Emscripten
- **wasi-sdk** (clang, linker, C and C++ library) and **Binaryen** (`wasm-opt`), pinned versions checked by
  SHA-256, trimmed to what is used. Same compiler family as Emscripten, a third of the memory, no Python.
- **arduino-cli stays in front**, with our own small platform (`boards.txt`, `platform.txt`). Prototypes, libraries,
  the core cache, the limits and the error messages (`bad.ino:2:23: error: expected ';' after expression`) work as
  they do for the other boards. **One service, one image, the free plan.**
- Emscripten would also send generated JavaScript, which the studio would have to execute. We only ever receive a
  WebAssembly module; the JavaScript around it is ours and is in the repository.

### 2. Licences
Espressif's core is LGPL-2.1: not used and not copied; ours is written from the documented functions and is MIT.
wasi-sdk and Binaryen are Apache-2.0 (LLVM with its exception), so no LGPL code is in the result. `ESP32Servo` and
other libraries are checked on their own Day.

### 3. How a sketch pauses
- **Asyncify, everywhere.** `delay()` must stop C++ code in the middle and go on later. `wasm-opt` rewrites the
  module so that it can save its stack and return. This is plain WebAssembly and needs no special browser support.
- **Not JSPI.** It is faster, but caniuse lists no released Firefox or Safari with it (Playwright's WebKit 27.2
  already has it). More important: JSPI answers through promises, and our simulation advances chip and circuit in
  one synchronous step (ADR 028 §3). Two ways to pause would also mean testing everything twice. Look again when
  all supported browsers have it and speed is a problem.
- **The time check.** `while (!ready) { }` never calls a function and would freeze the worker. clang inserts a
  counter at every branch (`-fsanitize-coverage=edge,trace-pc,no-prune`; without `no-prune` simple loops are left
  out, found in the spike). After 100 000 branches the sketch gives control back.
- **Two tasks** with their own stacks took turns correctly in the spike, so FreeRTOS tasks (Day 58) fit this design.

### 4. Time, and how accurate it is
- The simulated ESP32 has its own clock. `delay(1000)` is 1 000 000 µs exactly; computing costs **25 ns per
  branch counted** (about 6 cycles at 240 MHz). That number is an estimate: it was not compared with a real board.
- So it is accurate in **functions, not cycles**. The order of events, delays, PWM and timers can be relied on; the
  duration of a calculation cannot. The studio and the manual say so wherever an ESP32 is used.
- PWM, tones and timers come from the simulated hardware with exact times, not from counted code.
- The same program gives the same run each time. **Golden traces** for the ESP32 allow **100 µs** at each change
  (AVR: 20 µs), since a new compiler version may change the number of branches. To be confirmed on the first
  recorded traces.
- The heavy test needed 3.6 s of ESP32 time and 1.5–1.7 s of laptop time. A laptop 2.5 times slower would just
  about keep up; if it falls behind, the status bar shows it, as for the other boards.

### 5. Security
A sketch can come from a stranger through a share link, and now its compiled code runs in the visitor's browser.
1. **A module can do nothing by itself.** It only reaches the functions we hand it. Before a module starts, its
   imports are compared with a fixed list (ours, plus the few C library stubs, which do nothing); any other name is refused.
2. **No way out:** none of these functions gives access to the network, the page, storage or files. Virtual Wi-Fi
   (Day 60) stays inside the simulation; anything that leaves it needs its own review.
3. **Every pointer and length** from the module is checked against its memory before use.
4. **Limits:** module size, a maximum memory fixed at link time and checked again, amount of serial text.
5. **Stop always works.** The module runs in the simulation worker, never in the page. The time check gives control
   back; if a module does not, the worker is ended (tried: the page stays alive).
6. **The stack is checked in software,** at the start of every function and at every branch, as a real ESP32
   checks its own. CI showed why: in Chromium's headless shell on Linux (a test tool) a memory fault of a WebAssembly
   module ends the whole tab. The full Chromium on Linux and every other browser tested report it as an error.
   A wrong pointer still relies on the browser; a unit test covers it.
7. **The security header does not change:** `wasm-unsafe-eval` has been allowed since the SPICE work, and no
   generated JavaScript is executed.
8. **In the compile service** clang runs under the same limits and source checks as the other compilers. The source
   check is reviewed for clang's own extensions on Day 52, before the board is switched on.

## Consequences
- No extra cost and no second service. The image grows by about 0.25 GB (1.73 GB today).
- Libraries that use AVR registers do not compile for the ESP32, as on a real one.
- Sketches that use registers or ESP-IDF drivers do not work (list in `docs/esp32-api.md`).
- The time check makes heavy computing about 4 times slower in Chromium and 8 times in WebKit. Accepted: without it
  a beginner's endless loop freezes the board, and it is also our clock for computing.

## In the service (Day 52)
- **Three things make it quick** on 0.1 CPU: `Arduino.h` compiled once at image build; the library scan sees empty
  stand-ins for the C++ library's headers; `wasm-opt` runs only the pass that lets a sketch wait. Its optimizing
  passes took 3–7 s (full CPU) and made no sketch faster. clang's `-O2` costs no more than `-O1`, and heavy computing
  runs in 1.5 s instead of 3.4 s.
- Measured on the laptop at 0.1 CPU, 512 MB: **Blink 5.8–6.2 s** (an Uno Blink 6.1 s in the same image), a sketch with
  Serial input 14.6 s, one with `String`, `map` and `vector` everywhere 34 s. Peak 109 MB. Render: not measured yet.
- **The answer** of `POST /compile` for `esp32-devkit` has `wasm` (base64) instead of `hex`, and no memory use: what a
  real ESP32 would need cannot be read from a WebAssembly module.
- **The modules import nothing but our own functions.** What the C library would ask an operating system for is
  answered in the core (`printf` goes to the serial port), so the list of allowed names is one list.
- **Hostile sketches** were tried against the service: a macro bomb, an endless `constexpr`, a 2 MB table, one function of
  5 600 statements. Each ends with a plain sentence within the limits; the server stays up.
- **Source guard:** clang's own extensions are refused (`#pragma clang module`, `__debug`, `include_instead`, a path in
  `__has_embed`). Found on the way, for every board: a raw string (`R"(" /* )"`) or a number like `1'0` could hide a
  forbidden `#include` from the guard. Every file is now read both ways, as C and as C++.

## Rejected
| Option | Why |
|---|---|
| Emscripten | 402 MB of the 512 MB, 27 s, generated JavaScript |
| JSPI, or both | promises do not fit the synchronous simulation; not in every browser |
| `Atomics.wait` in the worker | needs cross-origin isolation (ADR 028 §3 already refused it) |
| The compiler in the browser | a large download for every visitor; no gain while the service is enough |
| Emulating the real chip | the research of Day 69 |

## Open, with their Day
- Time on Render, warm and after sleep: after Day 52 is merged.
- Firefox: in CI, with the same three tests as the other browsers (`apps/web/e2e/esp32.spec.ts`).

## Where it is
| Part | Place |
|---|---|
| Our ESP32 core as a platform for arduino-cli, and the test sketches | `apps/compile/esp32`, sketches compiled by `pnpm esp32:build` (with the service's image) |
| Check of a module, simulated ESP32 | `packages/core/src/mcu/esp32` |
| Worker and its watchdog (ended after 3 missed checks, 1 s apart) | `apps/web/src/sim/esp32-*.ts` |
| Test page, linked from nowhere | `/esp32-preview` |

The compiled test sketches (2–190 KB) are in the repository, unlike the programs for the Arduino boards: they
hold our own core and C library code under permissive licences (`apps/web/public/esp32/LICENSES.txt`).
Until Day 53 the ESP32 runs in a worker of its own; with its pins it moves to the simulation worker.
