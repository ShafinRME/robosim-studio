# ADR 013 — Non-linear DC solve and junction models (diode, Zener, LED)

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-11-29 (Day 17)

## Context
Days 15–16 solve linear circuits (ADR 011, 012). Day 17 adds the first non-linear parts — diode,
Zener, LED — so the DC operating point becomes a system of non-linear equations. "Done when": LED +
resistor examples behave physically (a red LED with 220 Ω on 5 V carries ~13–14 mA). The same
machinery will carry transistors, op-amp limits and the transient solver (Day 18), so it must be
robust: never NaN, never a frozen page, and a plain-word message when it cannot settle.

## Options
- **Solver:** fixed-point iteration (slow, can diverge) or **Newton–Raphson** (proposed: what SPICE
  does; quadratic convergence; each iteration is one sparse linear solve, reusing ADR 012's ordering).
- **Junction model with series resistance:** (A) an internal node per diode (SPICE; one more
  unknown, plus `pnjlim` junction-voltage limiting); (B) **the exact closed form with the Lambert W
  function** (proposed): I(V) = (n·Vt / Rs)·W((Is·Rs / n·Vt)·e^((V + Is·Rs) / n·Vt)) − Is. No extra
  node, no exponential overflow for any V (W is evaluated in log form), slope never above 1/Rs —
  so the current of a diode put straight across a battery is large but finite (as a real one with
  its bulk resistance), never Infinity.
- **When Newton fails:** report only, or **SPICE's fallbacks** (proposed): Gmin stepping, then source
  stepping, before giving up.

## Decision

### 1. Newton–Raphson (`circuit/newton.ts`)
- Linear stamps (`stamp`) once; every iteration re-stamps the non-linear devices
  (`stampNonlinear(ctx, guess)`, unchanged interface from ADR 007) as their linearised companion
  (conductance g and current i at the present guess), then a sparse solve. The ordering
  (`analyzeSparse`) is computed once and reused for every iteration.
- **Convergence** (every unknown): |x_new − x_old| ≤ 1e-6·max(|x_new|, |x_old|) + 1e-9 (V or A).
  Tighter than SPICE's RELTOL 1e-3 because Newton converges quadratically: the extra iterations are
  cheap and results stay ≪ 0.1 % (Day 15's accuracy bar).
- **Step limiting** is done by the junction model, not by a global node-voltage limit: its slope
  never exceeds 1/Rs and it never overflows (option B), so a Newton step cannot run off into
  exp() overflow the way a plain Shockley model does (the reason SPICE needs `pnjlim`). A global
  2 V limit per iteration was tried and removed: a −14 kV supply needed thousands of iterations.
- **Node shunt** (only when a solve finds the matrix singular, then retried): every node gets a conductance to ground of 1e-12 × its own largest conductance
  (a relative form of SPICE's `rshunt`). A node joined to others by 1 mΩ but to ground only by a
  junction's 1 pS leakage (ratio 1e15) is otherwise lost to rounding and reported as unsolvable;
  the shunt changes results by ~1e-12 relative. A node with no entries at all stays undetermined,
  so real mistakes are still reported.
- **Limits:** 100 iterations per attempt. If that fails: **Gmin stepping** (a conductance from every
  node to ground, 1e-2 S down to 1e-12 S, each step starting from the last answer, then without),
  then **source stepping** (all independent sources scaled 0 → 100 % in adaptive steps). If all fail:
  the `no-convergence` error naming the non-linear parts ("The circuit with D1 and LED1 did not
  settle on an answer."). At most 3 000 iterations in all, so the solve stays under the 2 s
  worker limit. In the random-circuit test all 3 000 circuits settle (at most 7 ms each).
- Linear circuits take exactly one solve, as before.

### 2. Junction model (`circuit/junction.ts`)
- `junctionCurrent(v, { is, n, rs })` → current and slope, exact via Lambert W (option B), at
  27 °C (Vt = 25.865 mV). A reverse-breakdown branch of the same form gives Zener behaviour:
  I_bd = −Ibv·e^((−V − BV)/(n·Vt)) with the Zener impedance as its series resistance.
- Every device adds GMIN = 1e-12 S across the junction (as SPICE), so a reverse-biased junction is
  never an open circuit for the solver.

### 3. Parts (category Semiconductors, pins Anode `a` / Cathode `k`)
- **Diode** (D): model **1N4148** (small signal: Is 2.52 nA, n 1.752, Rs 0.568 Ω, BV 100 V,
  max 300 mA) or **1N4007** (rectifier: Is 7.03 nA, n 1.808, Rs 34 mΩ, BV 1 000 V, max 1 A) —
  values from the manufacturers' published SPICE models.
- **Zener diode** (D): Zener voltage (default 5.1 V, at 5 mA), Zener impedance (default 7 Ω), power
  rating (default 500 mW). Forward like a silicon diode.
- **LED** (LED): colour red / orange / yellow / green / blue / white, forward voltage at 20 mA
  2.0 / 2.0 / 2.1 / 2.2 / 3.2 / 3.2 V (typical 5 mm LEDs), n = 2, Rs = 10 Ω, Is fitted so the
  forward voltage is met exactly; **Max current** (default 30 mA). Readouts: voltage, current,
  power and **brightness** (current ÷ 20 mA, the usual rated current, as a percentage).
- **Ratings:** a part with a `maxCurrent` property above it gets the over-limit warning ("LED1 is
  beyond its rating: 45 mA of 30 mA."), as `powerRating` does (Zener).

## Consequences
- The DC solve now handles non-linear parts; the same Newton loop is the core of the transient
  solver (Day 18).
- No new unknowns per diode; results stay finite for any drawing, including a diode straight across
  a supply (it gets the short-circuit and rating warnings instead of a crash).
- Temperature is fixed at 27 °C until a temperature setting arrives with the power lab.
