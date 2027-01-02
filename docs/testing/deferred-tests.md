---
title: RoboSim Studio — Deferred minor tests
version: 0.0.1
updated: 2026-12-03
kicker: Deferred tests
footer: RoboSim Studio · Deferred minor tests
---

# About this list

From Day 21 on, the owner's manual test covers only the **important checks** (≥ 40 % importance: a
feature's main purpose, correct physics, anything that could lose work or mislead a learner). The
smaller checks below are **not skipped forever**: each is written here with exact steps and expected
results, to be run once the whole project is built (before v1.0, Phase 11). Most of them are also
covered by automated tests; the column *Automated* says where.

Examples are named, not numbered, from 17 on: their numbers in the gallery move when new ones are added.

How to use it: run each check in order, tick it, and report the number of any that differs.

# Day 21 — Interactive parts

Circuits are the ones from the Day 21 manual test (pot divider with a multimeter; switch + 330 Ω + LED;
1 kΩ + 100 µF RC; push button + 330 Ω + LED; 10 kΩ + LDR divider; 10 kΩ + NTC divider).

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 21.1 | Toggle by keyboard | Click a switch chip once, then press Space, then Enter | Each key flips ON ↔ OFF; the canvas does not pan | — |
| 21.2 | Button held off the chip | Hold the mouse on PRESS, slide the pointer away, then release | Stays PRESSED until the release, then PRESS | — |
| 21.3 | Button by keyboard | Focus the PRESS chip, hold Space | PRESSED while Space is held, released on key up | — |
| 21.4 | Button released on window switch | Hold PRESS, Alt+Tab to another window | Button lets go (window lost focus) | — |
| 21.5 | Press is never an edit | Press a button a few times, open Edit | No "Undo … SW1" entry from the presses | unit (held-controls, solverProps) |
| 21.6 | Press is never saved | Hold a button, save the project, reopen it | Button is at rest (not pressed) | unit (solverProps strips momentary) |
| 21.7 | Slider fine steps | Focus a slider; Shift+→ | Moves 0.1 % (pot) | unit (part-control-values) |
| 21.8 | Wheel fine steps | Shift + mouse wheel over a slider | Smaller steps than without Shift; canvas does not zoom | — |
| 21.9 | Wheel burst = one undo | 10 quick wheel notches over a slider, then Ctrl+Z once | Back to the value before the notches | unit (history merge) |
| 21.10 | Key burst = one undo | Press → 10 times quickly, then Ctrl+Z once | Back to the value before the presses | unit (history merge) |
| 21.11 | Separate gestures | Drag, wait 1 s, drag again, then Ctrl+Z twice | First undo reverts the 2nd drag only, the second the 1st | unit (history merge) |
| 21.12 | Undo label of a chip toggle | Click a switch chip, open Edit | "Undo Toggle SW1" | — |
| 21.13 | Chip never selects/moves | Click and drag on any chip | Part not selected, not moved | — |
| 21.14 | Chips hide when not usable | Zoom out below ~50 %; start the wire tool; pan with Space-drag | Chips hidden in each case, back afterwards | — |
| 21.15 | Chips follow the part | Move, rotate (R) and mirror a part with a chip | Chip stays centred under the part | — |
| 21.16 | Inspector ↔ chip sync | Type a value in the Inspector (Light, Temperature, Wiper position) | Chip shows the same value at once | — |
| 21.17 | Light slider ends | LDR: Home, then Page Up once | 0 lx, then about 3.2 lx (log scale) | unit (part-control-values) |
| 21.18 | Stop keeps live values | Change a slider while running, press Stop, then Run | Run starts from t = 0 with the new value | unit (sim-host setLive) |
| 21.19 | Paused run takes a change | Run, Pause, flip a switch | Values update while paused; time does not move | unit (setProps re-solve) |
| 21.20 | Design value still restarts | While running, change R1's resistance in the Inspector | Console: "Circuit changed: the simulation starts again from t = 0." | e2e (transient.spec) |
| 21.21 | Parts search ranking | Type "10k" in the parts search | Resistor first, Potentiometer next, NTC thermistor after them | unit (catalog) |
| 21.22 | NTC extremes | NTC divider: Home, End | −40 °C → 4.88 V; 125 °C → 173 mV | unit (interactive) |
| 21.23 | Light theme | Switch to LIGHT and DARK with chips on screen | Chips readable in both themes | — |
| 21.24 | Low-end mode | Turn Low-end mode on, drag a slider while running | Still responsive; readouts update ~4 times a second | — |

# Day 22 — Transistors and op-amps

Each check is a new project with the parts named in *Steps*, wired as written ("→" is a wire); every
source's − goes to ground. Values were computed with the simulator's own solver.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 22.1 | PNP high-side switch | V1 5 V; Q1 2N3906 emitter → V1 +; base → RB 10 kΩ → ground; collector → RL 1 kΩ → ground | RL 4.965 mA; Q1 V_CE −35.15 mV, V_BE −757.9 mV, I_C / I_B 11.70 | unit (bjt-circuits) |
| 22.2 | NMOS low-side switch | V1 5 V; RL 100 Ω from V1 + to Q1 2N7000 drain; gate → V1 +; source → ground | Q1 49.31 mA, V_DS 68.74 mV | unit (mosfet) |
| 22.3 | NMOS off | As 22.2 but gate → ground | Q1 current ≈ 10 pA (shown in pA), V_DS 5 V | unit (mosfet) |
| 22.4 | PMOS high-side switch | V1 5 V; Q1 BS250 source → V1 +; drain → RL 1 kΩ → ground; gate → ground | RL 4.882 mA; Q1 V_DS −118.5 mV | unit (mosfet) |
| 22.5 | Ideal inverting amplifier | V1 1 V → RIN 10 kΩ → U1 (ideal) −; RF 100 kΩ from − to output; + → ground | Output −10 V; V₊ − V₋ −10 µV | unit (opamp) |
| 22.6 | LM358 comparator high / low | V1 12 V on V+, V− → ground; VA on +, VB 2.5 V on −; VA = 3 V, then 2 V | Output 10.5 V, then 20 mV; a warning that the output pin is open | unit (opamp, semiconductor-examples) |
| 22.7 | LM358 follower | V1 12 V on V+; VIN 3 V on +; output → − | Output 3 V, V₊ − V₋ 30 µV | — |
| 22.8 | LM358 without supply | As 22.7 without V1 (V+ open) | Warning "The Positive supply (V+) pin of U1 is not connected to anything."; output ≈ 20 mV; no crash | unit (dc.fuzz) |
| 22.9 | LM358 output overload | V1 12 V on V+; VIN 1 V on +; − → ground; RL 100 Ω from output to ground | Warning "U1 is beyond its rating: 70 mA of 40 mA."; output 7 V | unit (opamp) |
| 22.10 | Transistor overload | V1 5 V → RB 100 Ω → Q1 base; V1 → RC 10 Ω → collector; emitter → ground | Warning "Q1 is beyond its rating: 492 mA of 200 mA." | unit (bjt-circuits) |
| 22.11 | CE amplifier in Run | V1 12 V → RC 4.7 kΩ → Q1 2N3904 collector; emitter → RE 1 kΩ → ground; XFG1 sine 1 kHz, 100 mV amplitude, 1.7 V offset → base; scope on the collector | Collector swings about 7.3 V ± 0.46 V, upside down to the input (gain ≈ −4.5) | unit (semiconductor-examples) |
| 22.12 | Comparator in Run | V1 12 V on V+; VREF 2.5 V on −; XFG1 sine 1 kHz, 2 V amplitude, 2.5 V offset on +; scope on the output | A square wave 0 ↔ 10.5 V; its edges take about 35 µs (slew rate 0.3 V/µs) | unit (semiconductor-examples, opamp) |
| 22.13 | MOSFET PWM in Run | V1 5 V → RL 100 Ω → 2N7000 drain; XFG1 PWM 1 kHz, 5 V amplitude, 0 V offset, 25 % duty on the gate | RL current pulses of ≈ 49 mA, a quarter of each period | unit (semiconductor-examples) |
| 22.14 | Search by part number | Type "2n3904", "bs250", "lm358" in the parts search | That part comes first each time | — |
| 22.15 | Symbols rotate and mirror | Place each new part, press R four times, then mirror | Pins stay on the grid; wires stay attached; labels readable | — |
| 22.16 | IEC and ANSI symbols | Switch the symbol style with the new parts on screen | Transistors and op-amps drawn the same in both (no IEC variant) | — |
| 22.17 | Light and dark themes | Switch LIGHT / DARK with the new parts on screen | Arrows, bars and the op-amp outline readable in both | — |
| 22.18 | hFE range | Q1 2N3904: type 5, then 2000 in *Current gain β (hFE)* | Both refused: allowed 10 … 1000 | unit (component validation) |
| 22.19 | Join at a corner | Draw an L-shaped wire; start a new wire by clicking exactly on its corner and end it on a pin | A dot at the corner; selecting the L shows it as two wires | e2e T-joint test (middle), unit `splitWireAt` (corner) |
| 22.20 | Drag a wire end onto a wire | Draw a loose wire next to another; drag its end onto the middle of the other wire | A dot appears; Ctrl+Z removes the dot and puts the other wire back in one piece | unit `setWirePoints` join + undo |
| 22.21 | Old project keeps its T-joints | Open a .rsim saved before Day 22 that has a wire ending on the middle of another wire | Same dots and same readouts as before; no new errors | unit migration 3 → 4 |
| 22.22 | Passing a pin | Draw a straight wire across the pin end of a part without clicking on it | No dot; the pin keeps its open circle | unit connectivity (pass-over) |

# Day 23 — Output devices (first half: motor, buzzer, relay)

