# Phase 1 review — Circuit Lab (Days 11–32, release v0.1.0)

- Date: 2026-12-16 (Day 32)
- Scope: PLAN phase P1, Days 11–32. Phase 0 (Days 1–10) was released as v0.0.1.

## Result
Every Day of the phase met its PLAN "done when". The phase ran ahead of the calendar: PLAN dates
Day 11 = 2026-12-13 … Day 32 = 2027-01-04; the work was done 2026-11-24 … 2026-12-16.

| Day | Topic | Done when (PLAN) | Met |
|---|---|---|---|
| 11 | Circuit model | ADR committed | ✅ |
| 12 | Schematic canvas | 50 parts placed smoothly | ✅ (timing test in CI) |
| 13 | Wiring | Nets correct in tests | ✅ |
| 14 | Parts library & inspector | A new part = 1 file | ✅ |
| 15 | DC solver | 20 circuits match hand results < 0.1 % | ✅ |
| 16 | Solver robustness | Errors explained, never NaN | ✅ |
| 17 | Non-linear parts | LED + resistor physical | ✅ |
| 18 | Transient | RC / RL / RLC match analytic curves | ✅ |
| 19–20 | Instruments | Probe values live; scope shows RC charging | ✅ |
| 21 | Interactive parts | Pot changes voltages live | ✅ |
| 22 | Semiconductors | Transistor switch, op-amp amplifier | ✅ |
| 23 | Output devices | Motor speed follows voltage | ✅ |
| 24 | Power parts | 3.3 V rail works | ✅ |
| 25–26 | Breadboard, view sync | Holes snap, nets correct, round trip | ✅ |
| 27 | Polish | UX checklist | ✅ |
| 28 | SPICE | MNA and ngspice agree | ✅ (in CI) |
| 29 | Export | Opens in LTspice / KiCad viewers | ✅ |
| 30 | Examples | All examples tested in CI | ✅ (15) |
| 31 | Cross-device | 60 fps editing on a low-end laptop | ✅ (CI gate) |
| 32 | Release v0.1 | v0.1 live | this Day |

## Numbers at release
- 34 parts; 15 examples with 36 textbook checks; ngspice reference set of 28 operating points and
  8 AC sweeps.
- 1 400 unit tests; about 172 browser tests run in Chromium, Firefox and WebKit on Linux, Windows
  and macOS.
- Editing a running 62-part circuit: 58.7–60.5 fps on a CI runner slowed to the slowest 8 GB laptops.
- Lighthouse desktop (CI, median of 5): studio 97, home page 100; Accessibility, Best practices,
  SEO 100. Owner's 2017 laptop: studio 92.
- 0 known vulnerabilities; 0 open CodeQL alerts.

## What went well
- Textbook values as test oracles (examples, DC, transient, AC), cross-checked with ngspice: solver
  regressions are caught by CI, not by learners.
- Owner manual tests found real problems every time (focus, Brave's made-up memory, label issues,
  Firefox paste, Mac labels): the half-Day test rhythm works.
- Measuring before fixing (frame budget, Lighthouse) turned vague "it feels slow" into numbered,
  gated targets.

## What did not go well (and the lesson)
- Performance was measured late (Day 31): the studio had become 2–24 fps when running a large
  circuit. **Lesson:** every lab adds its heavy scene to the frame-budget test the Day it is built.
- Local measurements on a busy laptop varied by ±10 Lighthouse points and ±5 fps; measuring the dev
  server or with Low-end mode switched on by itself misled. **Lesson:** decide on CI numbers
  (quiet runner, production build, normal mode); use the laptop for confirmation.
- CI cancels a running pipeline on every push; the slow WebKit jobs never finished during a busy Day.
  **Lesson:** batch pushes while the cross-browser matrix runs.

## Open issues carried into Phase 2
1. **PWM-driven motor runs below real time** (every PWM edge restarts the transient). Phase 2 needs it
   on **Day 39 (Timers & PWM: "motor speed via PWM")**.
2. **Two regulators run at ~0.04× real time** (fused-rail circuit; Firefox about half as fast again).
3. Hand tests still to do: real Safari on a Mac, a Linux desktop, a real Celeron-class laptop
   (deferred 31.1, 31.2, 31.13).
4. CSP still allows inline scripts (fix Day 173, or earlier if Next.js supports hashes).

## Proposed plan adjustments (for the owner's plan source; PLAN.md is generated from it)
1. **Day 33 (MCU architecture ADR):** also decide the PWM simulation model (averaged PWM for slow
   loads like motors, exact edges only where a scope looks) so Day 39 can meet its "done when"; and
   add the microcontroller's time step to the frame-budget test.
2. **Day 36 (Compile service v1):** this is the first server that runs code written by visitors.
   Plan its security first (sandbox: no network, CPU / memory / time limits, input size limits, no
   shell) and the owner's account setup (Render free tier, within the BDT 3 000 / month ceiling
   only if the free tier is not enough). The owner creates the account; Claude writes the guide.
3. **Every lab Day that adds a heavy view** (scope traces, logic analyzer on Day 45, 3D later) extends
   the frame-budget test and keeps the Lighthouse gate green.
4. **Release Days (50, …):** start the release PR early in the Day; the cross-browser matrix takes
   about 15 minutes per run.
