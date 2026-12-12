# ADR 021 — Breadboard view: board geometry, footprints, connectivity

- Status: accepted (Day 25)
- Deciders: Claude (owner delegated technical choices; industry-standard bar)

## Context
Day 25 adds the breadboard: our own visual style and a connectivity model (rails, rows). "Done
when": parts snap to holes and the nets are correct. Day 26 then syncs the schematic and the
breadboard (one netlist; an edit in one shows in the other). ADR 007 already planned for this: the
netlist is built from `connections`, and a breadboard strip is just another connection.

Beginners build on a breadboard, not on a schematic; the breadboard must therefore be a real
circuit source, not a picture.

## Decisions

### 1. One part list, two placements, one netlist (Fritzing's model)
- A part exists once. It has its schematic placement (`x, y, rotation, flip`, ADR 008) and, when it
  is on the breadboard, a **board placement** `part.board = { x, y, rotation }`.
- The netlist joins **both** views' connections: schematic wires and labels (ADR 009) **plus**
  breadboard strips and jumper wires. A circuit built only on the breadboard simulates; one drawn
  only as a schematic does too. When both exist and disagree, Day 26 shows the difference
  (ratsnest lines) and helps fix it.
- The schematic's own drawing aids (junction dots, open pin circles) still come only from the
  schematic, so a schematic never looks connected because of the breadboard.
- Alternatives: two separate circuits per project (confusing: which one runs?); breadboard derived
  automatically from the schematic (no learning by building, and layout is a hard problem).

### 2. Board geometry (our own design, standard dimensions)
- Pitch **100 mil** (2.54 mm), the world unit of the breadboard view is mils as in the schematic.
- **Half size** (400 tie points): 30 columns × rows a–e and f–j, plus two rails on each side of
  25 holes in groups of five. **Full size** (830): 63 columns, rails of 50 holes.
- Rows a–e and f–j are 3 pitches apart across the centre channel, so a DIP package (300 mil)
  straddles it. Rails are continuous along the board (some real full-size boards split them in the
  middle; noted for later as an option).
- **Strips** (what is connected): each column's a–e, each column's f–j, and each of the four rails.
- Board-local hole coordinates (in pitches): column `c` (1-based) at x = c + 1; rows a–e at y = 4…8,
  f–j at y = 11…15; rails at y = 1, 2 (top) and 17, 18 (bottom); rail hole `i` (0-based) at
  x = 3 + i + ⌊i/5⌋. Top: outer rail −, inner rail +; bottom: inner +, outer −.
- `project.breadboard.boards`: `{ id, size: "half" | "full", x, y }` (world mils, on the 100-mil
  grid); up to 8 boards. A project without a `breadboard` shows one half-size board at the origin
  (written into the project at the first breadboard edit).

### 3. Footprints: pins in holes
- Every part type has a **footprint**: its pins' offsets in pitches from pin 1-ish origin (0, 0), and
  a body kind the view draws. Rotation 0/90/180/270 about the origin; no mirroring (real parts
  cannot be mirrored).
- Footprints follow the real packages and pinouts, chosen so that no two pins of a part share a
  strip when placed along a row: axial resistor and diodes 400 mil, inductor 300 mil, ceramic
  capacitor, LED, LDR and NTC 100 mil, trimmer potentiometer 1-W-2 in a row, TO-92 transistors
  2N3904/2N3906 E-B-C, 2N7000 S-G-D, BS250 D-G-S, 7805 TO-220 IN-GND-OUT, AMS1117 breakout
  GND-OUT-IN, LM358 DIP-8 across the channel (pin 1 OUT, 2 −, 3 +, 4 V−, 8 V+), relay and
  7-segment display across the channel, RGB LED R-COM-G-B, buzzer 300 mil.
- Off-board things (battery, bench supply, function generator, multimeter, oscilloscope, motor,
  ground) have **leads**: their pins are lead ends placed in holes like any other pin; the body is
  drawn beside them.
- A pin connects to a hole only when its world position is exactly a hole's position. A pin not in
  a hole connects to nothing on the breadboard.

### 4. Jumper wires
`project.breadboard.jumpers`: `{ id, a: [x, y], b: [x, y], color }`; an end in a hole joins that
hole's strip; two jumper ends in one hole join (same strip). Up to 4 000. (Second half of Day 25.)

### 5. Project format v6
`part.board` (optional) and `project.breadboard` (optional) are added; migration 5 → 6 keeps the
data as it is (both absent). Ids are unique across parts, wires, labels, boards and jumpers.

### 6. View
A **Breadboard** panel, a tab beside the Canvas by default (View menu), so both views can also be
shown side by side. It shares the project, the selection and the undo history with the schematic.
Placing a part from the Parts panel while the Breadboard is the active view puts it on the board
(and at a free place in the schematic). Hovering a hole highlights its strip; pins that sit in a
hole are marked.

## Consequences
- The solver, ERC and results need no change: they see a netlist.
- Every new part needs a footprint (a registry test enforces it).
- Day 26 builds on §1: ratsnest lines and placing a part in one view offering it in the other.
- A 3D breadboard view (owner request 2026-12-12) is built with the 3D lab (Phase 7, Day 111+) on its React Three Fiber engine: a 2D ⇄ 3D switch over the same footprints and placements, the 3D code loaded only when switched on, off in Low-end mode.