Same conventions as Day 22. Values are from the simulator's own solver and the motor equations.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 23.1 | Motor starting voltage | V1 → M1 (DC motor, defaults); set V1 to 0.1 V, then 0.2 V | 0.1 V: 0 rpm, 25 mA (just the 4 Ω winding); 0.2 V: it turns, 92 rpm | unit (motor) |
| 23.2 | Motor reversed | As 23.1 with V1 −6 V | −9000 rpm, the ring turns the other way | unit + e2e |
| 23.3 | Motor stalled by its load | V1 6 V; M1 Shaft load 100 % | 0 rpm, 1.5 A, load torque 9.104 mN·m | unit + e2e |
| 23.4 | Motor coasts to a stop | V1 6 V → SW1 (closed) → M1; Run; open SW1 | Speed falls smoothly to 0 rpm and stays there (never negative); Run keeps going | unit (motor) |
| 23.5 | Motor ring in Low-end mode | Motor at 6 V; turn Low-end on | The ring stops turning; the rpm tag stays | — |
| 23.6 | Buzzer levels | V1 → BZ1 (active buzzer); V1 5 V, 3 V, 2.5 V | 5 V: 100 %, 30 mA, three waves; 3 V: 60 %, two waves; 2.5 V: silent, 15 mA | unit + e2e |
| 23.7 | Buzzer reversed | As 23.6 with V1 −5 V | Silent; current −5 µA | unit |
| 23.8 | Buzzer over-voltage | As 23.6 with V1 9 V | Warning "BZ1 is beyond its rating: 9 V of 7 V." | unit + e2e |
| 23.9 | Buzzer sound in Run | V1 5 V → BZ1; Run | A quiet 2.3 kHz tone while Run plays; silent on Pause / Stop; View ▸ Play buzzer sound off → silent | — |
| 23.10 | Buzzer tone setting | As 23.9; set *Tone* to 1 kHz while running | The tone drops; nothing else in the circuit changes | — |
| 23.11 | Relay pull-in threshold | V1 → K1 coil (A1, A2 → ground); V1 3.7 V, then 3.8 V | 3.7 V: at rest (blade on NC); 3.8 V: pulled in (blade on NO) | unit |
| 23.12 | Relay timing in Run | Relay circuit of the half-1 test without D1; Run at 1× with a scope on COM | NO side comes on ≈ 12 ms after SW1 closes (2 ms coil current + 10 ms operate); off 5 ms after SW1 opens | unit (buzzer-relay) |
| 23.13 | Flyback diode slows the release | As 23.12 with D1 across the coil | Off ≈ 7–8 ms after SW1 opens instead of 5 ms | unit (buzzer-relay) |
| 23.14 | Coil spike without a diode | V1 6 V → SW1 → L1 0.5 mH (85 Ω) → ground; scope on L1; Run; open SW1 | A short negative spike of a few hundred volts; with a 1N4007 across L1 about −0.8 V; Run never stops | unit (motor: snubber) |
| 23.15 | Relay contact rating | K1 pulled in; COM from 12 V, NO → 1 Ω to ground | Warning "K1 is beyond its rating" (12 A of 10 A) | unit |

# Day 23 — Output devices (second half: 7-segment display, RGB LED, solver fixes)

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 23.16 | 7-segment colour | V1 5 V → R 220 Ω → DS1 *a*; DS1 COM → ground; DS1 *Colour* Red, then Blue | Red: segment a 69.97 %, 13.99 mA; Blue: 44.39 %, 8.878 mA (higher forward voltage) | unit (led-array) |
| 23.17 | 7-segment common anode | DS1 *Common pin* Common anode; COM → V1 + (5 V); *a* → R 220 Ω → ground | Segment a lit, 69.97 %; wired as common cathode instead it stays dark | unit (led-array) |
| 23.18 | Segment over-current | As 23.16 (red) with R 47 Ω | Warning "DS1 is beyond its rating: 55.2 mA of 30 mA."; segment a 276.1 % | unit (led-array) |
| 23.19 | Unused segments | As 23.16: only *a* wired | No warning for the open segments; deleting the COM wire gives "The Common (COM) pin of DS1 is not connected to anything." | — |
| 23.20 | Pin names turn with the part | Place DS1 and an RGB LED; press R four times, then mirror | Pin names (a…g, dp, COM; R, G, B, COM) stay upright, each next to its pin | — |
| 23.21 | RGB LED white | V1 5 V; three R 220 Ω to R, G, B; COM → ground | Red 69.97 %, green 44.39 %, blue 44.39 %; common pin 31.75 mA; a pinkish-white glow (red looks brighter) | unit (led-array, rgbMix) |
| 23.22 | RGB common anode | *Common pin* Common anode, wired as 23.21 | All three dark; COM → V1 + and each colour through 220 Ω to ground lights them again | unit (led-array) |
| 23.23 | MOSFET avalanche | V1 80 V → R 10 kΩ → Q1 2N7000 drain; gate and source → ground | V_DS 60 V, drain current 2 mA (the body diode avalanches at V_DSS) | unit (mosfet) |
| 23.24 | Coil and MOSFET without a flyback diode | V1 6 V → R 40 Ω → L1 0.5 mH → 2N7000 drain; XFG1 PWM 2 kHz, 5 V, 50 % on the gate; source → ground; scope on the drain; Run | Run keeps going; the drain jumps to ≈ 60 V at each turn-off for about a microsecond; adding a 1N4007 across R + L clamps it to ≈ 6.8 V | unit (mosfet, output-examples) |
| 23.25 | Parts search | Type "7seg", "seven", "rgb" | 7-segment display first for the first two; RGB LED first for "rgb" | — |
| 23.26 | Lit display in both themes | The digit-7 circuit; switch LIGHT / DARK | Lit segments and the RGB glow are clearly visible in both | — |

# Day 24 — Power parts (battery, regulators, fuse)

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 24.1 | Battery under load | BT1 (9 V, 1.7 Ω) → R 100 Ω → ground | 88.50 mA; terminal voltage 8.85 V; time to empty about 6.2 h | unit |
| 24.2 | Battery short circuit | BT1 + straight to BT1 − through a wire with R 0.001 Ω | Warning "BT1 is beyond its rating: 5.29 A of 1 A." | unit |
| 24.3 | Two batteries in parallel | BT1 9 V and BT2 8 V side by side (+ to +, − to −) | 294.1 mA circulates (1 V over 3.4 Ω); no "voltage sources in parallel" error | unit |
| 24.4 | 7805 without load | BT1 9 V → U1 7805; nothing on OUT | OUT 5.000 V, ground current 5 mA | unit |
| 24.5 | 7805 line regulation | As 24.4 with R 50 Ω on OUT; battery 9 V, 12 V, 20 V | OUT stays 5.00 V (within 2 mV); heat grows with IN − OUT | unit |
| 24.6 | 7805 short circuit | 7805 OUT straight to ground; IN from a 12 V DC source | Output current stops at 2.2 A; warning that U1 is beyond its rating (about 19 W of 2 W) | unit |
| 24.7 | AMS1117 over-voltage | DC source 20 V → U2 AMS1117 → R 66 Ω | Warning "U2 is beyond its rating: 20 V of 15 V." | unit |
| 24.8 | AMS1117 dropout | DC source 4 V → U2 → R 66 Ω | OUT below 3.3 V; warning "U2 cannot hold 3.3 V: IN is 4 V, it needs at least 4.4 V." | unit |
| 24.9 | Voltage pushed into OUT | Regulator IN → R 1 kΩ → ground (no supply); a 5 V source on OUT | OUT draws only about 1.2 mA (the internal divider); no crash | unit |
| 24.10 | Regulator symbols | Place both regulators; rotate and mirror | IN, GND, OUT stay upright next to their pins | — |
| 24.11 | Fuse just above rating | DC source 9 V → F1 (1 A) → R 7.5 Ω | Warning "F1 is beyond its rating: 1.18 A of 1 A." (not "would blow") | unit |
| 24.12 | Fuse never blows at 1.4 A | DC 1.4 V → F1 → R 0.9 Ω; Run for 3 s | Not blown; Heat settles at 87 % | unit |
| 24.13 | Fast fuse at 10 A | DC 10 V → F1 → R 0.9 Ω; Run at a slow time scale | Blows at about 5.06 ms of circuit time | unit |
| 24.14 | Slow-blow fuse | Fused-rail circuit, F1 *Speed* Slow-blow (T); Run; turn SW1 on | Blows about 0.83 s after SW1 closes (about 0.14 s when fast) | unit (I²t times) |
| 24.15 | Fuse symbols | ANSI and IEC styles, before and after it blows | ANSI: S-curve, broken in the middle; IEC: rectangle with the wire through, broken in the middle | — |
| 24.16 | Parts search | Type "battery", "fuse", "7805", "ams", "3.3" | Battery first for "battery" (DC voltage source still listed); the fuse, 7805 and AMS1117 first for theirs | unit (catalog) |


# Day 25 — Breadboard view

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 25.1 | Panel comes back | Close the Breadboard tab; View ▸ Breadboard; close it; Alt + 7 | The tab returns beside Canvas each time, the board fitted | — |
| 25.2 | Old layout gets the tab | In a browser that used the studio before Day 25, open the studio once | A Breadboard tab appears beside Canvas (once; closing it keeps it closed after a reload) | — |
| 25.3 | Strips and rails | Hover a3, then f3, then top+ 1, then bottom− 25 | a3 lights a3–e3 only; f3 lights f3–j3 only; each rail lights its 25 holes; tags read "a3", "f3", "top+ 1", "bottom- 25" | unit (board geometry) |
| 25.4 | Rail gaps | Look at a rail: holes in groups of five | 5 groups of 5 holes per rail with a gap between groups; hovering a gap shows no tag | unit |
| 25.5 | DIP across the channel | Place an op-amp (LM358-type) on the board over the channel | Pins land in e and f rows (four each side); each pin in its own column; all rings green | unit (footprints) |
| 25.6 | Every part has a body | Place each of the 34 parts on the board once | Each draws its own body (resistor bands, LED dome, TO-92/TO-220 cases, relay, 7-segment, boxes with leads for supplies and instruments) and none crashes | unit (footprints for all types) |
| 25.7 | Resistor bands | R 330 Ω, 1 kΩ, 4.7 kΩ, 10 kΩ, 1 MΩ | orange-orange-brown, brown-black-red, yellow-violet-red, brown-black-orange, brown-black-green; gold last | unit (bands) |
| 25.8 | Orange and red rings | Drag a part so one lead is off the board; then put two leads into one hole | Off-board lead: orange ring and the "not connected" warning; shared hole: red ring | — |
| 25.9 | Turn about the middle | Select a 4-pin-wide resistor at h10–h14; press R four times | f12–j12, h14–h10 (reversed), back up, then h10–h14 again | unit (rotateOnBoard) |
| 25.10 | Place from the tray | A schematic-only part: click its name under "Not on the breadboard", click a hole | It goes onto the board and leaves the list; Ctrl + Z takes it off again | — |
| 25.11 | Drag from Parts | Drag "LED" from Parts onto the board | The faded LED follows the drag; dropping places LED2 in the holes under it | — |
| 25.12 | Schematic place for board parts | Add a part on the breadboard, then open Canvas | The part is in the schematic right of the drawing, unwired | — |
| 25.13 | Jumper colours | Draw one jumper of each of the eight colours | Each drawn in its colour with a light edge; all visible in LIGHT and DARK | — |
| 25.14 | Recolour | Select two jumpers (Shift + click); click the green swatch | Both turn green in one step; Ctrl + Z restores both colours | unit (setJumperColor) |
| 25.15 | Jumper to the same hole | Press on a hole and release on the same hole | No jumper; the selection is cleared | unit (schema refuses it) |
| 25.16 | Delete parts and jumpers together | Select a part and a jumper; Delete | Both gone, Edit menu says "Undo Delete 2 items" | unit (removeBoardItems) |
| 25.17 | Voltage tag | In the breadboard LED: hover e3, top+ 5, top- 3, e9 | "e3 · 2.013 V", "top+ 5 · 8.964 V", "top- 3 · 0 V", "e9" (no voltage on an empty strip) | e2e |
| 25.18 | LED glow | Breadboard LED: glow visible; Low-end mode on | Glow around LED1; with Low-end mode on, no glow | — |
| 25.19 | File keeps the board | Build on the breadboard, File ▸ Save, then open the file | Parts, holes, jumpers and colours are the same; a share link opens the same | unit (format v6) |
| 25.20 | Old files | Open a file saved on Day 24 | Opens; its parts are listed under "Not on the breadboard" | unit (migration 5 → 6) |
| 25.21 | Pan and zoom | Wheel over the board; drag empty space; middle-drag over the board; ⛶ | Zoom about the pointer; panning both ways; ⛶ fits the board and its parts | — |

