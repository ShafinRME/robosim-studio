# ADR 018 — Semiconductors: BJT, MOSFET and op-amp models

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-12-04 (Day 22)

## Context
The circuit lab has R, L, C, sources, diodes and instruments. Day 22 adds the three active devices
every later lab needs: the **bipolar transistor** (switching an LED or relay from a microcontroller
pin, amplifiers), the **MOSFET** (motor drivers, power switching in Phase 6) and the **op-amp**
(amplifiers, comparators, filters, sensor conditioning). "Done when": the transistor switch and the
op-amp amplifier examples pass. Models must be physically right, always solvable (never NaN, never a
frozen Run) and cheap enough for an 8 GB laptop.

## Options
- **BJT:** (A) full Gummel–Poon (≈ 40 parameters, high-injection, charge storage) — accurate but
  heavy and fragile without SPICE's limiting machinery; (B) **Ebers–Moll transport model with the
  Early effect** (SPICE's Gummel–Poon with only IS, BF, BR, VAF) — the textbook model, correct in
  cut-off, active, saturation and reverse; (C) a fixed-β switch model — too simple to teach biasing.
  **(B).**
- **MOSFET:** **Shichman–Hodges (SPICE level 1)** with channel-length modulation, plus the body diode
  of discrete power MOSFETs. Level 2/3 and BSIM add nothing a learner can see at this scale.
- **Op-amp:** (A) ideal only; (B) a vendor macro-model (dozens of internal parts); (C) **two parts:
  an ideal op-amp and our own compact macro-model** of a common single-supply op-amp — finite gain,
  one dominant pole (gain–bandwidth), output limited by its supply rails, output resistance. **(C).**
- **Newton safety:** exponentials can overflow and make huge first steps. SPICE limits junction
  voltages between iterations (pnjlim). We use **limited exponentials** (exact up to the voltage where
  the junction carries 10 A, a straight line beyond, as Verilog-A's `limexp`): currents and slopes
  stay finite, results are unchanged in any real circuit, and the existing Gmin / source stepping
  (ADR 013) remain the fallbacks. pnjlim is added only if a test circuit needs it.

## Decision

### 1. Bipolar transistor (NPN / PNP)
- Pins **C, B, E**. Transport currents I_CC = IS·(e^{V_BE/V_T} − 1), I_EC = IS·(e^{V_BC/V_T} − 1),
  I_T = (I_CC − I_EC)·(1 − V_BC/VAF); I_B = I_CC/BF + I_EC/BR, I_C = I_T − I_EC/BR, I_E = −(I_C + I_B).
  A PNP is the same with all junction voltages and currents reversed. GMIN across both junctions.
- Parts **2N3904** (NPN) and **2N3906** (PNP), values from their published models (IS, BR, VAF) with
  **β (hFE) = 200** as an Inspector property (10…1000): learners set the gain they read on a
  datasheet. Readouts: I_C, I_B, I_E, V_BE, V_CE, power, and the **region** (cut-off / active /
  saturation / reverse).

### 2. MOSFET (N / P channel)
- Pins **D, G, S**; gate draws no current. With V_ov = V_GS − V_th: cut-off I_D = 0; triode
  I_D = K·(V_ov·V_DS − V_DS²/2)·(1 + λV_DS); saturation I_D = (K/2)·V_ov²·(1 + λV_DS); source and drain
  swap when V_DS < 0. Body diode source → drain (N), drain → source (P). GMIN drain–source.
- Parts **2N7000** (N, V_th 2.1 V, K 0.25 A/V² → ≈ 1.7 Ω on at 4.5 V) and **BS250** (P, V_th −2.2 V,
  K 0.015 A/V²). Readouts: I_D, V_GS, V_DS, power, region.

### 3. Op-amps
- **Op-amp (ideal)**: pins +, −, out; output = 10⁶ × (V₊ − V₋), referred to ground, no limits. For
  learning the "virtual short" rules and for quick filters.
- **Op-amp (LM358-type)**: pins +, −, out, V+, V−. Open-loop gain 100 dB (10⁵), gain–bandwidth 1 MHz
  (one pole at 10 Hz, active in Run, not in DC), 10 MΩ between the inputs, 50 Ω output resistance, and
  the output **limited smoothly** to [V− + 0.02 V, V+ − 1.5 V] (single-supply op-amp; the soft limit is
  10 mV wide so Newton sees no corner). It draws 0.5 mA from V+ to V− when supplied. Its output
  current returns through ground (supply current routing is a later refinement).
  *Amended Day 22, Step 6:* **slew rate 0.3 V/µs** (each step's change Δ passes through
  S·tanh(Δ/S), S = SR·h, so small signals are untouched) and **anti-windup** (the internal gain
  stage is held within 0.1 V of the output limits). Without them a comparator stayed at a rail for
  milliseconds after its input reversed; the example tests found it.
  *Amended Day 22, Step 7 (random-circuit tests):* the output is a **Norton source** f/R_out with
  R_out to ground (no branch unknown: a variable that appears in one row only could be used up by
  pivoting next to a weakly held input), and with too little supply (V+ open) the two output limits
  **swap** instead of crossing, so the output never turns over.

### 4. Safety and messages (Steps 6–7)
- Power warnings like resistors and diodes (P_max of each part) and plain-word hints when a
  transistor will not settle ("Q1 did not settle — check its base resistor").
  *Done Day 22, Step 7:* the settle hint names the base or gate resistor when transistors are in the
  circuit, the supply pins and feedback when op-amps are; the LM358-type warns above 40 mA of output
  current (its short-circuit limit; the model itself does not limit the current).

## Consequences
- New parts: 2N3904, 2N3906, 2N7000, BS250, Op-amp (ideal), Op-amp (LM358-type); categories
  *Semiconductors* and *Integrated circuits*.
- A shared `limexp` helper in `circuit/junction.ts`; the macro op-amp keeps its internal pole in
  the circuit's state array (like capacitors) and needs no branch.
- Solver safety nets found by the Day 22 random-circuit tests: DC retries a circuit with junctions or
  op-amps once with 1 GΩ from every node to ground (SPICE's GSHUNT) and stiff ties on floating
  nodes when the matrix looks singular; Run ties one node of each island with no ground connection
  to 0 V and leaves hidden nodes out of the step-size error.
- Later labs (Arduino pins driving transistors, motor drivers, sensor amplifiers) build on these
  parts unchanged.
