# ADR 033 — Serial: the chip's USART, Serial Monitor and Serial Plotter

- Status: accepted (Day 38)
- Deciders: Claude (design, under the owner's industry-standard rules); owner (review)
- Builds on: ADR 028 (MCU architecture), ADR 029 (avr8js chip, worker), ADR 032 (Code panel)

## Context
Sketches talk to people through `Serial`: `Serial.println(value)` to the Arduino IDE's Serial
Monitor, numbers to its Serial Plotter, and lines typed back for `Serial.read()`. Day 38 brings
both tools into the studio. Done when `Serial.println` and the plotter work.

## Decision

### 1. The chip's serial port (avr8js `AVRUSART`)
USART0 of the ATmega328P is avr8js's `AVRUSART`, created with the CPU, timers and ports and again
at every reset. It reads the baud rate from UBRR0 and U2X0 as the chip does (`Serial.begin(9600)`
→ UBRR 207, U2X → **9615 baud**, as on a real Uno) and paces received bytes one character time
(10 bit times) apart.
- **Out**: every byte the program writes to UDR0 while the transmitter is on is kept with the
  cycle it was written at. At most 65 536 bytes wait between two takes; older ones are dropped and
  counted (a sketch printing in a tight loop must never fill the worker's memory).
- **In**: typed bytes wait in a queue (at most 4 096) and are fed one at a time; the next is fed
  from the receiver's own "byte complete" callback, so nothing is checked per instruction and the
  emulator does not get slower. Bytes typed while the program does not receive (no
  `Serial.begin`) are refused, as nothing on a real board would read them.
- **Pins**: while the transmitter is on it owns D1 (TX), which idles HIGH; while the receiver is on,
  D0 (RX) is an input whatever `pinMode` says (its pull-up still follows PORTD0) — datasheet
  §20.3 / §20.6. The bits on the TX line are not drawn on the circuit (an LED on D1 would flicker
  for microseconds per byte): D1 is HIGH while the port is on.
- **Reset**: the board's reset starts a new USART with nothing waiting to be read.

### 2. Worker → studio
The co-simulation takes each board's bytes with their chip time (`takeSerial`), the worker adds
them to its next snapshot (≈ 30 a second) with every port's baud rate, and the studio's serial store
appends them to one log per project and board. Only the snapshot stream takes them, so every byte
arrives once. Typed text goes the other way through `writeSerial(part, text)` (validated in the
worker: a board id, at most 1 024 characters, sent as UTF-8), which answers how many bytes the
program's port took.

The log (`serial-log.ts`) turns bytes into what the Arduino IDE's monitor shows: UTF-8 decoded
across chunks, `\r\n` lines with the chip time of their first byte, control characters as their
Unicode pictures (never interpreted, never HTML), at most 2 000 lines of 2 000 characters. A
monitor set to another baud rate than the sketch (more than 3 % apart; 9600 vs 9615 is 0.16 %)
reads garbage, as a real one does: the bytes are scrambled the same way each time, and the panel
says which rate to choose. Logs stay when the circuit stops or restarts, until cleared.

### 3. Serial Monitor
A panel beside the Console (Alt+9), like the Arduino IDE 2's monitor: one board at a time (a choice
with several), what the sketch prints as one text node (never HTML), optional timestamps (the
sketch's own time, `mm:ss.mmm →`), autoscroll, Clear, and the baud rate (300–250 000, as the IDE
offers). The status says what the sketch did: *Not running*, *Serial is off: the sketch has not
called Serial.begin()*, or *Serial.begin(9600) · sending and receiving* (9615 shown as 9600). A
send box with the IDE's line endings (none / NL / CR / both, NL by default) and ↑ / ↓ for earlier
messages; when nothing could be sent the panel says why (not running, sketch not reading). The
first bytes of a run put one line in the Console saying where the text is.

### 4. Serial echo (built-in) and example 9
A third built-in program, *Serial echo*: `Serial.begin(9600)`, a greeting, then every received
character straight back — our own assembly, with the Arduino sketch that does the same
(`SerialEcho.ino`), so the example *Arduino: Serial Monitor* (beginner, 9) works offline. Its check:
after `Serial.begin`, TX (D1) idles at 5 V.
