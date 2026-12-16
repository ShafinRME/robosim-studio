# ADR 014 — Transient analysis: companion models, adaptive time step

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-11-30 (Day 18)

## Context
Days 15–17 find the DC operating point: where a circuit settles. Day 18 adds **time**: a capacitor
charging, an inductor's current building up, an RLC circuit ringing. "Done when": RC / RL / RLC
match their analytic curves. Days 19–21 build on it (multimeter and current dots, oscilloscope and
function generator, interactive parts), so the engine must be accurate, fast enough to run live in the
simulation worker (ADR 006), and robust (never NaN, plain words when it cannot continue).

## Options
- **Integration:** (A) backward Euler only (simple, very stable, but damps oscillations: an LC tank
  dies out on screen); (B) **trapezoidal, with backward Euler for the first step** (proposed: SPICE's
  default; second-order accurate, keeps the energy of an LC tank; BE only where trapezoidal could
  ring); (C) Gear / BDF2 (also good; trapezoidal is the textbook method students meet).
- **Time step:** fixed (simple, but either slow or inaccurate) or **adaptive with a local-truncation-
  error estimate** (proposed).
- **Start:** (A) from the DC operating point (SPICE's default: nothing happens until a source
  changes — and our sources are constant until Day 20); (B) **from initial conditions: the circuit is
  switched on at t = 0** (proposed), capacitors at their *Initial voltage* (default 0 V), inductors
  at their *Initial current* (default 0 A). This is what a learner expects when they press Run, and it
  is what the RC / RL / RLC step responses describe. The live DC results stay what they are: the
  state the circuit settles to (t → ∞), so the two views agree after a while.

## Decision

### 1. Companion models (`Device.stampTransient`, ADR 007 interface)
- **Capacitor** C: trapezoidal i(n+1) = (2C/h)·(v(n+1) − v(n)) − i(n), backward Euler
  i(n+1) = (C/h)·(v(n+1) − v(n)): a conductance plus a current source. State: v, i. At DC it is open
  (no `dcPaths`).
- **Inductor** L with series resistance Rs (every real coil has some; > 0, default 0.1 Ω): one branch
  current, V(a) − V(b) = Rs·i + L·di/dt, discretised the same way. At DC it is a resistor Rs — so an
  inductor straight across a supply is a short-circuit warning, never an unsolvable loop. State: i, v.
- A device with `stampTransient` uses it instead of `stamp` during the transient; `accept` stores the
  new state after each accepted step; `report(solution, state)` gives the capacitor current from its
  state (0 at DC).

### 2. Time stepping (`circuit/transient.ts`)
- Each time point is a Newton solve (ADR 013) starting from the previous solution; the matrix
  ordering is computed once and reused for the whole run.
- **First step backward Euler, then trapezoidal.**
- **Adaptive step:** the corrected solution is compared with a predictor extrapolated from the last
  accepted points; the step is accepted when that error is below 1e-5 × the value + 1 µV (1 nA for
  currents), and the next step is scaled by 0.9·(tolerance / error)^(1/3), between ¼× and 2×.
  A step whose Newton solve fails is retried at ⅛ of its size.
- **Limits:** the step never exceeds the requested output interval (so nothing between two outputs
  is skipped) and never goes below 1e-15 s; if it would, the run stops with the plain message "The
  simulation could not continue at t = 1.23 ms." naming the non-linear parts (as ADR 013).
- **t = 0:** a backward-Euler solve with a vanishing step (1e-12 × the output interval) gives the
  node voltages consistent with the initial conditions, without moving time.
- API: `createTransient(netlist, lookup)` → checks (ADR 012) → a stepper with `advanceTo(time)`,
  `time`, and readouts (nets and parts, as the DC result, plus the time). Pure and synchronous, so
  tests run it directly and the simulation worker (ADR 006) runs it as a model.

### 3. In the studio (Day 18 Step 5)
**Run** starts the transient from t = 0 in the simulation worker; the scheduler (ADR 006) asks for
`advanceTo(t)` each step (adaptive steps inside), and the canvas, Inspector and LED glow show the
values at that time (~30 Hz). **Stop** returns to the live DC results. Waveforms are Day 20.

## Consequences
- Circuits now evolve in time: RC / RL / RLC, LED fading in through a capacitor, later the oscilloscope.
- Accuracy is controlled, not fixed: smooth parts of a curve take big steps, fast edges small ones.
- The inductor's series resistance is a small, honest departure from the ideal textbook part; tests
  that compare with ideal formulas include it in R.
