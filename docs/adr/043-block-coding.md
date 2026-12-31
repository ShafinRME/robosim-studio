# ADR 043 — Block coding: Blockly on the screen, blocks and C++ in core

- Status: accepted (Day 48, 2026-12-31)
- Deciders: Claude (technical design, under the owner's industry-standard rule); owner (review)
- Builds on: ADR 031 (compile service), ADR 032 (Code panel, sketches in the project), ADR 042 (two programs)

## Context
Day 48: "Blockly mode that generates Arduino C++ (for school students)", done when blocks become code that
runs. PRD: guided first steps, for beginners and for 8 GB laptops.

## Decision

### 1. Blockly 13.5.1, only as the editor
Apache-2.0, by Google, now kept by the Raspberry Pi Foundation. Written from scratch, dragging, snapping,
keyboard use and screen readers would take months.

- It is large (204 kB compressed, 741 kB unpacked), so it is a part of its own that comes when somebody opens the
  Blocks view. The studio starts without it (a browser test checks that).
- It loads pictures from its makers' server by default. Ours are served by the studio (`public/blockly`);
  the security header stays as it is, no `eval`, nothing from outside.
- It asks for `jsdom` (28 packages) for use without a browser. We mark that as optional and do not install it.
- Its own C++ does not exist, and its JavaScript generators are not used.

### 2. Our own blocks
32 blocks in seven groups: Control, Pins, Servo & sound, Logic, Numbers, Variables, Serial. Their words are plain ("switch pin 13
on", "wait 0.5 seconds"), their shapes tell what fits where. They are data in core (`blocks/definitions.ts`), in
Blockly's own form, so the editor, the check of project files and the generator cannot drift apart.

One block holds the program: *when the board starts* and *then again and again* (`setup` and `loop`). It is there
from the beginning and cannot be deleted, so nobody has to know that a program needs both. A block that hangs
on nothing is drawn as switched off and makes no code.

Pin menus show the pins of the board, by use: PWM pins for "dim", analog ones for "reading". On a Pico they
are called GP15 and so on.

### 3. Kept in the project (format 12)
A sketch may carry `blocks`. Its one file is always what they say in C++, written in the same step, so everything
else (compile, cache, upload, share link, "edited since the upload") works as for a typed sketch.

A project file is not trusted: every block, field, connection and variable is checked against the definitions,
with limits on their number and depth. A pin or a number can therefore never carry code into the sketch.

The way is one way: typed C++ does not become blocks. *Edit as C++* takes the blocks away and leaves the text;
until then the text cannot be typed in. Each change is one step of the project's own Undo, so blocks, wires and
parts have one history.

### 4. The C++
Written to be read by a student, and like the sketches in Arduino's books: `digitalWrite(13, HIGH);`,
`delay(500);`. `pinMode` and `Serial.begin` are written for the pins and the port in use. Where C++ would surprise,
the code is written so that it does not:

- 5 ÷ 2 is 2.5: `5 / 2.0`.
- 300 × 200 does not overflow the 16-bit `int` of an Arduino: `300L * 200`. The generator knows how large every
  part can get and changes to `long` only where it must.
- A variable is a `long`, or a `float` as soon as anything puts a decimal number in it, also by way of another
  variable.
- Any name may be given to a variable. One that C++ or Arduino has already taken, or that has other letters, gets a
  safe one, with the real name beside it.

A servo block brings the library along and sets its pulses to 544–2400 µs, so that it turns the same on every
board (a Pico's own library would send 1000–2000). A button block switches the pin's pull-up on.

The generator also says which block each line comes from (§7).

### 5. In the Code panel
A switch **Blocks | C++** for every board (on a Pico also Python). Beside the blocks stands the C++ they make,
where there is room for both. On a typed sketch, *Blocks* says that it cannot be converted and offers a new
program, which Undo takes back.

### 6. Tests
The generator in unit tests; every block compiled by the real compiler and run on the emulated Uno and Pico in
CI, with its results checked; the editor in browser tests.

### 7. Help on the block
- **Hints before compiling** (`blocks/hints.ts`): a pin the board does not have or that cannot do this, a pin both
  switched and read, pins 0 and 1 beside Serial, and dimming a pin whose timer a servo or a sound needs. That
  last one is real: in CI, pin 9 of the Uno stayed dark beside a servo.
  The sign is bright at all times (Blockly fades it) and the words stand under the blocks as well: in the owner's
  test the faded sign alone was not found.
- **Compile errors** stand on the block their line comes from; the Problems list leads to it.
- Undo first saves a change that is still on its way into the project. Before, Ctrl+Z at once after a change took
  back the one before it (typed sketches had the same fault).

### 8. Examples
Four in the gallery, with the circuits and built-in programs of Arduino examples: Run works at once, without
the compile service, and Upload puts the blocks on the board. CI compiles all four for the Uno and the Pico.

## Not yet
- Blocks for the displays, for `attachInterrupt` and for own functions.
- Blocks to MicroPython on the Pico.
- Bangla words on the blocks (with the studio's translation).
