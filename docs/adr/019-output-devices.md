# ADR 019 — Output devices: DC motor, buzzer, relay, displays

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-12-09 (Day 23)

## Context
Day 23 adds the parts a circuit drives: a DC motor, an active buzzer, a relay, a 7-segment display
and an RGB LED. "Done when": the motor's speed follows its voltage. The motor and relay are the
first parts that are partly mechanical; the motor is reused by the control lab (PID speed control),
the robot labs and hardware-in-the-loop later, so its model must be physically right, set up from
the numbers a datasheet gives, and cheap.

## Decisions

### 1. DC motor: electrical + mechanical model, datasheet parameters
- Equations of a permanent-magnet DC motor: `V = R·i + L·di/dt + k·ω` and
  `J·dω/dt = k·i − T_c·sgn(ω) − T_load·sgn(ω) − b·ω`.
- **Parameters a learner can read off a datasheet:** rated voltage, no-load speed and current,
  stall current, winding inductance, mechanical time constant. Derived: `R = V/I_stall`,
  `k = (V − I₀·R)/ω₀`, `J = τ_m·k²/R`. The no-load friction torque `k·I₀` is split half Coulomb
  (a motor needs a small voltage to start: 0.14 V for the default) and half viscous. Defaults: a
  6 V "130-size" hobby motor, 9000 rpm, 70 mA, 1.5 A stalled, 0.5 mH, 20 ms.
- **DC (live results):** ω is constant, so the motor is a two-terminal piecewise-linear element in
  its current: stalled it is R; turning, the back-EMF follows the torque balance. Newton solves it.
- **Run:** the current is a branch unknown (as an inductor), the speed a state integrated by
  backward Euler and folded into the step's branch equation (no extra unknown, always stable).
  Friction acts against the motion and can stop the shaft, never reverse it. The motor starts at
  rest.
- **Shaft load** is a live control in percent of the stall torque at the rated voltage, so one
  slider suits any motor (100 % stalls it); the load torque in N·m is shown with the readouts.
- Units: **speed is stored in rad/s and shown in rpm**; torque in N·m with SI prefixes. Quantities
  gain an optional display scale (percent and rpm use it).

### 2. Every coil has a winding snubber
An ideal inductor whose current is cut (a switch opening, a transistor turning off) asks for an
infinite voltage; the simulator stopped there ("could not continue", also true of the Day 18
inductor). Real windings have turn-to-turn capacitance and losses. **Every coil (inductor, motor,
relay coil) carries a series R–C across its terminals, sized to the coil: R = 10 kΩ, C = L/R²**
(1 nF on a 0.1 H relay coil — a real winding's order — 5 pF on the 0.5 mH motor). The loop is then
always damped the same way (ζ = 0.5) and rings out within a few L/R, so it costs a few dozen short
steps. No current at DC (datasheet values stay exact), no measurable change to RL/RLC curves (all
analytic tests still within 0.02 %), and a large but finite spike when the current is cut (about
I × 10 kΩ: hundreds of volts, as on a real coil) — exactly what a flyback diode is there to clamp
(tested: about one diode drop with the diode). A fixed 1 pF was tried first: a 0.1 H coil then
rang almost undamped and needed 25 000 steps per switch-off.

### 3. Active buzzer
The common 5 V module with its own oscillator: electrically its rated current at its rated voltage
(30 mA at 5 V; the oscillator's ripple averaged out), polarised (reversed it blocks, 1 MΩ). It
sounds from its minimum operating voltage (3 V), louder with more voltage; a 7 V maximum warns. The
tone (2.3 kHz) is a display setting. A passive (externally driven) buzzer comes with the MCU labs,
where a pin produces the tone.

**Sound:** while Run plays, each sounding buzzer plays its tone through Web Audio (a quiet square
wave). Web Audio needs no permission and reads nothing; the audio context is created only after the
person starts Run. *View ▸ Play buzzer sound* turns it off (saved in this browser). Live DC results
show the sound waves only, never a sound, so editing a circuit is silent.

### 4. On the canvas
From the live results, like an LED's glow: a motor gets a dashed ring that turns (on a compressed
scale: 9000 rpm is 150 turns a second, drawn as about 2) and its speed in rpm; a buzzer gets sound
waves; a relay's contact is drawn where it is. Motion stops in Low-end mode and when the system asks
for reduced motion (the values stay). A symbol state can now be marked `result`: drawn from a live
result instead of a saved property (never stored in the project).

### 5. Relay (SPDT)
Coil (R + L + snubber) and a changeover contact (COM–NC at rest, COM–NO pulled in; closed = contact
resistance, open = 1 GΩ). It pulls in at 75 % and drops out at 10 % of the rated coil voltage
(hysteresis: no chatter). In Run the contact moves the **operate time** (10 ms) or **release time**
(5 ms) after the coil current crosses its threshold, landing exactly on that moment like a source's
edge. A flyback diode makes the release later (the coil current dies away first), as on a real
relay; tested. DC cannot know a relay's history: between the thresholds it is at rest. Defaults: a
5 V sugar-cube relay, 70 Ω coil, 10 A contacts (rating warns).

### 6. 7-segment display and RGB LED
Built from the LED model (ADR 013): one LED junction per segment / colour, so forward voltages,
currents and brightness are the same physics as the single LED. Details in the Day 23 second half.

## Consequences
- Motors, relays and buzzers behave like their datasheets in both DC and Run; switching coils off no
  longer stops a run, and the flyback-diode lesson shows the real spike.
- Coils add a few microsecond-scale steps after each switching event (cheap).
- The motor model is the plant for the control lab and the robot labs (Phase 4+).
