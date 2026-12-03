# ADR 016 — Instruments II: oscilloscope and function generator

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-12-02 (Day 20)

## Context
Day 19 gave the multimeter (one number). Day 20 adds the two instruments that show **time**: a
**function generator** (sine, square, triangle, PWM) that drives a circuit, and a 4-channel
**oscilloscope** with timebase and trigger that shows it. "Done when": the scope shows an RC circuit
charging correctly. Later labs (Arduino pins, PWM motor drives, sensors) reuse both.

## Options
- **Chart:** uPlot (MIT, ~50 KB, no dependencies, canvas, made for fast time series), Chart.js
  (MIT, heavier, slower with 10⁵ points), our own canvas code (full control, but a lot to get right:
  axes, HiDPI, resize). **uPlot** — it is what the plan names, and it is fast enough to redraw 4 × 10⁴
  points 30 times a second on a low-end laptop.
- **What the scope sees:** (A) the snapshots the studio already gets (~30 a second) — far too few for
  a 1 kHz signal; (B) **every accepted solver step** — exact, and the adaptive step already puts
  points where the signal changes (proposed).
- **Scope settings (timebase, V/div, trigger):** UI-only state (lost with the project), or **part
  properties** (saved with the project, undoable, visible in the Inspector) that do **not** restart
  the simulation (proposed: a property may be marked *display*; display properties never reach the
  solver, so changing them only redraws).

## Decision

### 1. Function generator (`source.function-generator`, designator `XFG`)
- Pins **+** and **−**; an ideal voltage source whose value follows a waveform: **sine**, **square**,
  **triangle**, **PWM**; properties *Frequency* (1 kHz), *Amplitude* (peak, 1 V), *Offset* (0 V),
  *Duty cycle* (PWM, 50 %). Square swings offset ± amplitude; PWM switches between offset and
  offset + amplitude (logic-style pulses).
- `Device.stampTransient` receives the time of the step's end. At a jump the value is the one from
  **before** the jump (left limit): a circuit "switched on at t = 0" starts with the generator low and
  the first edge comes right after t = 0, as on the bench.
- **Edges are hit exactly:** a device may report its next *breakpoint* (`nextBreakpoint(t)`, for
  square / PWM edges and triangle corners). The transient never steps over one; after it, the solver
  restarts like at t = 0 (backward Euler, a tiny first step, fresh error history), as SPICE does.
- **DC result** (live results without Run): the waveform's average (offset for sine, square and
  triangle; offset + duty × amplitude for PWM) — what a DC meter would show.
- **Time scale of Run** with a periodic source: about five periods of the slowest generator on screen
  (ADR 014's settling look-ahead never settles for a periodic circuit).

### 2. Oscilloscope (`instrument.oscilloscope`, designator `XSC`)
- Pins **A, B, C, D** (channels) and **COM** (the reference, ADR 015 §1). Each channel is a 10 MΩ
  input to COM (a standard ×10 probe; 0.01 % on a 1 kΩ circuit, and 100× better conditioned than
  1 GΩ next to large capacitances); a channel left unconnected is not a warning and shows no trace.
- Settings are display properties: *Time / div* (1-2-5, 1 µs … 1 s), *Volts / div* and *Position* per
  channel, *Trigger* source (A–D), slope (rising / falling), level, and mode **Auto** (free-runs when
  nothing triggers), **Normal** (waits for a trigger), **Single** (holds the first triggered sweep).
- 10 horizontal divisions, trigger point one division from the left (so the edge and what follows
  are both on screen); 8 vertical divisions. The trigger has **hysteresis** of 1 % of a division (the
  signal must pass the level by that much), as on a real scope: an RC that starts a hair above 0 V
  (the solver's 5 nV at t = 0) still triggers on a 0 V rising edge.
- The trigger search remembers where it got to, so each redraw only looks at new samples; the
  control strip is memoised (measured: Run with a scope went from 12–19 to 55 fps in the development
  build).
- **Data path:** the transient records the readouts of traced parts at every accepted step
  (`run.trace(ids)`, `run.takeTrace()`, capped at 100 000 points between reads). The simulation
  worker sends what was recorded with each snapshot; the studio keeps a rolling buffer (the last
  ten screens of circuit time) per scope and picks the window by the trigger (pure functions in
  `@robosim/core`, unit-tested).
- **Display:** an *Oscilloscope* panel (a tab beside the Console) with the screen (uPlot, our
  channel colours `--ch1 … --ch4`) and the controls. Without Run it shows each channel's DC value as a
  flat trace and says "Press Run to see signals change over time".

### 3. Never freeze
One `advanceTo` may take at most 50 000 solver steps. A pathological circuit (found by the random-
circuit test: a capacitor with one plate open, held only by a 1 GΩ input, next to a 1 MV source)
stops with "The simulation could not continue at t = …: it needs too many tiny time steps" instead of
freezing Run; ordinary circuits need a few hundred steps per screen update.

## Consequences
- New dependency `uplot` (MIT, no dependencies) in `apps/web` only.
- `Device.stampTransient` gains a `time` argument; existing parts ignore it.
- Display properties are kept in the project and the Inspector, but are stripped from the circuit
  input, so the live DC results and Run are not recomputed when only a scope setting changes.
