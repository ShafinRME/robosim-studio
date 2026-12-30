# ADR 041 — Raspberry Pi Pico with MicroPython

- Status: proposed (Day 46, half 1); accepted with the owner's final test
- Deciders: Claude (technical design, under the owner's industry-standard rule); owner (review)
- Builds on: ADR 028 (board files, pin model), ADR 029 (co-simulation), ADR 033 (serial), ADR 035 (ADC),
  ADR 039 (boards), ADR 040 (logic analyzer)

## Context
Day 46: "rp2040js + MicroPython firmware: REPL, file editor, machine.Pin / PWM / ADC", done when a
MicroPython blink runs **with no server**. The Arduino boards need the compile service for a person's own
program; Python needs no compiler, only an interpreter on the chip.

### Findings (Step 1, 2026-12-30, the owner's i7-8550U laptop)
- rp2040js 1.4.4: MIT, no dependencies, audit clean. It emulates one core, USB, timers, PWM, ADC and PIO; it
  brings no boot ROM and does not write the flash.
- MicroPython 1.29.0 (official `RPI_PICO` release, 681 KB): MIT, with BSD-3 / BSD-1 / MIT libraries.
- Raspberry Pi's boot ROM is BSD-3 **except its two floating-point files**, which carry a licence of their own.
- Speed: a sleeping program costs next to nothing (Blink ≈ 70–100× real time without the circuit). A loop
  that never sleeps keeps the 125 MHz chip busy: rp2040js reached ≈ 0.1× real time.

## Decision

### 1. The firmware is the official file, served by the studio
`apps/web/public/firmware/`, unchanged, with its licences (`LICENSES.txt`). The studio fetches it when a
circuit with a Pico first runs, checks its SHA-256, and hands it to the simulation worker. Nothing is
compiled and no other server is asked (browser test). The name carries the version, so browsers keep it.

### 2. Our own boot ROM (`mcu/rp2040/bootrom.ts`)
Firmware reaches the ROM only through the tables the RP2040 datasheet documents (§2.8.3). Our ROM has
those tables; each routine is `BKPT #n; BX LR`, and the emulator's breakpoint hook does the work in
TypeScript: bits, memory, single-precision arithmetic, and erasing and writing the flash, each taking about
the datasheet's cycles. So no unclear licence enters the repository, floating point is quicker than
emulating it, and **files a program writes are really kept** until Stop. Left out: BOOTSEL (USB drive),
double precision, debugger entries.

### 3. A faster processor loop (`thumb.ts`) and clock (`clock.ts`)
The common Thumb instructions run through one table and a `switch` on rp2040js's own registers and
memories; everything rare, and every access outside flash and RAM, stays rp2040js's. **≈ 3.4× faster**
(0.12× → 0.40× real time in the same run, on a loaded laptop). A test runs both side by side over tens of
thousands of random instructions: registers, flags, memory and cycles agree. Two differences are
deliberate, both from ARM's manual: PUSH counts the link register, STM always moves its base register.
The clock is read from the cycle counter instead of being moved after every instruction.
A program that jumps to where no program is stops, as the real chip locks up.

### 4. `main.py` lies on the board's own disk
MicroPython keeps files in a littlefs file system in the flash. `littlefs.ts` writes a fresh one with
the project's files, so MicroPython finds and runs `main.py` at power-on as on a real board, and
`os.listdir()`, `open()` and tracebacks (`File "main.py", line 4`) work by themselves. Stop throws the disk
away: each Run starts from the project's files. *Reset board* keeps it, as the real button does.
Built-in programs: *Blink* and *Button*, our own text.

### 5. The board in the circuit
- One board file and one part (`mcu-board.ts`, shared with the Arduinos). 26 GPIO on the header, power pins;
  `GP25` is a chip pin without a header pin (`header: false`): the LED on the board, drawn lit.
- Electrical profile RP2040 at 3.3 V: 40 Ω driver (typical, 4 mA setting), 60 kΩ pull-up and **pull-down**
  (a new pin mode), thresholds 0.8 / 2.0 V guaranteed. No per-pin maximum is given by the datasheet; the
  50 mA sum is, and it is what the error speaks of. Pins are not 5 V tolerant: VBUS on a pin is an error.
- On the breadboard: 40 pins, two rows 700 mil apart, eight of them GND.
- The studio's serial port to it is the chip's USB: no baud rate, so none that can be wrong.

### 6. The prompt in the Serial Monitor
- The simulated computer has the USB port open from the start. rp2040js sends a device no start-of-frame,
  which MicroPython waits for before it sends its first text, so the chip gets one every millisecond; the port
  is greeted anew after each soft reboot. All a program prints arrives, from its first line on.
- The log understands the few terminal commands MicroPython's line editor uses (backspace, erase, cursor);
  everything else stays text. The box sends a line with Enter; in a block it fits the indentation to what
  MicroPython has already typed, and an empty line ends the block. Ctrl+C and Ctrl+D are buttons and keys.
- Two repairs found on the way: an output pin reads back its own level (`led.value(not led.value())`), and
  the second core answers a soft reboot although no program can run on it.

### 7. Python files
- They are kept where sketches are (`project.sketches`, main file `main.py`, only `.py` beside it); project
  format 10. **Upload** needs no compiler: the board is set to *Python files* and a running circuit restarts.
- A traceback in the output becomes a Console error with a link, a mark in the editor and a Problems entry, at
  the innermost line of the person's own files, against the text that was running.
- Editor: `@codemirror/lang-python` 6.2.1 (MIT), in the Code panel's own chunk.

### 8. PWM and ADC
The Inspector uses MicroPython's words and ranges (`duty_u16`, `read_u16`: 12 bits stretched to 16). The ADC
compares with ADC_VREF and samples the circuit at the conversion, as on the Arduinos (ADR 035).

### 9. Not yet
Its I2C, SPI and UART pins reach no virtual device, so an OLED on a Pico stays dark (after Day 46; the Arduino
core on Day 47 needs the same). `_thread` needs the second core, which rp2040js does not have. The
drive strength is fixed at 4 mA.

### 10. PRD question Q1 (Pico 2, Uno R4)
Not in v1.0: neither of our emulator packages covers the RP2350 or the Renesas RA4M1. To be looked at again after
the release.

## Consequences
- Python on a microcontroller works offline and on the free tier, with nothing to compile.
- A program without any `sleep` runs below real time; its own clock stays exact. Our examples sleep.
