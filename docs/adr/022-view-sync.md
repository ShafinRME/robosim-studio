# ADR 022 — View sync: one netlist, ratsnest lines, fixing differences

- Status: accepted (Day 26)
- Deciders: Claude (owner delegated technical choices; industry-standard bar)

## Context
ADR 021 §1 made the breadboard a real circuit source: one part list, two placements, one netlist
built from the schematic's wires and labels **plus** the breadboard's strips and jumpers. So the
simulation always sees one circuit. What was missing: when the two views **disagree** (a wire in
the schematic that is not built on the board, or a strip that joins pins the schematic keeps
apart), nothing showed it. Day 26: "editing one updates the other"; done when round-trip tests pass.

Real tools: Fritzing and KiCad (schematic → PCB) draw **ratsnest lines** — thin straight lines
between pins that should be connected but are not yet — and the user turns them into real
connections. Neither tool builds the layout automatically, and we keep it that way (ADR 021: a
beginner learns by building).

## Decisions

### 1. What is shared, what is per view
- Shared, always in sync because they exist once: the parts (add, delete, rename, properties,
  undo/redo), the selection, the netlist and every result (DC, Run, warnings).
- Per view: the placement (schematic `x, y, rotation, flip`; board `part.board`) and the
  connections drawn in that view (schematic wires and labels; board strips and jumpers).
- Deleting a part anywhere (Delete) removes it from the project, so from both views (one part,
  as in Fritzing). **Shift+Delete** on the breadboard only takes the part off the board
  (`projectEdits.takeOffBoard` clears `part.board`): it stays in the schematic with its wires and
  goes back to the "Not on the breadboard" tray.

### 2. Per-view connectivity
For the parts on the breadboard (they have `part.board` and a footprint), two partitions of their
pins are computed with the same `buildNetlist` the solver uses:
- **schematic nets**: wires, pin-on-pin, net labels (same name = one net), ground symbols;
- **board nets**: strips and jumpers; ground symbols (their lead) are ground, as in the solver.
Pins of parts not on the breadboard take no part in the comparison.

### 3. Ratsnest lines (the difference)
- **To build** (drawn on the breadboard): pins that are on one schematic net but on different
  board nets. For each schematic net, its board groups are linked by a minimum spanning tree
  (Kruskal), each edge the closest pin pair of two groups in board coordinates: the fewest,
  shortest lines, as Fritzing and KiCad do. Dashed, amber.
- **To draw** (drawn on the schematic): pins that are on one board net but on different schematic
  nets, linked the same way in schematic coordinates.
- A to-draw line is a **conflict** when both of its schematic nets are already connected to
  something else (two or more pins, or ground): the board joins two nets the schematic keeps
  apart — usually a lead in the wrong row. Conflicts are red in both views and counted.
- Pins whose part is on the board but not in a hole keep their lines (to the pin's position).
- Recomputed from the project after every edit (memoised), so an edit in either view updates
  both views at once; no stored ratsnest, nothing to get out of date, nothing in the file format.

### 4. Fixing a difference
- Click a to-build line on the breadboard: a jumper is added from a free hole of one pin's strip
  to a free hole of the other's (the closest pair; a hole is free when no lead or jumper end is in
  it). If a pin is in no hole, or a strip has no free hole, a message says what to do instead.
- Click a to-draw line on the schematic: a wire is added from pin to pin, one corner (L-route),
  the corner chosen so the wire passes over the fewest other pins. One undo step each.
- A fix is refused, with a message, when it would connect more than the line shows: a pin with
  another wire passing over it (ending a wire there would cut that wire and join its net,
  ADR 009), or two pins already joined on the board.
- Conflicts are not "fixed" automatically: which view is right is the learner's call (move the
  lead, or draw the wire). The message names both nets.
- Parts that are wired in the schematic but not yet on the breadboard are listed first in the
  "Not on the breadboard" tray, with a count of what is still to build.

### 5. Performance
Two `buildNetlist` runs and one MST per net: tens of microseconds for the example circuits,
about 10 ms for 500 parts (tested), so no worker is needed. Computed only while the
Breadboard panel or the schematic is shown.

### 6. Cross-probing
One selected schematic wire or label, or one breadboard jumper, lights its whole net (the full
netlist, both views joined) in **both** views: the net's wires and pins in the schematic, its pins
and strips on the breadboard, and the net name in each view's header. A selected part is already
selected in both views (one selection, ADR 021 §6).

## Consequences
- Every edit is already reflected in both views because there is one part list (no copying,
  no sync messages); this ADR only adds the comparison and the fix actions.
- Round-trip tests (`sync-roundtrip.test.ts`, 120 seeded random circuits): following the ratsnest
  ends with one circuit (schematic nets = board nets for the parts on the board, and the full
  netlist = the schematic's); every fix makes progress; undoing every fix restores the first
  ratsnest; save–load (.rsim), delete, take-off-board and property edits keep both views
  consistent.
- Alternatives rejected: auto-routing the board from the schematic (hard, and removes the learning);
  auto-drawing schematic wires from the board (the schematic layout is the user's); storing a
  "sync state" in the project (can go stale).
