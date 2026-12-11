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

- **Pass current** IN → OUT: `I = I_lim·tanh(g·sp(m)/I_lim)` with
  - `x_reg = V(GND) + V_set − V(OUT)` (regulation: an error amplifier with output conductance
    `g` = 100 S, i.e. 10 mΩ output resistance: 10 mV less at 1 A, within the datasheets' load
    regulation),
  - `x_head = (V(IN) − V_do − V(OUT))·(g_do/g)` (dropout: the pass element needs `V_do` and then
    behaves like `r_do = 1/g_do`),
  - `m = softmin(x_reg, x_head)`, and `sp` a softplus 1 mV wide, so the current is never negative
    (a linear regulator sources only) and has no corner for Newton.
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

### 3. Fuse: resistance + I²t, blows in Run (Day 24 second half)
- A small resistance (from the rated current: cold resistance of a 5×20 mm fast fuse).
- **DC:** more current than its rating warns ("F1 would blow").
- **Run:** the fuse melts when `∫ i² dt` passes its melting I²t (fast-acting: about 10× rated
  current for 10 ms); it then opens and stays open (a state) until Run starts again. The symbol is
  drawn blown from the result.

### 4. Symbols
Our own: the battery as stacked cells (long plate +, short plate −) in both IEC and ANSI; the
regulators as a box with IN, GND, OUT written at the pins (`pinText`), GND at the bottom; the fuse as
the IEC rectangle with the conductor through it and the ANSI S-curve.

## Consequences
- Arduino and ESP32 boards (Phase 2) get their supply rails from these parts unchanged.
- Switching regulators (buck, boost) come with power electronics (Phase 4); they reuse the battery.
- The behavioural regulator is fast (one stamp, no internal nodes) and safe for the fuzz test.
