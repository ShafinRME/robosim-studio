# ADR 015 — Instruments I: multimeter, probes and current-flow dots

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-12-01 (Day 19)

## Context
Day 19 adds the first instrument a learner reaches for: a **multimeter** (V, A, Ω) whose two probes are
wired onto the drawing, and **animated current-flow dots** on the wires. "Done when": probe values
update live, both for the DC result and while Run plays the circuit (ADR 014). Day 20 adds the
oscilloscope and function generator on the same footing, so the way an instrument attaches to the
circuit must be general.

## Options
- **Meter as an overlay** (no part: click two points, read a number) — quick, but it cannot load the
  circuit, cannot be put in series for current, and teaches nothing about how meters are used.
- **Meter as a part with two probe leads** (proposed) — wired like any part, exactly how a real
  handheld meter is used: across a part for V and Ω, in series for A. The solver sees it as a device, so
  readings update live in DC and in a transient for free, and wrong use (A across a supply) shows the
  real consequence.
- **Ideal vs. realistic meter:** an ideal meter matches hand calculations exactly; a real one loads the
  circuit. Proposed: **near-ideal defaults** (as professional simulators do), with the internal values
  as properties a teacher can change to show loading effects.

## Decision

### 1. The multimeter part (`instrument.multimeter`, designator `XMM`)
- Pins: **+** (red probe) and **COM** (black probe). Reading = V(+) − V(COM); current is positive when
  it enters the red probe, as on a real meter.
- **Mode** (V / A / Ω) is a property, chosen in the Inspector; the symbol is the standard circle with
  the mode letter (IEC 60617 / ANSI), one symbol state per mode. The letter is an *upright mark*
  (`SymbolDefinition.upright`): it stays readable however the meter is turned or mirrored.
- One electrical model for all modes: a branch with V(+) − V(COM) = E + R·i (`i` = branch current):
  - **V:** E = 0, R = *Input resistance* (default 1 GΩ; a real DMM has 10 MΩ).
  - **A:** E = 0, R = *Shunt resistance* (default 1 mΩ, > 0 so a meter across a supply is a warning,
    never an unsolvable loop).
  - **Ω:** a test source E = 1 V behind R = 1 kΩ drives a current into the part;
    reading = V / (current delivered). Exact for linear parts; a diode shows its resistance at that
    current, as on a real meter.
- **Display:** a 4-significant-digit autoranging LCD next to the symbol (lowest ranges mV, µA, Ω),
  `OL` above 1000 V, 10 A or 100 MΩ (an open circuit on Ω), as on a real meter.
- **Reference (COM):** a handheld meter measures between its probes and needs no ground. A part may
  name a *reference pin*: an island of the circuit with no ground but with such a pin is tied to 0 V at
  that single point. One tie to an otherwise ungrounded island carries no current, so every voltage
  difference and current in it is exact. So "a resistor and a meter on Ω" works with no ground symbol.
  Islands with neither ground nor a meter stay floating (ADR 012).

### 2. Wrong use, in plain words (issue code `meter-misuse`, a warning)
- **A across a voltage:** more than the meter's 10 A fuse → "XMM1 is set to Current (A) but is connected
  across a voltage…", with the hint to break the circuit and put the meter in series. The supply is also
  named in the usual short-circuit warning.
- **Ω in a powered circuit:** a meter on Ω in the same connected circuit as a source → "the reading is
  wrong: switch the power off" (a static check, before solving).
- A meter's probes on one wire is not a "shorted part" (it correctly reads 0).

### 3. Current-flow dots (Steps 5–6)
- Each part reports the current into each of its pins; for each net, the current along every wire
  segment follows from Kirchhoff's current law on the net's wire tree (a wire loop carries no current
  of its own). Dots move along each segment in the direction of **conventional current** (+ to −),
  with a speed that grows with the logarithm of the current, so 1 µA and 1 A are both visible and
  still different. Below 1 nA no dots move.
- The wire graph is built once per edit; each new result (about 30 a second while Run plays) is one
  pass over it, so big drawings stay smooth.
- Drawn on the canvas layer as one path per segment with an animated dash offset (GPU-cheap, no React
  re-render per frame); off in Low-end mode and when the browser asks for reduced motion.

## Consequences
- Instruments are ordinary parts: they are saved in projects, listed in the parts drawer
  (category *Instruments*), and future instruments (oscilloscope channels, Day 20) reuse the reference
  pin and the live-results path.
- A meter changes the circuit very slightly (1 GΩ / 1 mΩ), like a real one; the values are properties.
- The reference tie changes no result of any circuit that already has a ground.