# Day 26 — View sync (schematic ⇄ breadboard)

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 26.1 | Conflict | Open "Breadboard LED wired" (Day 26 Section 2 link), click the dashed line (jumper a4 → − rail), then drag LED1 one hole right | Breadboard: "2 to build — click a dashed line to add its jumper · 1 conflict with the schematic"; two amber lines and one red dotted line GND1 → LED1 anode; Canvas title "· 1 only on the breadboard (1 conflict) · 2 still to build on the breadboard" with one red dotted line | unit (sync) |
| 26.2 | Conflict message | In 26.1, click the red line (either view) | Warning: "The breadboard joins GND and N_LED1_a (GND1.1 – LED1.a), which the schematic keeps apart: move a lead…"; nothing is added | — |
| 26.3 | Line hover | Hover a dashed line in each view, then the red dotted one | It gets thicker; the pointer is a hand; a label: "To build: … — click to add the jumper" / "Only on the breadboard: … — click to draw the wire" / "Conflict: the board joins … — click for details" | — |
| 26.4 | Tray order | In "Breadboard LED wired", Shift+Delete LED1 on the board | LED1 is listed first under "Not on the breadboard" with an amber dot; tooltip "Place LED1 on the breadboard (wired in the schematic)" | e2e (Shift+Delete) |
| 26.5 | Shift+Delete keeps the wires | After 26.4, open Canvas | LED1 and its two wires are still in the schematic; Ctrl + Z puts LED1 back on the board | unit (round trip) |
| 26.6 | Delete removes everywhere | Select R1 on the board, press Delete; open Canvas | R1 is gone from both views; its schematic wires stay as loose wires; Ctrl + Z brings R1 back in both | unit (round trip) |
| 26.7 | Pin not in a hole | Drag LED1 off the board (outside the holes) in "Breadboard LED wired", click its dashed line | Warning "LED1 pin k is not in a hole: move it onto the board first" (or pin a); no jumper | unit |
| 26.8 | Wire over a pin | Draw a schematic wire straight across a pin of a part that has a to-draw line, then click that line | Warning "A wire passes over … without touching it: move the part or that wire first"; no wire added | unit |
| 26.9 | Net from a schematic wire | In "Breadboard LED", draw the 4 wires (Section 1), click the wire LED1 → GND1 | Canvas title "· net GND"; the net's wires glow and its 3 pins are ringed; Breadboard tab: same 3 pins ringed, the − rail and column 4 lit, title "· net GND" | e2e (from a jumper) |
| 26.10 | Net from a label | Put a net label on a wire, select only the label | Same highlight as selecting that wire, in both views | unit (probeNet) |
| 26.11 | Selection both ways | Select R1 in the schematic, then open Breadboard | R1 is selected on the board too (dashed outline) and in the Inspector | — |
| 26.12 | Status line never covered | Zoom the board so a part's box sits under the status line | The status line has its own backdrop and stays readable | — |
| 26.13 | Zoom to fit after maximize | Maximize the Canvas panel (⤢), press F at once; restore it and press F at once; do the same on the Breadboard (⛶) | Each time the drawing / board is centred and fills the panel | — |
| 26.14 | Undo a fix | Click a dashed line (either view), then Ctrl + Z, Ctrl + Y | The wire / jumper goes and the line comes back; then the reverse | e2e |
| 26.15 | Fix uses the jumper colour | Pick blue, click a breadboard dashed line | The new jumper is blue | — |
| 26.16 | Large project | Open a project with 50+ parts, half on the board; edit in either view | No visible lag: lines update on every edit | unit (500 parts < 400 ms) |

# Day 27 — Polish (pin names, wire colours, datasheets, artwork)

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 27.1 | Pin label, no DC results | Turn DC results off (View), hover LED1's anode in "Transistor switch (Day 27)" | `LED1 · a · Anode · net N_LED1_a` with no voltage | — |
| 27.2 | Pin label, unsolved circuit | Delete GND1, hover a pin | Net name shown, no voltage | — |
| 27.3 | Pin label in the Wire tool | Press W, hover a pin before clicking | The label shows; it disappears once you start drawing | — |
| 27.4 | Label beats line | In "Breadboard LED wired", hover the LED's anode leg where a dashed line ends | The pin label, not the line label | — |
| 27.5 | Colour kept when a wire is split | Colour a wire red, draw a new wire ending on its middle | Both halves red; the new wire Auto | unit |
| 27.6 | Colour in .rsim export / import | Colour a wire, File ▸ Export, then Import | The imported copy keeps the colour | unit (v7 schema) |
| 27.7 | Mixed selection | Select a red and a blue wire | No dot is ringed; picking one colours both | — |
| 27.8 | Colours in both themes | Colour six wires, one per colour; switch Light / Dark | Every wire easy to see in both | computed (≥ 3.6 : 1) |
| 27.9 | Older file | Open a Day 26 project file | Opens unchanged; wires Auto | unit |
| 27.10 | Datasheet for each part | Place each of 1N4007, 1N4148, Zener, 2N3904, 2N3906, 2N7000, BS250, LM358, 7805; click its Datasheet link | Each opens the right maker PDF in a new tab | unit (rules); links checked Day 27 |
| 27.11 | No datasheet for generic parts | Select a resistor, LED, battery, AMS1117 | No Datasheet row | unit |
| 27.12 | Datasheet link by keyboard | Tab to the link, press Enter | Opens in a new tab; focus ring visible before | — |
| 27.13 | Breadboard zoom keys | Click an empty board spot, press − + F Home | Steps out / in, fits, fits | e2e |
| 27.14 | Breadboard zoom tooltips | Hover −, +, ⛶ | "Zoom out −", "Zoom in +", "Zoom to fit F" | e2e (fit) |
| 27.15 | Shaded parts | Open a board with resistors, LEDs, a TO-92, a DIP | Soft top light on each body; resistor ends wider than its middle | — |
| 27.16 | Low-end mode | Switch Low-end on | Bodies flat (no shading, no glow); everything still drawn | — |
| 27.17 | UX checklist re-run | Run `docs/testing/ux-review-checklist.md` | All rows pass | — |

# Day 28 — SPICE netlist export and ngspice cross-check

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 28.1 | Left-out parts | Build a circuit with a 7805 (U1) and an AMS1117 (U2), File ▸ Export SPICE netlist | Warning "Exported <name>.cir. Left out (no SPICE equivalent): U1, U2."; the file names U1, U2 in a comment and still runs | e2e (spice) |
| 28.2 | No ground | Delete every Ground part, export | "SPICE netlist not exported: …" and no download | unit |
| 28.3 | Run in ngspice / LTspice | Open an exported .cir in ngspice (`ngspice file.cir`) or LTspice | `.op` runs; node voltages equal the Canvas labels | CI (spice-reference, 15 circuits ≤ 1.25 µV) |
| 28.4 | Odd project names | Name a project `My "test" / día 1`, export | File `my-test-dia-1.cir` (or similar slug); line 1 is the name on one line | unit |
| 28.5 | Zener, MOSFET, op-amp decks | Export a circuit with each; check the deck | Zener has a separate breakdown branch (V + D); MOSFET has LEVEL=1 and a body diode; ideal op-amp is an E source, gain 1e6 | unit + CI |
| 28.6 | Current-source sweep | Open "Blue LED fed by a current source" (I1 + LED), Analysis ▸ DC sweep, Start 0, Stop 20 mA, Points 21, Run | X axis "I1 (A)" in mA; the LED net rises fast to ~2.6 V then slowly | unit + ngspice |
| 28.7 | Negative sweep | RC filter: DC sweep Start −5, Stop 5 | A straight line through 0; readout shows "V1 = −5 V" at the left | unit |
| 28.8 | Sweep that cannot be solved at one step | A circuit that fails at some value (e.g. a short appears) | "The sweep stopped at V1 = … : the circuit has no answer there." plus the reason | unit |
| 28.9 | Output choice | RC filter AC; choose Output N_R1_1 | Flat 0 dB, 0° (the input itself); choose N_C1_1 again: the low-pass | — |
| 28.10 | Net label OUT | Label the capacitor's net OUT, run AC | Output is OUT without choosing | unit (guess) |
| 28.11 | Band-pass corners | Series RLC (10 mH, 1 µF, 100 Ω), output across R, AC 10 Hz–1 MHz | Peak ≈ 0 dB at 1.59 kHz; "−3 dB at … and …" (two corners) | unit + ngspice |
| 28.12 | Amplifier gain | 2N3904 common-emitter (divider bias, bypassed RE), input VIN through 10 µF | Mid-band gain 44.1 dB (≈ 160×), phase −180° (inverting); it falls below ~100 Hz (coupling and bypass capacitors) | ngspice (4.9e-7) |
| 28.13 | AC input not a source | Choose a circuit with only a battery or a function generator | "No source to analyse" (only DC V / I sources drive an analysis) | unit |
| 28.14 | Bad field | Points "abc", To "1 THz+" | Plain message under the controls, nothing runs | e2e |
| 28.15 | Light / dark theme | Switch theme with a plot shown | Grid, axes and traces redrawn in the theme's colours | — |
| 28.16 | Project switch | Run AC in one project, switch tab | The other project shows its own settings and no plot until Run | — |
| 28.17 | Low-end mode | Low-end on, run a 1 001-point sweep | Finishes in well under 15 s; the plot stays smooth to hover | — |
| 28.18 | Re-run on edit | After a run, change a resistor | The plot and the summary update within about a second | e2e |
| 28.19 | Full project name on a tab | Open several projects so a tab shows "Zener regulator (Day …"; point at it, then at a short name like "Untitled" | The long one shows "Zener regulator (Day 28)" in a tooltip below the tab; the short one shows none | — |
| 28.20 | Bode layout | RC filter AC run; drag the panel taller, then lower | Tall: gain over phase, one frequency axis; low and wide: side by side, each with its own axis | — |


