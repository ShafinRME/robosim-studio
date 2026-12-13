# ADR 023 — Polish: pin tooltips, wire colours, datasheet links, UX review

- Status: accepted (Day 27)
- Deciders: Claude (owner delegated technical choices; industry-standard bar)

## Context
Day 27 (PLAN): "Wire colors, part artwork (SVG), pin-name tooltips, datasheet links. Done when: UX
review checklist done." The Circuit Lab works (Days 13–26); this Day makes it read like professional
EDA software. Real tools set the bar: KiCad and Altium name a pin on hover, Fritzing and Altium let
you colour wires, and every part in a serious library links to its manufacturer's datasheet.

## Decisions

### 1. Pin-name tooltips
Hovering a pin shows one line: **designator · pin id · pin name · net · DC voltage**, for example
`LED1 · k · Cathode · net GND · 0 V`. Both views use the same line, built by one core function
(`pinInfo`) from the part's model pins and the full netlist, so the two views can never disagree.
The voltage appears only once a DC solution exists. Pins without a name (resistor 1 / 2) show the id
only. The label is drawn by the app (not the browser's `title`), so it appears at once, follows the
theme and can be tested.

### 2. Wire colours (format v7)
A schematic wire may carry `color`, one of `red, orange, yellow, green, blue, purple`. No colour = the
theme's usual wire colour, and the file says nothing. Colour is for the reader only: it never changes
connectivity, and a wire's net is still found by geometry. Black and white are left out because one
of them disappears on each canvas theme; each named colour has a light-theme and a dark-theme shade
(CSS variables `--wire-*`) with ≥ 3 : 1 contrast against that canvas (WCAG 1.4.11, non-text).
The colour is set in the Inspector (a row of swatches) for the selected wires, as one undoable edit,
and new wires take no colour. Split / joined wires keep their colour.

The format becomes **v7** although the field is optional: an older app reading a v7 file must say
"made with a newer version" instead of failing on an unknown field (strict schema). Migration 6 → 7
changes nothing.

### 3. Datasheet links
Only parts that are a real, numbered device get a link: 1N4007, 1N4148, Zener (1N47xx series),
2N3904, 2N3906, 2N7000, BS250, LM358, 7805. Generic parts (resistor, LED, sources, instruments,
relay, motor…) get none rather than one maker's datasheet that may not match. The AMS1117's maker
serves its datasheet over plain HTTP only, so it has none until an HTTPS source exists.

Rules (checked by unit tests):
- One table, `parts/datasheets.ts`, not spread over part files: one place to review.
- **HTTPS only**, and the host must be on an allow-list of manufacturers (`onsemi.com`, `ti.com`,
  `vishay.com`, `diodes.com`). Links come from our code only, never from a project file, so a shared
  project cannot inject a link.
- Each link was checked by hand to return the PDF (Day 27); an offline test cannot re-check that.
- The Inspector shows **Datasheet ↗** (maker named) and opens it with `target="_blank"` and
  `rel="noopener noreferrer"`. No change to the Content Security Policy is needed: it limits what the
  page loads, not where a link goes.

### 4. Part artwork
Breadboard bodies and Parts-panel icons are refined in our own style (Day 25's drawing language):
no artwork copied from Fritzing, KiCad or the old RoboSim.

### 5. UX review checklist
`docs/testing/ux-review-checklist.md`: a fixed list run over every panel — consistent names and
units, every control reachable by keyboard with a visible focus ring, a tooltip or label on every
icon button, contrast in both themes, empty states that say what to do, messages that say what
happened and what to do next, no layout jumps. Findings are fixed the same Day or recorded in
STATUS with a fix Day. "Done" = every row ticked or recorded.

## Consequences
- Format v7; old v6 files load unchanged. Older apps refuse v7 files clearly.
- One more table to keep up when real parts are added (a unit test fails if a link breaks the rules).
- The pin line needs the netlist on hover; it is already built for the views, so no extra solve.
