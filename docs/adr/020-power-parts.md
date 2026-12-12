# ADR 020 — Power parts: battery, linear regulators, fuse

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-12-11 (Day 24)

## Context
Day 24 adds the parts that power a circuit the way a real bench or a real product does: a battery
that sags under load, the two linear regulators every Arduino / ESP32 project uses (7805 for 5 V,
AMS1117-3.3 for the ESP32's 3.3 V rail) and a fuse. "Done when": a 3.3 V rail example works. The
models must behave like the datasheets in the places a learner meets: dropout, current limit,
quiescent current, heat, a blown fuse. They must also be cheap and converge in DC and in Run.

## Decisions

### 1. Battery: EMF + internal resistance (Thevenin), from datasheet numbers
- One branch: `V(+) − V(−) = EMF − R_int·I_out`, stamped as a voltage source with `−R_int` on its
  branch diagonal (as the inductor's series resistance). R_int may be 0 (an ideal cell).
- Properties: **Voltage** (open-circuit EMF), **Internal resistance**, **Capacity** (mAh) and
  **Max current**. Defaults: a 9 V alkaline block (6LR61): 9 V, 1.7 Ω, 550 mAh, 1 A.
- Readouts: terminal voltage, current delivered, power delivered, **power lost inside**
  (`I²·R_int`, it warms the cell) and **time to empty** at this current (capacity / current; the
  EMF is held constant: a discharge curve over hours is outside a circuit simulation's time scale
  and is left for the battery-management work in the power-electronics phase).
- The short-circuit current is `EMF / R_int` (5.3 A for the default): the internal resistance, not
  the 10 A short-circuit check, is what limits it — the point of the part.

### 2. Linear regulator: one non-linear pass element, three pins IN, GND, OUT
A behavioural model (the usual choice for LDO macro-models), written as one Newton stamp:

- **Pass current** IN → OUT: `I = sp(softmin(softmin(I_reg, I_head), I_lim))`, all in amperes, with
  - `I_reg = g·(V(GND) + V_set − V(OUT))` (regulation: an error amplifier with output conductance
    `g` = 100 S, i.e. 10 mΩ output resistance: 10 mV less at 1 A, within the datasheets' load
    regulation),
  - `I_head = (V(IN) − V_do − V(OUT))/r_do` (dropout: the pass element needs `V_do` and then
    behaves like `r_do`),
  - `I_lim` the current limit,
  - softmin and the softplus `sp` with corners 10 mA wide (in current, so the dropout and the
    limit come out within 1 % at any load), so the current is never negative (a linear regulator
    sources only) and has no corner for Newton.
  - (First draft: a tanh current limit and corners in volts. The tanh squeezed currents well below
    the limit, about 5 % error in dropout, and the volt-wide corners shifted the dropout by 16 mV.)
- **Newton limiting:** OUT − GND and IN − GND of each regulator move at most 2 V per iteration
  (down to 0.02 V; halved when the direction flips; larger above 50 V), with the solver's
  "not converged" flag (SPICE noncon) while it limits. Without it, flat regions at light load and
  a regulator feeding another (7805 → AMS1117) did not settle.
  - `V_set` is the rated output plus the softplus offset at the no-load current, so with no load
    the output is exactly the rated voltage.
- **Ground current:** a quiescent current IN → GND, `I_q·tanh(V(IN, GND)/0.5 V)`, plus the
  feedback divider (an internal resistor OUT → GND taking 1 mA at the rated output). Total
  ≈ 5 mA, as both datasheets.
- No reverse current OUT → IN, no line regulation term (both below what the readouts show), no
  thermal shutdown: overheating is a warning (below).
- **Parts** (typical datasheet values, editable in the Inspector except the output voltage):

  | | 7805 (TO-220) | AMS1117-3.3 (SOT-223) |
  |---|---|---|
  | Output | 5 V | 3.3 V |
  | Dropout `V_do` / `r_do` | 1.7 V + 0.3 Ω (2 V at 1 A) | 0.95 V + 0.19 Ω (1.1 V at 0.8 A) |
  | Current limit | 2.2 A | 1.1 A |
  | Quiescent | 4 mA (+ 1 mA divider) | 4 mA (+ 1 mA divider) |
  | Max input (warning) | 35 V | 15 V |
  | Rated output current (warning) | 1.5 A | 0.8 A |
  | Power without heat sink (warning) | 2 W (θ_JA ≈ 50 °C/W) | 1.1 W (θ_JA ≈ 90 °C/W) |

- **Warnings:** the existing ratings check (power, output current, input voltage). New: a
  regulator in **dropout** — its output more than 2 % below the rated voltage — warns with the
  input it needs ("U1 cannot hold 5 V: IN is 6 V, it needs at least 7 V").

### 3. Fuse: resistance + thermal I²t model, blows in Run
- **Resistance** `0.1 Ω·A / I_n` (a 1 A fuse is 0.1 Ω, as 5×20 mm glass fuses).
- **Heat** `θ`, first order: `τ·dθ/dt = (i/I_n)² − θ`. It melts at `θ = 1.5² = 2.25`: the
  fuse carries 1.5 × its rating for good (IEC 60127) and blows above that. For a short pulse
  `θ ≈ (i/I_n)²·t/τ`, so the melting I²t is `2.25·τ·I_n²`; τ comes from the datasheets' melting
  I²t: **fast (F) 0.5 A²s, slow-blow (T) 3 A²s** per A² of rating (a 1 A fast fuse blows in about
  5 ms at 10 A, 0.18 s at 2 A). A plain `∫ i² dt` would never cool and blow at any current over
  time, so it is not used.
- **Run:** θ and "blown" are state, updated exactly for a current held over the step. The melting
  moment is predicted from the present current and given as a breakpoint, so the run lands on it
  and restarts its integration there. A blown fuse is 1 GΩ and stays open until Run starts again
  (opening the short does not mend it). The canvas draws it broken; the Console says
  "F1 blew at about t = …".
- **DC** (a closed fuse): over its rating warns as the other ratings ("F1 is beyond its rating");
  over 1.5 × its rating "F1 would blow: 2.2 A flows, its rating is 1 A" with a hint to find the
  cause before fitting a bigger fuse.
- Readouts: current, voltage, power, load (of rating), heat (100 % melts), blown.

### 4. Symbols
Our own: the battery as stacked cells (long plate +, short plate −) in both IEC and ANSI; the
regulators as a box with IN, GND, OUT written at the pins (`pinText`), GND at the bottom; the fuse as
the IEC rectangle with the conductor through it and the ANSI S-curve.

## Consequences
- Arduino and ESP32 boards (Phase 2) get their supply rails from these parts unchanged.
- Switching regulators (buck, boost) come with power electronics (Phase 4); they reuse the battery.
- The behavioural regulator is fast (one stamp, no internal nodes) and safe for the fuzz test.