# Day 29 — Export (schematic image, bill of materials)

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 29.1 | SVG in other apps | Export the LED indicator as SVG; open it in Inkscape, KiCad (File ▸ Import graphics) and LibreOffice Draw | Same drawing in each, 77.6 × 55.2 mm, text readable, no missing parts | unit (SVG 1.1 allowlist, all parts × IEC/ANSI × light/dark) |
| 29.2 | .cir in LTspice | Open an exported .cir (LED indicator, transistor switch) in LTspice, Run | `.op` runs with no errors; node voltages equal the Canvas labels | unit (portable-deck rules); ngspice in CI |
| 29.3 | CSV in LibreOffice Calc / Google Sheets | Open led-indicator-day-29-bom.csv | One column per field; "10 kΩ" and "470 Ω" shown right (UTF-8); R2, R3 in one cell | unit (RFC 4180 round trip) |
| 29.4 | Formula guard | When a later Day adds a free-text part field (e.g. a note), type `=1+1` in it, export the BOM, open in Excel | The cell shows `'=1+1` as text; nothing is calculated | unit |
| 29.5 | 150 dpi PNG | Export window: PNG, 150 dpi, Export | Status "…led-indicator-day-29.png, 458 × 326 px." | — |
| 29.6 | Palette "as PNG…" | Ctrl+K, "schematic as PNG", Enter | The window opens with PNG chosen and the last dpi | e2e (as SVG) |
| 29.7 | Cancel and Esc | Open the window, change a choice, press Cancel (then Esc) | Window closes, nothing downloads, the changed choice is not saved | e2e (Esc) |
| 29.8 | Very large drawing | Spread parts over ~2 m of schematic, PNG 600 dpi | Exported, sides ≤ 8192 px; status adds "(reduced to … dpi to stay under 8192 px)" | unit (pngSize) |
| 29.9 | Empty project | New project, File ▸ Export schematic image… / Export bill of materials | No window, no file; warnings "Nothing to export: …" | e2e |
| 29.10 | Keyboard only | Open the window with the palette; Tab through the groups, arrow keys inside a group, Enter on Export | Focus starts on Export; arrows change the choice and the preview; focus ring visible | — |
| 29.11 | Saved choices are checked | In DevTools set localStorage `robosim-export` to `{"format":"gif","dpi":72}`, reopen the window | Defaults shown (SVG, 300 dpi); nothing breaks | unit |
| 29.12 | Instruments not in the BOM | Add a multimeter and an oscilloscope, export the BOM | Neither appears; grounds absent too | unit |
| 29.13 | Light / dark app theme | Switch the app theme with the window open | The window follows the app theme; the preview follows the chosen export theme only | — |

# Day 30 — Example gallery

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 30.1 | Every example by hand | Open each of the 15 examples and do its first "Try this" line | The value the notes promise (table in manual 8.23) | unit (36 textbook checks) + e2e (net voltages) + ngspice (10 examples) |
| 30.2 | Level filter | Click Beginner, Intermediate, Advanced | 7, 6 and 2 cards | e2e (Advanced) |
| 30.3 | No match | Search "zzz", then pick Advanced | "No example matches “zzz” at advanced level." | e2e (all levels) |
| 30.4 | Thumbnails follow the theme and symbols | Switch Dark / Light and View ▸ IEC / ANSI, reopen the gallery | Drawings in the theme's colours with the chosen resistor style | — |
| 30.5 | Notes limit | Paste more than 4 000 characters into Notes | Stops at 4 000 characters | unit |
| 30.6 | Notes travel | Write notes, Copy share link, open it in a new window; Export .rsim and Import | The notes are there in both | unit (format v8) |
| 30.7 | Clearing notes | Delete all the text, click away | The field is empty; Ctrl+Z brings the text back | unit |
| 30.8 | Older file | Import a Day 29 .rsim file | Opens, Notes empty | unit |
| 30.9 | Tab limit | Open examples until 12 tabs are open, then one more | "Too many projects open. Close one first." and no 13th tab | — |
| 30.10 | Half-wave rectifier on the scope | Example *Half-wave rectifier*, add an oscilloscope: A on XFG1.+, B on OUT, COM to ground; Run | A sine of ±10 V; B a ripple between ≈ 7.5 V and ≈ 9.2 V | unit (min/max) |
| 30.11 | Transistor switch | Example *Transistor switch*, click SW1 | LED off; click again: on, ≈ 9 mA | unit |
| 30.12 | 5 V regulator dropout | Example *5 V regulator*, BT1 voltage 6 V | The rail sags below 5 V and U1 warns about dropout | — |
| 30.13 | Op-amp clipping | Example *Non-inverting amplifier*, V2 = 1.2 V | OUT ≈ 10.5 V, not 13.2 V | unit |
| 30.14 | Low-end mode | Low-end on, open the gallery | Opens at once; hover does not animate when reduced motion is set | — |
| 30.15 | Reload after an example link | Open `/studio#example=ohms-law`, then reload | No second copy opens | e2e |

# Day 31 — Cross-device test

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 31.1 | Real Safari on a Mac | Safari 17+: open the studio, place a resistor and an LED, wire them, Run; click a part and press Delete; Cmd+C / Cmd+V a part; drag a part from the Parts list | Everything works; menus show ⌘ (not Ctrl); Delete removes the clicked part | e2e (WebKit on macOS in CI) |
| 31.2 | Linux desktop | Ubuntu, Chrome and Firefox: the same short tour as 31.1 with Ctrl | Everything works; fonts look like on Windows | e2e (Chromium, Firefox, WebKit on Linux in CI) |
| 31.3 | Firefox on Windows: copy and paste | Firefox: select two parts, Ctrl+C, point at an empty spot, Ctrl+V; then Ctrl+X | Two new parts with new designators at the pointer; Ctrl+X removes the selection; Ctrl+Z undoes each | e2e (Firefox) |
| 31.4 | Paste between tabs | Copy parts in one project tab, paste in another tab, then in a second browser window | Pasted every time (the second window uses the system clipboard) | — |
| 31.5 | Edge on Windows | The short tour of 31.1 in Edge | Same as Chrome | e2e (Chromium) |
| 31.6 | Number field Enter in Safari | Safari: UI kit page, Resistance "10k", Enter | Shows "10 k"; the current updates | e2e (WebKit) |
| 31.7 | Frame rate colours | View ▸ Show frame rate; DevTools ▸ Performance ▸ CPU 6× then 20×, drag parts | Green at full speed, amber or red when slowed; the text stays on one line | unit (frameRate) + e2e (format) |
| 31.8 | Wheel zoom on the compositor | Turn the wheel quickly over a large drawing, then stop | The picture scales at once and is sharp again within about 0.2 s; a click right after a wheel turn lands where the pointer is | unit (zoomPreviewTransform) |
| 31.9 | Moving a closed group | Select a part together with all its wires and drag; then select only the part and drag | The group moves without redrawing per step; the single part stretches its wires; both drop where shown | unit (isPureMove) + e2e (frame budget) |
| 31.10 | Low-end mode on the 62-part circuit | Low-end on, Run the 62-part test circuit, drag and pan | Smooth; no current-flow dots, slower readouts | e2e (schematic, Low-end) |
| 31.11 | Too old a browser | Firefox ESR 115 (or Chrome 110) opens the home page and the studio | The notice names the missing features and the supported browsers | unit + e2e (simulated) |
| 31.12 | Brave system information | Brave: Help ▸ System information | Memory and cores say "Not reported"; Low-end mode stays off on a laptop with a graphics chip | unit + e2e |
| 31.13 | A real 8 GB low-end laptop | Celeron / Pentium Silver laptop, Chrome: the 62-part circuit running, drag, pan, zoom, draw a wire with View ▸ Show frame rate on | 55–60 fps | e2e (frame budget at 3× CPU slowdown) |
| 31.14 | Inspector labels | Brave or Chrome DevTools ▸ Issues with a part selected and the Analysis panel open in both modes | No label or form-field issues | e2e |

# Day 32 — Start-up speed and release v0.1

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 32.1 | Dialogs on first open, offline | Open the studio, wait 5 s, turn the network off (DevTools ▸ Network ▸ Offline), open Examples, Keyboard shortcuts, System information, Recent projects, Export image | Each opens: their code was fetched while the page was idle | — |
| 32.2 | Hidden panels on first show | Fresh profile: click Breadboard, Oscilloscope, Analysis | Each appears within a blink; a plain panel background shows for that moment | e2e (panels) |
| 32.3 | Old-browser code | Lighthouse ▸ Legacy JavaScript | About 14 KiB of polyfills (Array.at, flatMap…) not needed by Chrome 114+ / Firefox 128+ / Safari 17+: drop them with a browserslist that matches ADR 027 | — |
| 32.4 | Forced reflow at start-up | Lighthouse ▸ Forced reflow | About 46 ms while the dock measures itself: below 20 ms | — |
| 32.5 | Lighthouse with extensions | A normal Chrome profile with extensions, studio Lighthouse | Lower than Incognito (extensions); Incognito ≥ 90 on an 8 GB laptop | CI (median of 5) |
| 32.6 | Docs page links on the live site | <https://robosim-studio-lemon.vercel.app/docs>: User Manual (PDF), Full changelog, Report a problem | The PDF and the changelog open on GitHub (`main`); the issue form opens | e2e (hrefs) |
| 32.7 | Version shown everywhere | Home footer, studio status bar, Docs page | The same version in all three (v0.2.0 since Day 50) | e2e (status bar, docs) |

