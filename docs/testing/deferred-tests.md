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
