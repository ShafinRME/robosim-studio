# ADR 026 — Example gallery: 15 circuits as checked data

- Status: accepted (Day 30)
- Deciders: Claude (technical design, under the owner's industry-standard rule: choose the best
  option and own it)

## Context
PLAN Day 30: "Example gallery: 15 example circuits (Ohm's law → op-amp filter), each with an
automated validation test. Done when: all examples tested in CI." CLAUDE.md: "every example gets an
automated test."

Until now, test circuits were written by hand in the e2e helpers (`apps/web/e2e/circuit-file.ts`):
parts at grid points, wires from pin to pin. They were shared with the owner as links. Learners had
no examples in the app at all.

The alternatives were:
- **Examples as `.rsim` files in `public/`.** These are easy to make by drawing them, but they are
  opaque binary files, hard to review in a PR, and they break silently when the format changes.
- **Examples as share links in the docs.** These are links only, not part of the app.
- **Examples as code in `packages/core`.** They are readable and reviewed like any code, built
  through the real file loader, and every example's expected behaviour sits next to it.

## Decision
1. **Examples are data in `packages/core/src/examples/`.** One compact spec per example: parts at
   grid points (mils) with their settings, and wires from pin to pin ("R1.2" → "LED1.a"), routed
   across-then-down or through given corners. `buildExampleProject` turns a spec into a `Project`
   through `loadProject` (the same validation and migrations as any file), so an example can never
   be an invalid project. The e2e circuit helper uses the same builder (one implementation).
2. **Metadata in each example.** Each example has:
   - `id`, a stable slug.
   - `title`.
   - `level`: beginner, intermediate or advanced.
   - `topic` and a one-line `summary`.
   - `learn`: the idea it teaches.
   - `tryThis`: two or three things to change and what to expect.
   - `checks`.
3. **Checks are data too, and every one is a textbook value.** Each check names a part's readout,
   or a net voltage, under a stated condition:
   - DC operating point;
   - a control setting (button pressed, pot turned, light level);
   - after a time (transient);
   - at a frequency (AC).

   It also states the expected value and a tolerance. The expected values come from the hand
   formula (V = I·R, the divider, 1/(2πRC), the Zener voltage…), not from the engine. This way a
   regression in the solver, a part model or the file format fails the check. One core test runs
   every check of every example in CI.
4. **Browser check in CI.** One e2e test opens every example from the gallery and reads the values
   the canvas shows, so the whole path (gallery → copy → solver worker → labels) is tested, not
   only the core.
5. **The gallery window** (**File ▸ Examples…**, **Ctrl + K** "examples", and a button on the
   empty studio):
   - **Cards:** each shows a live thumbnail drawn with `schematicSvg` (ADR 025) in the app's theme,
     the title, the level and the summary.
   - **Finding an example:** filter chips for the levels, and a search over the title, topic and
     summary.
   - **Opening:** **Open** makes a **copy** with a new id in a new tab, named after the example.
     The original can never be changed, and opening it twice gives two independent copies.
   - **Order:** the examples are ordered as a learning path, from Ohm's law to the active filter.
6. **Project notes (format v8).** A project gets an optional `notes` field: plain text, at most
   4 000 characters, never rendered as HTML. It is shown and edited in **Inspector ▸ Project**.
   An example opens with its notes filled in ("What it shows", "Try this"), so the guidance stays
   with the circuit when it is saved, exported or shared. Older files load unchanged, because the
   field is optional. Being plain text and size-capped, it is safe to share.
7. **Schematic only, for now.** Examples have no breadboard layout yet: the Breadboard tray lists
   their parts to place. Breadboard layouts are added with the build-on-a-breadboard lessons (Lab
   chapters), where they teach something.

## The 15 examples (learning path)
| # | Example | Main check |
|---|---|---|
| 1 | Ohm's law | I = V / R = 9 mA |
| 2 | Voltage divider | Vout = 12 · 4.7 k / 14.7 k = 3.84 V |
| 3 | Series and parallel | 1 k + (2 k ∥ 2 k): 5 mA total, 2.5 mA in each branch |
| 4 | LED and its resistor | ≈ 15 mA in a red LED from 9 V through 470 Ω |
| 5 | Push button | LED off, then on while pressed |
| 6 | Potentiometer dimmer | LED current rises as the wiper turns |
| 7 | Light sensor (LDR) | Divider output rises with light |
| 8 | RC charging | 63 % of 5 V after one time constant (1 ms) |
| 9 | RC low-pass filter | −3 dB and −45° at 1.59 kHz |
| 10 | Half-wave rectifier | Smoothed DC near the 10 V peak minus one diode drop |
| 11 | Zener regulator | 5.1 V held from a 12 V supply |
| 12 | Transistor switch | Saturated: Vce < 0.2 V, LED on |
| 13 | 5 V regulator | 7805 holds 5.0 V from 9 V |
| 14 | Non-inverting amplifier | Gain 1 + 100 k / 10 k = 11 |
| 15 | Active low-pass filter | Gain 10 (20 dB) in band, −3 dB at 1.59 kHz |

## Consequences
- Adding an example means adding a spec and its checks. A wrong layout or a broken check fails CI,
  so the gallery stays honest.
- The project format goes to v8 (notes). Both the migration and the older-file tests are kept.
- Example thumbnails cost one `schematicSvg` call each (≈ 1 ms). They are made when the window
  opens, which is fine on a low-end laptop.
