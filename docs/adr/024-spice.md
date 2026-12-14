# ADR 024 — SPICE: our own analyses, ngspice as a test reference only

- Status: accepted (Day 28)
- Deciders: owner (licence decision, 2026-12-14), Claude (technical design)

## Context
PLAN Day 28: "ngspice compiled to WebAssembly: netlist export, DC sweep, AC analysis, Bode plot.
Done when: same circuit, MNA vs SPICE agree." The project rule (CLAUDE.md) allows only MIT,
Apache-2.0 and BSD dependencies.

Findings (Day 28):
- The only maintained browser build, `eecircuit-engine` 1.9.0 (MIT wrapper), embeds an ngspice
  WebAssembly with the **KLU** solver (`src/maths/KLU`, LGPL-2) and **XSPICE**, whose `icm/table`
  code model is **GPL-2**. The file is 20 MB, because it also bundles chip-design model libraries.
- ngspice's own `COPYING` (ngspice-47): Modified BSD, except KLU (LGPL-2), OSDI (MPL-2.0), XSPICE
  table (GPL-2), tclspice (LGPL-2) and **numparam** (LGPL-2). The first four can be left out with
  `configure` options, but numparam is ngspice's expression and `.param` parser and cannot. **Every
  ngspice build therefore contains LGPL code.**

## Decision
1. **No ngspice is shipped to users.** The DC sweep, the AC (small-signal) analysis and the Bode
   plot are built into our own MNA engine (`packages/core`), which already holds every device's
   linearised stamp at the operating point. One engine, no extra download, all MIT.
2. **ngspice is a test reference.** Reference circuits are exported to standard SPICE netlists. A
   script runs real ngspice on them (the official release, inside a pinned Docker image locally,
   and on the CI runner) and stores the results as reference files in the repo. Unit tests check
   that our engine matches them within stated tolerances. A CI job re-runs ngspice and fails if
   the stored references no longer match.
3. **SPICE netlist export is a feature.** Each part file declares its SPICE card next to its
   simulation model (ADR 010: one part file holds everything), so the two cannot drift apart.
   File ▸ Export SPICE netlist writes a `.cir` that runs unchanged in ngspice, LTspice or any
   SPICE 3 tool.
   - Parts with an exact SPICE equivalent: resistor, potentiometer, capacitor, inductor (with
     its winding resistance), DC voltage and current sources, battery (EMF + internal
     resistance), switch and push buttons, LDR and NTC (at their present light / temperature),
     diodes, Zener, LED, BJTs (Gummel–Poon with IS, BF, BR, VAF), MOSFETs (level 1 with K, VTO,
     LAMBDA, plus the body diode), ideal op-amp, function generator.
   - Behavioural parts (LM358 macro, regulators, fuse, relay, motor, buzzer, instruments, display
     LEDs) are written as a comment naming the part, and the export reports them, rather than
     approximated silently.
4. **DC sweep and AC analysis in our engine (§5).**
   - DC sweep (SPICE `.dc`): one source (a part whose definition names its `acInput` property:
     DC voltage or current source) is stepped in equal steps; every step is a full operating
     point, started from the previous one. Up to 1 001 points.
   - AC (SPICE `.ac dec`): the circuit is linearised at its operating point and solved at each
     frequency with the input source at 1 V or 1 A and every other source at zero. **No part has AC
     code of its own.** Every device already stamps its Newton linearisation (at the operating point
     this *is* its small-signal conductance) and its backward-Euler companion for a step `dt`.
     Each device is stamped at four values of h = 1/dt, and every matrix entry is fitted as
     `g + c·h + d/h`: `g` is a conductance, `c` a capacitance (× jω), `d` an inverse
     capacitance inside a branch equation (a series R–C, × 1/jω). Three values fit, the fourth checks
     the fit, so a part whose stamp is not of that form is reported by name, never mis-modelled.
     Fitting entry by entry keeps a 1 pF capacitor beside a 1 mΩ resistor exact.
     `(G + jωC + D/jω)·x = b` is solved as the real system `[G −X; X G]` with the sparse LU.
   - The inductor's SPICE card now includes its winding snubber (10 kΩ + L/10⁸ F, ADR 019 §2), so
     the deck is the exact equivalent in AC and in time too.
5. **The Analysis panel** (beside Console and Oscilloscope) runs both in the analysis worker, plots
   them with uPlot (log frequency axis, gain in dB and unwrapped phase in degrees, shared cursor),
   reads values at the pointer, names the −3 dB points, and solves again when the drawing changes.

## Consequences
- Users can still take any circuit to a full SPICE tool through the export.
- ngspice (BSD core, LGPL numparam) is never distributed by us. It runs only on our build
  machines and in CI, which the licence rule does not restrict.
- The cross-check covers the parts with an exact SPICE equivalent; behavioural models are checked
  by their own unit tests (Days 18–24).
- Agreement (Day 28): operating points of 18 circuits within **1.25 µV**; 7 DC sweeps (165 steps)
  within **1.6 µV**; 7 AC analyses (269 frequencies, linear circuits, an RLC with the winding
  snubber, a common-emitter amplifier, a Zener and a MOSFET) within **1e-11** relative for linear
  circuits and **4.9e-7** relative (0.000004 dB) where a junction's operating point enters. The tests allow 10 µV or 0.001 % (AC: 0.001 % of the phasor),
  whichever is larger. ngspice runs with RELTOL 1e-6, VNTOL 1 nV, ABSTOL 1 fA for the reference: with
  its defaults (RELTOL 1e-3) its own answer is only good to about 0.1 % (up to 0.73 mV seen).
- A SPICE diode has one series resistance for both directions and a "−1" in its breakdown; our
  junctions give breakdown its own resistance and no "−1". The export writes breakdown as its own
  reverse branch (a diode with its own RS behind an offset of V − 30·nV_T, saturation current
  scaled by e^−30), which is the same equation to ~1e−13·Is. With a plain BV/IBV card the Zener
  regulator was 56 mV off.
- The reference image builds ngspice with KLU on, because ngspice-47 does not compile with
  --disable-klu. Licences do not matter there: the image is never distributed.
