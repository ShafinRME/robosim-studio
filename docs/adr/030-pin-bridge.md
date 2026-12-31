# ADR 030 — Pin bridge: the ATmega328P pin in the circuit, inputs read back, edge fast path, pin warnings

- Status: accepted (Day 35)
- Deciders: Claude (technical design, under the owner's industry-standard rule); owner (review)
- Builds on: ADR 028 §2 (pin model), §3 (co-simulation timing), ADR 029 (chip runner, Uno part),
  ADR 014 (transient engine), ADR 017 (live values)

## Context
Day 34 drove the Uno's pins linearly (25 Ω) and never read the circuit back. Day 35 makes the
pins behave as ADR 028 §2 describes and makes `digitalRead` work: done when the Button + LED
example works. ADR 028 also left two costs open: ≈ 20 engine steps per resistive pin edge, and no
warnings when a sketch overloads a pin.

## Decision

### 1. The pin in the circuit (`parts/library/arduino-uno.ts`)
Every I/O pin is one nonlinear element between the pin and the board's GND, re-stamped by Newton
in every iteration (`stampNonlinear`, the companion `I ≈ i + slope·(v − v0)`):
- **Output:** the saturating driver `I = I_sc·tanh(ΔV / (R·I_sc))`, R = 25 Ω, I_sc = 100 mA
  (`driveCurrentSlope`). A 220 Ω LED gets 12.64 mA at 4.682 V (was 4.684 V linear); a short to GND
  95–100 mA, not 200 mA.
- **INPUT_PULLUP:** 35 kΩ to 5 V (linear). **Input:** 1 GΩ leak.
- **Clamp diodes, in every mode:** a junction with 20 Ω series resistance (the Lambert-W form of
  ADR 013, so Newton converges from any guess), scaled to 1 mA at 0.6 V beyond the rail
  (`clampBranch`). The upper diode's reverse leakage at 0 V is taken out, so a pin between the
  rails draws exactly nothing: before that, an unwired input showed ≈ 50 mV.
- Power pins (5V, 3V3, IOREF, RESET, AREF, VIN) stay linear Norton sources, as on Day 34.

### 2. Inputs read back (`mcu/cosim.ts`)
Before every input quantum (1 ms) each board reads its input pins from the solution
(`TransientRun.pinVoltages`, no full sample) relative to its GND, through the typical Schmitt
trigger (2.6 V rising, 2.2 V falling, `readPin`), and hands a level to avr8js only when it changes.
The level the chip holds is kept while a pin is an output (it is right when the pin turns back)
and cleared on a board reset (a fresh chip reads every pin low). A button reaches `digitalRead`
within one quantum, which is far below any human or contact-bounce time.

### 3. Edge fast path (`circuit/transient.ts`)
When no part stores energy or depends on time (no state slots, no `stampTransient`, `accept` or
breakpoints: resistors, diodes, LEDs, switches, a board's pins), the solution at any time is the
one the present inputs give. A live change already solves it at once (ADR 017); advancing time
then needs no solve at all. Measured on the Button circuit: ≈ 34 steps per edge and one per
quantum before, one Newton solve per edge and none per quantum after. A trace records the new
value at the moment of the change, so an oscilloscope still shows a vertical edge. If a live
change cannot be solved, the next advance takes ordinary time steps. Circuits with a capacitor,
coil, motor or source keep the adaptive stepping unchanged.

### 4. Pin warnings (`mcu/pin-warnings.ts`)
Checked after every applied pin change and at the end of every quantum, each reported once per run
(at most 32), in plain words with the values:
- pin current over 20 mA (warning) / over 40 mA (error: "a real ATmega328P would be damaged");
- port-group sums over 100 mA and all pins over 200 mA (datasheet §28.2 notes);
- clamp-diode current over 1 mA (AN AVR182) / over 40 mA;
- an input held 0.1 s or more between 1.5 V and 3 V (0.3–0.6 Vcc), where a real chip may read
  either level (the hold keeps a slow RC edge from warning on every press);
The host sends them in the snapshot; the studio writes each new one to the Console (an error for
"damaged"), and starts afresh on Stop → Run.

*Note (Day 36, ADR 031):* the checks use the drive the circuit was given at that moment, not the
chip's modes at the end of the quantum; with the Arduino core's pinMode → digitalWrite order the
old way reported a 96.4 mA short that never happened.

### 5. A board whose GND is not wired
The circuit check already reports the open pin (*The GND (0 V) pin of A1 is not connected to
anything.*). While it runs, such a board's program goes on, but its pin changes are not applied:
with no path for current back into the board, a real one drives nothing, and a floating board
would otherwise settle at an arbitrary offset (the owner saw −5 V on its wires). No pin warnings
are checked for it.

### 6. Example and program
Built-in program **Button** (our own AVR assembly like Blink: D2 INPUT_PULLUP, D13 follows the
button) and the gallery example **Arduino: button and LED**, whose textbook checks run the chip
(the example checker now co-simulates boards).

## Consequences
- Pin readings follow the datasheet under load; a sketch that overloads a pin is told so.
- Resistive Arduino circuits cost one solve per edge: the chip emulator is now the whole cost.
- Example checks with a board take a few seconds in CI (the chip runs 50 ms).
- Not yet: PWM averaging and envelope following (Day 39), analogRead (Day 40), a floating
  input reading noise (kept at its last level; no warning, since the program may not read it).