# Day 34 — Arduino Uno in the circuit (avr8js)

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 34.1 | Board GND not wired | Blink circuit, but the LED's cathode to a ground symbol and the board's GND left open; Run | LED dark; the DC chip and Console say *The GND (0 V) pin of A1 is not connected to anything.*; the pins' wires show 0 V, not a floating −5 V (Day 35) | unit (pin warnings, host) |
| 34.2 | Circuit without a ground symbol | Blink circuit with no ground symbol at all (LED back to the board's GND); Run | Works: the board's GND is the circuit's 0 V | unit (cosim) |
| 34.3 | No program | Program = No program; Run | LED dark; no D13 rows in the Inspector | unit (cosim) |
| 34.4 | Long run | Blink, Run for 10 minutes | Never "could not continue"; the LED still changes every second | unit (engine first-step floor, 46 s host run) |
| 34.5 | Stop and run again | Run 5 s, Stop, Run | t starts at 0; LED on at once | e2e (mcu) |
| 34.6 | Program file too large | Load a .hex for an Arduino Mega (over 32 KB) | "does not fit in the chip's 32 KB flash"; the old file stays loaded | unit (hex) |
| 34.7 | Not a HEX file | Load a .txt or .ino as the program file | "This is not an Intel HEX program file (line 1 …)" | unit (hex) |
| 34.8 | New file while running | Run a 250 ms Blink file, load another file | "loaded"; the circuit starts again from t = 0 with the new program | e2e (mcu) |
| 34.9 | Reopening a project with a program file | Program file loaded, reload the page | Inspector "None loaded"; Run warns that A1 has no program file | e2e (missing file) |
| 34.10 | Reset board while paused | Run, Pause, Reset board, Run | The program starts again from its beginning at the paused time | unit (cosim resetBoard) |
| 34.11 | Two boards | Two Unos each blinking an LED (one Blink, one 250 ms file) | Both blink at their own rate; Speed shows about half the single-board speed on a slow laptop | — |
| 34.12 | Board on the breadboard | Breadboard tab with the Blink project | The board shows as a row of leads in "Not on the breadboard"; placing it does not break the view | unit (footprint) |
| 34.13 | Speed readout | Run Blink on a slow laptop (or DevTools ▸ Performance ▸ CPU 4×) | "Speed NN %" in orange after about 3 s; it disappears when the run keeps up | unit (host speed) |
| 34.14 | 60 fps while a sketch runs | Production build, View ▸ Show frame rate, Blink running: drag the LED, pan | 55–60 fps | e2e (frame budget, sketch case) |
| 34.15 | A real Arduino-IDE build of Blink | Arduino IDE 2: Blink for Arduino Uno, Export Compiled Binary, load Blink.ino.hex | The LED changes every 1.000 s; 924 bytes or so of 32 KB | — |

# Day 35 — Pin bridge (digital in/out, INPUT_PULLUP, 5 V levels, current warnings)

All in the example *Arduino: button and LED* (`/studio#example=arduino-button`) unless named.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 35.1 | Over 20 mA | R1 = 100 Ω, Run, hold SW1, select A1 | D13 4.4 V, 23.56 mA; Console (orange): *A1 pin D13 supplies 23.6 mA: more than the 20 mA a pin should carry for long (40 mA damages it). Use a larger resistor.* | unit (pin warnings) |
| 35.2 | Pin shorted | Delete R1 and LED1, wire D13 straight to the ground symbol; Run, hold SW1 | D13 0 V, about 96.4 mA (the driver saturates, not 200 mA); a red Console line *… supplies 96.4 mA: above its 40 mA absolute maximum …* | unit (pin bridge) |
| 35.3 | 12 V into an input | Add a 12 V source and 1 kΩ from its + to D2 (− to ground); Run | D2 about 5.6 V (held by the clamp diode); Console: *A1 pin D2 is driven above 5 V (…): its protection diode carries 6.… mA …* | unit (pin warnings) |
| 35.4 | Unreliable input level | Replace SW1 by a 1 kΩ potentiometer (ends to GND and 5V, wiper to D2), wiper 48 %; Run | After 0.1 s: *A1 pin D2 is at 2.4… V, between 1.5 V and 3 V: a real chip may read it as HIGH or LOW …* | unit (pin warnings) |
| 35.5 | Schmitt trigger | Same pot: 0 % → 48 % → 54 % → 48 % → 42 % | LED on, on, off, off, on (switches at 2.6 V going up, 2.2 V going down) | unit (cosim) |
| 35.6 | Warning once per run | R1 = 10 Ω, Run, press SW1 three times; Stop, Run, press again | One red line per run (two in all) | e2e (mcu) |
| 35.7 | Reset while held | Run, hold SW1, Reset board (keep holding) | The LED goes dark for a moment, then lights again | unit (cosim reset) |
| 35.8 | Open input reads 0 V | A1 Program = No program; Run | D2 and D13 tags show 0 V (not a few mV) | unit (pin bridge) |
| 35.9 | Gallery card | File ▸ Examples… | 16 examples; card 14 *Arduino: button and LED*, Intermediate | e2e (examples) |
| 35.10 | Oscilloscope edge | Oscilloscope CH1 on D13, Run, press SW1 | A vertical step at the press, not a slope | unit (trace fast path) |
| 35.11 | Group limit | (needs a sketch driving four pins: after the compile service, Day 36) four LEDs with 100 Ω on D8–D11 all on | Each pin warns (≈ 23 mA) but the group stays under 100 mA; with 47 Ω a red *pins B0–B5, D5–D7 together carry …* | unit (pin warnings) |
| 35.12 | Speed with a button | Production build, the example running | Speed readout as Blink or better (no circuit work between presses) | unit (fast path) |


# Day 36 — Compile service (arduino-cli in Docker, cache, limits)

Service checks need the local service (`pnpm compile:run`, then the commands in a second terminal)
or the live one on Render (`pnpm compile:smoke <address>`). Studio checks: example *Arduino: button
and LED*, select A1, **Program → From file (.hex or .ino)**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 36.1 | Sketch with a warning | Load a sketch with `int x;` inside `loop()` never used | Compiles; orange Console line *…:…: warning: unused variable 'x'* | — |
| 36.2 | More than 8 errors | A sketch with 10 undeclared names | 8 red lines, then *… and 2 more errors.* | — |
| 36.3 | File name with spaces | Load `My Blink (2).ino` | Console and Inspector show *My Blink (2).ino*; compiles | e2e (mcu.spec, `My Blink.ino`) |
| 36.4 | Too large | A 120 000-character .ino | *… is too large for a sketch (over 100 000 characters).* No request sent | — |
| 36.5 | Cancel by switching | Load a sketch, switch Program to Blink at once | No error; Blink runs | — |
| 36.6 | Server down | Stop `pnpm compile:run`, load a sketch | After a moment: *… was not compiled. The compile service cannot be reached …*; old program stays | e2e (mcu.spec) |
| 36.7 | Wake-up note | Live site after 20 idle minutes, load a sketch | After 12 s the Console says *Still compiling. If the compile server was asleep …*; compiles within ~60 s | — |
| 36.8 | Rate limit | Run `pnpm compile:smoke` twice within a minute | Second run stops with *The service refused with 429 … Wait N s* | unit (server) |
| 36.9 | Other site refused | `curl -X POST -H "Origin: https://example.com" -H "Content-Type: application/json" -d "{}" <address>/compile` | 403, `{"error":{"code":"origin_not_allowed",…}}` | unit (server) |
| 36.10 | Unsafe include | Sketch with `#include "../../etc/passwd"` | Red Console line *… is not allowed. Include a sketch file or a library header by its name …* | unit + smoke |
| 36.11 | Memory bomb | Sketch with a 2³⁴-token macro (ADR 031 §4) | Red *The compiler ran out of memory (384 MB per step) …* within ~10 s; the service keeps working | manual Day 36 (Docker) |
| 36.12 | Timeout | `docker run … -e COMPILE_TIMEOUT_MS=5000 --cpus=0.1`, compile a Serial sketch | 504 *Compiling took longer than 5 s and was stopped.*; no processes left | manual Day 36 (Docker) |
| 36.13 | Logs | Render → Logs after a few compiles | JSON lines with status/cached/compileMs; no sketch text, no IP | unit (server) |
| 36.14 | Restart | Render → Manual Deploy → Restart service | `{"event":"warm-up","ok":true,…}` in the log within ~30 s | unit (server) |
| 36.15 | No false pin warning | Compiled Blink sketch (pinMode, digitalWrite) with 220 Ω + LED, Run | No *A1 pin D13 supplies …* line | unit (pin warnings) + e2e |


# Day 37 — Code editor (CodeMirror 6, sketches in the project)

Local studio (`pnpm dev`) with the local compile service (`pnpm compile:run`), or the live site.
Most checks start from **File ▸ Examples… ▸ 8 · Arduino: Blink**, then **A1 ▸ Edit sketch**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 37.1 | Light theme | Switch to LIGHT with Blink.ino open | All code readable: comments grey italic, `pinMode` teal, `HIGH` orange, `int` purple; selection and current line visible | contrast computed (all ≥ 4.5:1) |
| 37.2 | Suggestions | Type `Serial.` then `pr` | List shows `print`, `println` with a short explanation; Enter inserts `println(value)` with *value* selected; Tab after typing moves past `)` | unit (completion, snippet) |
| 37.3 | Find and replace | Ctrl+F in the editor, replace `1000` by `500` (Replace all) | Panel in the studio's colours; both `delay(1000)` become `delay(500)` | — |
| 37.4 | Two boards | Add a second Uno (A2), Edit sketch on each | Board box at the top left switches between A1.ino and A2.ino; Upload changes only the chosen board's Program | — |
| 37.5 | Main file stays .ino | Double-click `Blink.ino`, type `Blink.h` | Under the tabs: *The main file names the sketch and stays a .ino file.*; Enter does nothing | unit (edits) |
| 37.6 | 16 files | Add files until there are 16 | **+** greyed out, tooltip *A sketch has at most 16 files* | unit (schema) |
| 37.7 | File too large | Paste 120 000 characters into a file | Console *… A sketch file can be at most 100,000 characters. The last change was not saved.* | unit (edits) |
| 37.8 | Share link | Upload, then File ▸ Share link, open it in a private window | The copy has the sketch and runs the upload; with a large program: *The uploaded programs did not fit into the link …* | unit (share) |
| 37.9 | Export / import | Export .rsim, import it | Sketch, files and *Uploaded* status come back | unit (project v9) |
| 37.10 | Delete the board | Delete A1, then Edit ▸ Undo | Code panel: *No board in this circuit*; after Undo the sketch is back | unit (edits) |
| 37.11 | Undo an upload while running | Upload v2, Run, Upload v3, click the canvas, Ctrl+Z | *Undo: Upload sketch to A1.* and one *Circuit changed …* line; the board runs v2 | owner Day 37 + manual |
| 37.12 | Stale problems | Verify with an error, then type in that file | Marks move with the typing; Problems adds *· from the last compile; the sketch has changed since* | e2e (marks) |
| 37.13 | F8 | Two errors, cursor on line 1, press F8 twice | Cursor goes to the first, then the second error; a tooltip shows each message | — |
| 37.14 | Tabs by keyboard | Focus a file tab, ← →, F2, Delete | Moves between tabs; F2 renames; Delete removes (not the main file) | — |
| 37.15 | Low-end mode typing | Low-end mode on, type quickly for 20 s | No lag; keys processed in < 10 ms (measured Day 37: median 0.1 ms, max 6 ms) | — |
| 37.16 | Example offline | Disconnect the internet, open Arduino: Blink, Run | Blinks (built-in program); Upload says *… cannot be reached …*, Program unchanged | — |
| 37.17 | Console link with the panel closed | Close the Code tab, Verify via Ctrl+K *Verify sketch* with an error, click the Console line | Code panel opens at that line | e2e (console link) |
| 37.18 | Alt+8 | Press Alt+8 twice | Code panel closes, then opens again beside Canvas | — |
| 37.19 | Ctrl+/ | In the editor Ctrl+/ on a line; outside the editor Ctrl+/ | Comments / uncomments the line; outside, the keyboard shortcuts window | e2e |

# Day 38 — Serial Monitor and Serial Plotter

Local studio (`pnpm dev`); 38.3, 38.9 and 38.12 also need the local compile service (`pnpm compile:run`).
Examples: **9 · Arduino: Serial Monitor**, **10 · Arduino: Serial Plotter**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 38.1 | Run again after Stop | Example 9: Run, Stop, Run | The greeting appears a second time below the first (the text stays until Eraser), status back to *Serial.begin(9600) · sending and receiving* | — |
| 38.2 | Line endings | Example 9, Run; set *No line ending*, send `ab`; then *Both NL & CR*, send `cd` | `ab` comes back on the same line as the next text; `cd` ends its line (the `\r` is not shown) | unit (log) |
| 38.3 | Serial is off | Compile a sketch without `Serial.begin`, Run, open the Serial Monitor, send `x` | Status *Serial is off: the sketch has not called Serial.begin().* (orange); hint *Nothing was sent: A1's sketch does not read serial input …* | host test |
| 38.4 | Send only | Example 10, Run, Serial Monitor, send `x` | Status *Serial.begin(9600) · sending*; hint *Nothing was sent …* | — |
| 38.5 | Two boards | Two Unos running example 9's program; switch the board list in each panel | Each board has its own text and settings; the plotter follows the chosen board | — |
| 38.6 | Autoscroll off | Flood sketch (38.12), click the arrow, scroll up | The text stays where you scrolled while new lines arrive; arrow on again jumps to the end | — |
| 38.7 | Timestamps | Example 10, clock on | Lines `00:01.234 → sine:…`, about 47 ms apart | e2e (monitor) |
| 38.8 | 2 000 lines | Flood sketch for 10 s, scroll to the top | At most 2 000 lines kept; the oldest are gone | unit (log) |
| 38.9 | Named and unnamed curves | Sketch printing `Serial.print(a); Serial.print(" "); Serial.println(b);` | Curves *value 1* and *value 2* | unit (plot) |
| 38.10 | Nine curves | Sketch printing `a:1,b:2,…,i:9` | 8 curves; legend *+1 more not plotted (at most 8 curves)* | unit (plot) |
| 38.11 | Points in view | Example 10: 50 / 2 000 points | 50: about one period; 2 000: the last ~90 s (5 000 kept) | unit (plot) |
| 38.12 | Flood | Sketch: `Serial.begin(115200)`, then in loop `Serial.print("n:"); Serial.print(n % 1000); Serial.print(",square:"); Serial.println((n / 50) % 2); n++;`; monitor at 115200 | Studio stays smooth (no stutter while typing or dragging), Speed stays 100 %, no *bytes lost* line; plotter: n saw-tooth and square | measured Day 38 (0 long frames, 60 fps) |
| 38.13 | Wrong baud in the plotter | Example 10 with the monitor at 115200 | Plotter: *The sketch sends at 9600 baud …: the numbers cannot be read.*, no new points; *Use 9600* fixes it | — |
| 38.14 | Light theme | Example 10 in LIGHT | Curves and axes readable, colours from the light palette | — |
| 38.15 | Low-end mode | Low-end on, example 10 | The plotter still draws, about 8 times a second | measured Day 38 (7.8/s) |
| 38.16 | Shortcuts reveal | Serial Plotter behind Serial Monitor; Alt+0, Alt+0 | First press brings it to the front, the second closes it; the View menu checkbox closes it in one click | e2e (shortcuts) |
| 38.17 | Old saved layout | (Done Day 38) a layout saved before a panel existed | The new panel is added once and is still there after the next reload | e2e (studio) |

# Day 39 — Timers & PWM: analogWrite, tone(), motor speed

Local studio (`pnpm dev`); 39.6 and 39.12 also need the local compile service (`pnpm compile:run`).
Examples: **11 · Arduino: LED fade (PWM)**, **12 · Arduino: Melody (tone)**, **23 · Arduino: Motor speed (PWM)**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 39.1 | Every PWM pin | Sketch: `analogWrite(3, 32); analogWrite(5, 64); analogWrite(6, 128); analogWrite(9, 192); analogWrite(10, 1); analogWrite(11, 254);` Run, select A1 | D5 / D6 *frequency* 976.6 Hz, D3 / D9 / D10 / D11 490.2 Hz; duties 12.55 %, 25 %, 50 %, 75.29 %, 0.39 %, 99.61 % | unit (pwm) |
| 39.2 | 0 and 255 | Example 11, Pause at the very top (≈ 1.54 s) and bottom | No *PWM duty* rows (the timer is off the pin); D9 4.682 V / 0 V steady | unit |
| 39.3 | Oscilloscope | Example 11 + an oscilloscope, channel A on D9, COM on GND | A 490 Hz square wave between 0 and 4.68 V whose HIGH part grows and shrinks | — |
| 39.4 | Meter averages | Example 11 + multimeter (V) on D9 | Reads the mean (0.3 … 4.4 V, smooth), equal to *D9 average* within a few mV | owner half-1 test |
| 39.5 | Slow motion | RC charging (example *RC charging*) with a meter on C1, Run | The meter follows the charging curve (no 100 ms lag) | unit (watchAt) |
| 39.6 | Fast-PWM pin | Sketch `analogWrite(6, 128)`, Run | *D6 frequency* 976.6 Hz, *PWM duty* 50 % (as avr8js runs fast PWM: one timer tick short of the datasheet, ADR 034 §2) | unit |
| 39.7 | RGB LED by PWM | RGB LED on D9 / D10 / D11 (220 Ω each) with three analogWrite values | The colours mix steadily (eye average), no flicker | — |
| 39.8 | Melody sounds | Example 12, sound on (View ▸ Play buzzer sound) | Eight rising notes, then 1 s silence; *Sounds at* 262.6, 294.8, 330.7, 349.2, 393.1, 440.1, 494.1, 523 Hz | e2e (melody) |
| 39.9 | Active buzzer on a tone | Replace BZ1 by *Buzzer (active)* in example 12; then set R1 to 0 Ω | With 100 Ω: silent (2.85 V when HIGH, below its 3 V). With 0 Ω: it beeps at its own 2.3 kHz while notes play, whatever the note | — |
| 39.10 | Passive buzzer on DC | Passive buzzer straight on 5 V | Silent (no *Sounds at*), 30 mA | unit |
| 39.11 | Passive buzzer from a generator | Function generator, square 1 kHz 0–5 V, into a passive buzzer | *Sounds at* 1 kHz, you hear 1 kHz | — |
| 39.12 | Your own tone | Code panel: `tone(8, 1000); delay(500); noTone(8); delay(500);`, Upload, Run | *Sounds at* 1000 Hz (prescaler 32, OCR 249) half the time | — |
| 39.13 | Motor dead zone | Example *Arduino: Motor speed (PWM)*, watch M1 | Below ≈ 20 % duty almost still (117 rpm), ≈ 5180 rpm at 49 %, ≈ 7870 rpm at full | example check (5180 rpm) |
| 39.14 | Free motor | Example *Arduino: Motor speed (PWM)*, M1 load 0 % | Near full speed at almost any duty (DCM physics, manual 9.8) | — |
| 39.15 | Motor run speed | Example *Arduino: Motor speed (PWM)*, Run for 20 s | *Speed* in the status bar below 100 %, about 20–30 % (ADR 036 §1); the program's time exact | — |
| 39.16 | Low-end mode | Low-end on, example 11 | The LED still fades smoothly | — |
| 39.17 | Light theme | Examples 11 and 12 in LIGHT | Glow, sound waves and Inspector rows readable | — |

# Day 40 — ADC: analogRead, analogReference, sensors

Local studio (`pnpm dev`); 40.3–40.7 also need the local compile service (`pnpm compile:run`).
Examples: **13 · Arduino: Potentiometer (analogRead)**, **14 · Arduino: Night light (LDR)**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 40.1 | Knob to number | Example 13, slider at 0 / 25 / 50 / 75 / 100 % | 0 / 256 / 512 / 768 / 1023, the meter agrees | owner half-1 test, e2e |
| 40.2 | Meter load | Example 13, M1 *Input resistance (V)* 10M, 50 % | 511, 2.499 V | owner half-1 test |
| 40.3 | INTERNAL reference | Example 13 sketch with `analogReference(INTERNAL);` in setup, Upload, slider 10 % | *A0 reference* 1.1 V, *A0 analogRead* 465; from 22 % on 1023 | unit |
| 40.4 | EXTERNAL reference | As 40.3 with EXTERNAL, A1 3V3 wired to AREF, slider 10 % | *A0 reference* 3.3 V, 155; no warning | unit |
| 40.5 | AREF short circuit | 3V3 wired to AREF, sketch without analogReference | Console, red: *A1's AREF pin is wired to 3.3 V, but the sketch reads with the DEFAULT reference …*, once per run | unit |
| 40.6 | AREF missing | EXTERNAL in the sketch, AREF unwired | Console: *… but nothing drives its AREF pin …*; readings 1023 | unit |
| 40.7 | Six channels | Sketch reading A0 to A5, a different divider on each | Six pairs of rows, each its own value | – |
| 40.8 | Unwired pin | Example 13, delete the wire at A0 | *A0 analogRead* 0, steady (a real board wanders) | – |
| 40.9 | No false warning | Example 13 at 50 % for 10 s | No *HIGH or LOW* message for A0 in the Console | unit, e2e |
| 40.10 | Fast signal | Function generator, sine 50 Hz, 2.5 V ± 2 V on A0, example 13's program, Serial Plotter | *value* between about 102 and 921, never outside | unit (200 Hz) |
| 40.11 | Night light range | Example 14, light 1 / 10 / 100 / 1000 lx | 170 / 512 / 853 / 984; the LED brighter the darker | example checks, e2e |
| 40.12 | PWM into an RC filter, read back | D9 → 10 kΩ → 10 µF → A0, sketch `analogWrite(9, 128)` and print `analogRead(A0)` | Settles near half of the D9 HIGH level after 0.5 s, a few steps of ripple | – |
| 40.13 | Reset board | Example 13, Reset board while it runs | The rows are gone for a moment, then back | – |

# Day 41 — Interrupts and timing

Local studio (`pnpm dev`); checks with a sketch also need the local compile service (`pnpm compile:run`).
Example: **24 · Arduino: Button interrupt (debounce)**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 41.1 | RISING and FALLING | Example *Arduino: Button interrupt (debounce)*, sketch with `CHANGE` replaced by `FALLING`, Upload, Run, press once | *changes* 4 for a press and 3 more for letting go | unit (edges) |
| 41.2 | No debounce | `QUIET_US = 0`, Upload, Run, press and let go once | *press* 4 with `changes:7`, then 7 with `changes:14` | measured Day 41 |
| 41.3 | Longest bounce | SW1 *Contact bounce* 50m, Run, press once | `press:1,changes:4` (the line is printed 20 ms after the press, while it still bounces); letting go is not counted | — |
| 41.4 | Bounce limit | Type 60m in *Contact bounce* | Refused: at most 50 ms | — |
| 41.5 | Bounce on the NC button | Replace SW1 by *Push button (NC)*, bounce 5m, Run, let go and press | Counted when it is let go (the contact makes) | — |
| 41.6 | Bounce on the scope | Oscilloscope channel A on D2, COM on GND, 1 ms/div, press | LOW at once with three short HIGH pulses within 5 ms, then steady LOW | — |
| 41.7 | Pin-change interrupt | Sketch with `PCICR \|= 4; PCMSK2 \|= 128;` and `ISR(PCINT2_vect)` toggling D13; square 1 Hz, 0–5 V on D7 | D13 changes with every edge | unit (333 Hz) |
| 41.8 | pulseIn | `Serial.println(pulseIn(7, HIGH));`, square 333 Hz, 0–5 V on D7 | 1490 to 1496 | measured Day 41, unit |
| 41.9 | Undo of the bounce | Change *Contact bounce*, Ctrl+Z | Back to the old value; Run starts again | — |
| 41.10 | BOM | Example *Arduino: Button interrupt (debounce)*, export the BOM | The push button's details name *Contact bounce 5 ms* | — |
| 41.11 | Low-end mode | Low-end on, example *Arduino: Button interrupt (debounce)*, press quickly ten times | *press* counts 10 | — |

# Day 42 — I2C and SPI devices: the SSD1306 OLED

Local studio (`pnpm dev`); checks with a sketch also need the local compile service (`pnpm compile:run`).
Examples: **26 · Arduino: OLED text (I2C)**, **27 · Arduino: OLED with a library (SPI)**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 42.1 | Swapped I2C wires | Example *Arduino: OLED text (I2C)*, exchange the wires at A4 and A5, Run | Dark; Console: *… SDA and SCL of DS1 are swapped …* | unit |
| 42.2 | No supply | Example *Arduino: OLED text (I2C)*, delete the wire at VCC, Run | Dark; Console: *… wire VCC and GND of DS1* | unit |
| 42.3 | Swapped SPI wires | Example *Arduino: OLED with a library (SPI)*, exchange the wires at 11 and 13, Run | Dark; Console: *… CLK and MOSI of DS1 are swapped …* | unit |
| 42.4 | Held in reset | Example *Arduino: OLED with a library (SPI)*, RES wired to GND instead of pin 8, Run | Dark; Console: *… RES of DS1 is LOW, which holds it in reset …* | unit |
| 42.5 | Pixel colour | Example *Arduino: OLED text (I2C)*, DS1 *Pixel colour* Blue, then Yellow and blue, Run | Blue pixels; the top 16 rows yellow, the rest blue | — |
| 42.6 | On the breadboard | Example *Arduino: OLED with a library (SPI)*, Breadboard tab, place DS1 from *Not on the breadboard*, Run | The same picture on the blue module, seven pins GND VCC CLK MOSI RES DC CS | e2e (I2C) |
| 42.7 | Adafruit's I2C example | Arduino IDE ▸ Adafruit SSD1306 ▸ ssd1306_128x64_i2c in the Code panel of example *Arduino: OLED text (I2C)*, DS1 address 0x3D, Upload, Run | Adafruit splash screen, then lines, rectangles, circles, text, falling stars | measured Day 42 |
| 42.8 | Adafruit's software SPI | ssd1306_128x64_spi: MOSI 9, CLK 10, DC 11, CS 12, RES 13 | The same pictures, below real time while drawing | measured Day 42, unit |
| 42.9 | Rotated display | Example *Arduino: OLED text (I2C)*, rotate DS1 with R, Run | The picture turns with the part | — |
| 42.10 | Low-end mode | Low-end on, example *Arduino: OLED with a library (SPI)*, Run for 20 s | The seconds count on, no freeze | — |
| 42.11 | Unknown library | Example *Arduino: OLED text (I2C)*, sketch with `#include <Keypad.h>`, Verify | An error at that line; the board keeps its program | — |

# Day 43 — Libraries: Servo, LCD, the Libraries window

Local studio (`pnpm dev`) and the local compile service (`pnpm compile:run`).
Examples: **15 · Arduino: Servo and knob**, **16 · Arduino: LCD text (I2C)**; the others from
**Code ▸ Libraries ▸ Example**, each needs **Upload** before Run.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 43.1 | Servo current while turning | Example 15, Run, M1 selected, drag RV1 from 0 to 100 % | *Supply current* about 160 mA while the arm turns, about 6 mA when it has arrived | unit (156 / 6 mA) |
| 43.2 | Servo supply | Example 15, delete the wire at V+, Run | The arm stays at 90° | unit (3 V) |
| 43.3 | Servo on the breadboard | Example 15, Breadboard tab, Run, drag RV1 on the Canvas | The arm on the breadboard turns too | e2e |
| 43.4 | Green display | Example 16, DS1 *Backlight* green, Run | Dark text on green | — |
| 43.5 | Library search | Libraries, type `temperature` | DHT sensor library and DallasTemperature, both *No part yet* | e2e (other words) |
| 43.6 | Add to a header file | Example 8, Code, + file `motor.h`, Libraries, Add *Servo* | `#include <Servo.h>` below `#include <Arduino.h>` in motor.h, Blink.ino unchanged | unit |
| 43.7 | Stepper | Example of *Stepper*, Upload, Run | Always two LEDs on, two steps a second; Serial Monitor: *Forwards*, 10 s later *Back* | CI (LED pairs) |
| 43.8 | Clock | Example of *RTClib*, Upload, Run, Serial Monitor | `2027-01-01 12:00:00`, a new line every second | CI |
| 43.9 | Button without bounces | Example of *Bounce2*, Upload, Run, press SW1 three times | *Presses: 1*, *2*, *3*; LED on, off, on | CI (two presses) |
| 43.10 | Sensors without a part | Examples of *DHT* and *DallasTemperature*, Upload, Run, Serial Monitor | *No answer from the sensor on pin 2.* and *No sensor on pin 2.* | CI |
| 43.11 | Twelve projects open | With 12 tabs open, Libraries, Example | Console: too many projects; the window stays open, nothing is lost | — |
| 43.12 | Low-end mode | Low-end on, example 15, Run, drag RV1 | The arm follows | — |

# Day 44 — Arduino Nano and Mega 2560

Local studio (`pnpm dev`); checks with a sketch also need the local compile service (`pnpm compile:run`).
Examples: **28 · Arduino Nano: button and LED**, **29 · Arduino Mega 2560: button and LED**.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 44.1 | A7 on the Nano | Nano with a potentiometer 5V – wiper to A7 – GND at 50 %, sketch `Serial.println(analogRead(A7))`, Upload, Run | 512 | measured Day 44 (chip) |
| 44.2 | A6 is no digital pin | Example *Arduino Nano: button and LED*, `pinMode(A6, OUTPUT); digitalWrite(A6, HIGH);` in setup, Upload, Run | A6 stays at 0 V, no row for it in the Inspector | — |
| 44.3 | The Nano's second GND | Breadboard: jumpers from the upper GND to a resistor, the lower GND free, LED circuit on D13 | The LED blinks: both GND pins are one | unit |
| 44.4 | I2C on the Mega | Mega, LCD 16×2: SDA to 20, SCL to 21; sketch of example 16, Upload, Run | *Hello, RoboSim!* | CI |
| 44.5 | I2C on the wrong pins | As 44.4 with SDA to A4 and SCL to A5 | Empty display; the Console says that nobody answers or what to wire | — |
| 44.6 | PWM on pin 44 | Mega, `analogWrite(44, 128)`, multimeter on 44 | About half of the HIGH level; Inspector: D44 frequency 490.2 Hz | unit, measured Day 44 |
| 44.7 | Interrupt on pin 21 | Mega, button from 21 to GND, sketch of example *Arduino: Button interrupt (debounce)* with `BUTTON = 21` | Each press counted once | measured Day 44 (chip) |
| 44.8 | A program for the wrong board | Mega, Program *From file*, a .hex compiled for an Uno, Run | It starts, but its pins do not do what the sketch says (as on a real Mega); no crash | — |
| 44.9 | A Mega .hex on an Uno | A .hex over 32 KB on an Uno | *… does not fit in the chip's 32 KB flash* | unit |
| 44.10 | Rotate the Mega | Select A1, R four times | All 77 pins keep their wires; back where it was | — |
| 44.11 | Two boards | An Uno and a Mega in one circuit, both *Serial echo* | The Serial Monitor lists both; each greets with its own name | unit (greeting) |
| 44.12 | Low-end mode | Low-end on, example *Arduino Mega 2560: button and LED*, Run, press SW1 | The LED follows | — |

# Day 45 — Logic Analyzer

Local studio (`pnpm dev`). Example 13, *Arduino: Potentiometer (analogRead)*, unless another one is named.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 45.1 | Very narrow PWM | RV1 at 1 %, Run | D9: 490.2 Hz, below 1 % HIGH; thin lines, none missing | — |
| 45.2 | Dense signal | Zoom out until 2 s are on screen | D9 is an even shaded band; the row still says 490.2 Hz | unit |
| 45.3 | A bouncing contact | Example *Button interrupt*, Run, hold the picture, press SW1 first, zoom in on D2 | Several narrow pulses within about 5 ms at the press | — |
| 45.4 | A tone | Example 12 *Melody*, Run | D8: 262.6 Hz, 50 % at the first note | CI (tone) |
| 45.5 | Step in Blink | Example 8, Stop, then ▷\| three times | D13 HIGH at the start, LOW and HIGH 1 s apart; A–B 1 s | — |
| 45.6 | Nothing changes | Example *button and LED*, ▷\| until no pin moves | It pauses; Console: *none of the pins shown changed for now* | unit |
| 45.7 | Mega | Example *Arduino Mega 2560: button and LED*, Pins | 70 pins, the list scrolls | — |
| 45.8 | Two boards | An Uno and a Nano, both *Blink* | The panel's Board list switches between them, each with its own lines | — |
| 45.9 | Keyboard only | Tab to the timeline; arrows, +, −, N, End, Esc | Moves, zooms, steps, follows live, removes the cursors | — |
| 45.10 | Low-end mode | Low-end on, Run | The lines follow more slowly, the numbers are the same | — |
| 45.11 | Dark and light theme | Switch while it runs | Lines, grid and cursors change colour at once | — |
| 45.12 | A long run | Run for 5 minutes | The page stays smooth; memory in the browser's task manager does not keep growing | measured Day 45 (30 s) |

# Day 46 — Raspberry Pi Pico and MicroPython

Local studio (`pnpm dev`). Example *Raspberry Pi Pico: Blink in Python*, unless another one is named.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 46.1 | A program that ends | main.py only `print("Hello")`, Upload, Run | Serial Monitor: *Hello*, then the MicroPython banner and `>>>` | unit |
| 46.2 | A question | main.py `n = input("Name? ")` and `print("Hi", n)`, Run, type a name, Enter | *Hi* and the name | measured Day 46 (chip) |
| 46.3 | A mistake in a second file | `lamp.py` with an unknown name in a function, called from main.py | The mark is in lamp.py; the message says *called from main.py line …* | unit |
| 46.4 | A syntax error | Delete a `:` after `while True`, Upload | *SyntaxError: invalid syntax* at that line; the LEDs stay dark | unit |
| 46.5 | A file kept over Reset | main.py that appends a line to `log.txt` and prints it all; **Reset board** twice, then Stop and Run | One line more each time; after Stop one line again | unit |
| 46.6 | `machine.reset()` | `led.on()`, `sleep(1)`, `machine.reset()` in main.py | The program starts again every second; *t* goes on | unit |
| 46.7 | Interrupt | Example *Raspberry Pi Pico: Button in Python*, main.py with `button.irq(handler=…, trigger=Pin.IRQ_FALLING)` that toggles the LED | Each press toggles it once | — |
| 46.8 | Timer | `Timer().init(freq=2, mode=Timer.PERIODIC, callback=…)` toggling the LED | 1 Hz blink while the prompt answers | — |
| 46.9 | 5 V on a pin | A wire from VBUS to GP2, Run | Red Console message naming GP2 and 3.3 V | unit |
| 46.10 | Pull-down | `Pin(14, Pin.IN, Pin.PULL_DOWN)`, SW1 from GP14 to 3V3 | 0 V open, 3.3 V pressed | — |
| 46.11 | PWM as a servo pulse | Servo motor: signal to GP15, V+ to VBUS; `freq(50)`, `duty_u16(4915)` | About 90° (1.5 ms) | measured Day 46 (pulse) |
| 46.12 | Pico and Uno together | Both in one circuit, both Blink | Both blink; Code and Serial Monitor list both | — |
| 46.13 | Offline | Open example *Raspberry Pi Pico: Blink in Python* and Run once, switch the network off, Stop, Run | It runs: the firmware is in the browser | — |
| 46.14 | Breadboard | Place A1, R1, LED1 on the breadboard, add the jumpers offered, Run | *Matches the schematic*, the LED blinks there too | unit (fit) |
| 46.15 | Low-end mode and themes | Low-end on, then light and dark | The LED on the board is visible in both | — |
| 46.16 | Share link | File ▸ Share for a project with main.py and lamp.py | The link opens with both files and runs | CI (examples) |

---

# Day 47 — Arduino sketches on the Pico

Local studio and compile service (`pnpm dev`, `pnpm compile:run`). Example
*Raspberry Pi Pico: Servo, in Python and in C++*, unless another one is named.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 47.1 | tone() | Example 12, *Melody*, sketch on a Pico: buzzer from GP8 through R1 to GND | The same scale as on the Uno; Logic: GP8 261.6 Hz for the first note | CI (compile) |
| 47.2 | Interrupt | Example *Button interrupt*, sketch on a Pico: SW1 from GP2 to GND, LED on GP13 | One count for each press, none at the start | CI (compile) |
| 47.3 | The narrower servo | In ServoKnob.ino `servo.attach(SIGNAL);` without the two numbers, Upload, knob 0 and 100 % | Pulses 1.000 and 2.000 ms; the arm only from 44° to 141° | CI (compile, one angle) |
| 47.4 | Lost greeting | `Serial.println("Hi");` in setup(), then with `while (!Serial);` before it | Nothing at first; *Hi* with the second | CI (compile) |
| 47.5 | A library with I2C | Libraries window with the Pico's sketch open | *Wire*, *SPI*, the LCD and OLED libraries say that nothing answers them on a Pico yet | CI (e2e) |
| 47.6 | A second file | `lamp.h` beside Blink.ino with `const int LAMP = 15;`, included, Upload | Compiles; LED1 blinks | — |
| 47.7 | Share link | File ▸ Share after editing both programs | The link opens with both; C++ asks for Upload again | unit |
| 47.8 | A PIO program in Python | main.py with `@rp2.asm_pio` and `rp2.StateMachine(…, freq=100_000)` | Logic: exact pulses on its pin | unit |
| 47.9 | detach() | `servo.detach()` after 2 s | No short last pulse; the arm stays | — |

---

# Day 48 — Block coding

Local studio and compile service (`pnpm dev`, `pnpm compile:run`). Example *Blocks: Blink*, unless another one
is named; Code panel maximized.

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 48.1 | A variable's life | Variables ▸ New variable… "speed"; use it; in its menu rename it to "my speed", then delete it | C++: `speed`, then `my_speed` with the real name beside it; deleting asks first | CI (naming) |
| 48.2 | Bangla name | A variable called আলো, used in a block, Upload | Compiles; `long value = 0;  // আলো` | unit |
| 48.3 | Copy and paste | Click a wait block, Ctrl+C, Ctrl+V; drag the copy in | One more `delay` | — |
| 48.4 | Loose block | Drag a block out onto the empty view | It looks faded, its C++ line is gone; Ctrl+Z brings it back | unit |
| 48.5 | The bin | Drag a block onto the bin; open the bin with a click | Gone; the bin offers it again | — |
| 48.6 | Another board | Program with *dim pin 9* on an Uno; the same on a Pico | The Pico's menu lists GP pins, 9 is GP9 | unit |
| 48.7 | Hints | *Switch pin 1* and a Serial block; *button on pin 13* and *switch pin 13* | A yellow sign on each, with the reason | unit |
| 48.8 | Sound | *Play note* C4 to C5 on pin 8, buzzer of example 12 | The scale; Logic shows 262.6 Hz for C4 | CI (compile) |
| 48.9 | Light and dark | Switch the theme with a drawer open | Colours change at once, the program stays | — |
| 48.10 | Share link | File ▸ Share with a block program, open it in another browser | The blocks are there; Upload asks for a compile | CI (examples) |
| 48.11 | A long program | 100 wait blocks (copy and paste), Low-end on | Dragging stays smooth | — |
| 48.12 | Two boards | An Uno with blocks and a Pico with Python in one circuit; change the board in the panel's menu | Each shows its own program | — |

---

# Day 49 — Example sketches

Local studio and compile service (`pnpm dev`, `pnpm compile:run`). Each example is opened from File ▸ Examples….

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 49.1 | Colour mixer | *Colour mixer (RGB LED)*, Run; RV1 100 %, RV2 100 %, RV3 0 % | LED1 yellow; the three numbers as curves in the Serial Plotter | CI (golden trace) |
| 49.2 | Counter | *Counter on a 7-segment display*, Run, press SW1 ten times, one press long | 0 to 9, then 0 again; the long press counts once | CI (golden trace) |
| 49.3 | Reaction game | *Reaction game*, Run, Serial Monitor; press too early, then at the light | *Too early!*, then *… ms, best …* | CI (golden trace) |
| 49.4 | Time begins anew | *Staircase light*, Run, press SW1 at about 0 s and again after 2 s | The lamp goes out 3 s after the second press | CI (golden trace) |
| 49.5 | No compile service | Stop the compile service, open *Traffic light*, Run | The circuit does not start; the Console says that the service does not answer | — |
| 49.6 | Edited, not uploaded | *Traffic light*, Run, Stop, change 3000 to 500, Run | It still runs the old times; the Code panel says *Edited since the upload* | unit |
| 49.7 | Share link | *Traffic light*, Run once, File ▸ Share, open it in another browser, Run | It starts without compiling, or compiles first when the link was too long for the program | CI (examples) |
| 49.8 | Unused relay contact | Any circuit with a relay, NC left open | No warning about NC; an unconnected COM still gives one | unit |

---

# Day 51 — Virtual ESP32, test page

Studio at `/esp32-preview` (`pnpm dev`).

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 51.1 | Printing without a pause | Sketch *Printing without a pause*, Run, wait 10 s | Numbers run by, the page stays smooth; the first line of the sketch, before `begin`, is not printed | unit (115200 baud = 11520 characters a second) |
| 51.2 | Another sketch while one runs | *Hello world*, Run, choose *A crash* | The first sketch stops | — |
| 51.3 | Hidden tab | *Hello world*, Run, another tab for 30 s, back | It still runs; no error | unit (watchdog) |

---

# Day 52 — Virtual ESP32, your own sketch

Studio at `/esp32-preview` and compile service (`pnpm dev`, `pnpm compile:run`).

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 52.1 | Text is kept | Change *Your own sketch*, choose *Hello world*, then *Your own sketch* again | The change is still there | — |
| 52.2 | Fast switching | `delay(500)` → `delay(2)` twice, Run | The LED glows at half brightness, it does not flicker | unit |
| 52.3 | No compile service | Stop the compile service, Run | *The compile service cannot be reached…* | unit |
| 52.4 | A library that does not fit | First line `#include <OneWire.h>`, Run | *A library that this sketch includes does not work on the virtual ESP32* | unit |

---

# Day 53 — ESP32 board in the studio

Studio (`pnpm dev`) and compile service (`pnpm compile:run`).

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 53.1 | Strapping pins | Example *ESP32: Blink*, wire IO0 to GND, Run; then IO12 to 3V3 instead, Run | *A1 pin IO0 is LOW (0 V) when the board starts…*; *A1 pin IO12 is HIGH (3.3 V) when the board starts…* | unit |
| 53.2 | Flash pins | Example *ESP32: Blink*, wire the LED to IO9, Run | *A1 pin IO9 belongs to the board's own flash memory…* | unit, e2e |
| 53.3 | Pull-up on GPIO 35 | Sketch with `pinMode(35, INPUT_PULLUP);`, Upload, Run | *A1 pin IO35 has no pull resistor…* | unit, e2e |
| 53.4 | Saved upload | Upload a sketch on the ESP32, reload the page, Run | It runs without compiling again | e2e |
| 53.5 | Libraries on the ESP32 | ESP32 with a sketch, Libraries | *Not available on the virtual ESP32 yet.* and a grey Add on all but ESP32Servo, Bounce2, Stepper, LiquidCrystal; *Servo* names ESP32Servo | unit (list) |
| 53.6 | Blocks on the ESP32 | ESP32, *Start with blocks*, Upload, Run | The default program blinks the board's LED; the pin lists show IO4, not IO6 | unit |
| 53.7 | Serial speed | New ESP32, Serial Monitor (Alt+9) | 115200 baud; an Uno: 9600 | e2e |

---

# Day 54 — ESP32 PWM and servo

| # | Check | Steps | Expected | Automated |
|---|---|---|---|---|
| 54.1 | `analogWrite` at the top | Example *ESP32: LED fade (PWM)*, sketch with `analogWrite(4, 255);`, Upload, Run | IO4 steady at 3.119 V, LED1 6.006 mA, no PWM rows | unit |
| 54.2 | `digitalWrite` on a PWM pin | `analogWrite(4, 128); digitalWrite(4, LOW);` | The LED stays half bright; *digitalWrite(4, …) does nothing: GPIO 4 has PWM…* | unit |
| 54.3 | Very fast PWM | `ledcAttach(4, 1000000, 4); ledcWrite(4, 8);` | LED half bright; *PWM at 1000000 Hz is too fast to follow…*; the page stays quick | unit |
| 54.4 | Two frequencies on one timer | `ledcAttachChannel(4, 1000, 8, 0); ledcAttachChannel(5, 50, 8, 1);` | *GPIO 4 and GPIO 5 now both have 50 Hz…* | unit |
| 54.5 | Fade by itself | `ledcAttach(4, 5000, 8); ledcFade(4, 0, 256, 2000);` in setup | The LED gets brighter for 2 s and stays on | unit |
| 54.6 | Servo.h on an ESP32 | Example *ESP32: Servo sweep*, first line `#include <Servo.h>`, Upload | *An ESP32 uses another servo library: write #include <ESP32Servo.h>…* | unit, compile test |
| 54.7 | Blocks | ESP32, blocks *turn the servo on pin 18* and *dim pin 4*, Upload, Run | Both work; the C++ side shows ESP32Servo.h; IO34 is not in the lists | unit |
| 54.8 | Slow blink | Example *ESP32: Blink*, select A1 | *LED on the board* is 0 % or 100 %, never between | unit, e2e |
