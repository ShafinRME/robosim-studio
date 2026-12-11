# ADR 017 — Interactive parts: on-canvas controls and live changes while running

- **Status:** Accepted (owner delegated technical choices, 2026-11-26: "you choose the best option")
- **Date:** 2026-12-03 (Day 21)

## Context
Until Day 20 a learner changes a circuit only through the Inspector, and any change while Run plays
restarts the simulation from t = 0. A lab bench works differently: you flip a switch, press a button,
turn a pot, shine a torch on an LDR or warm a thermistor **while the circuit runs**, and watch the
meters and the scope respond. "Done when": turning the pot changes voltages live. The Arduino lab
(Phase 2) and the sensors lab (Phase 4) read exactly these parts.

## Options
- **What a change does while Run plays:** (A) restart from t = 0, as now — a capacitor that had
  charged empties again on every turn of the pot, useless for a bench; (B) **continue from the present
  time** with the new value (proposed), as SPICE does at a switch event and as every interactive
  circuit simulator does.
- **How the run takes the new value:** rebuild the whole run with copied state (complex, slow), or
  **swap only that part's device in place** (proposed): same nodes, same branch and state slots, new
  value; then restart the integrator like after a source edge (ADR 016).
- **Where the controls live:** only in the Inspector (one more click, the canvas is not a bench),
  click on the symbol itself (clashes with selecting and dragging a part), or **a small control on the
  canvas next to the part** (proposed): a toggle, a press pad or a slider, always where the part is.
- **Momentary push button:** store "pressed" in the project (every press would be an edit, saved and
  undoable — wrong), or **hold it only while the mouse or key is down** (proposed): a run-time value
  that is never saved and never in the undo history.

## Decision

### 1. Live properties
- A property may be marked **`live`**: a control a person operates while the circuit runs — the
  switch's *Closed*, the pot's *Wiper position*, the push button's *Pressed*, the LDR's *Light*, the
  thermistor's *Temperature*. Everything else (resistance, β, contact type…) is a design value.
- When the drawing changes, the studio compares it with what is running (`liveChanges`, pure, in
  `@robosim/core`). If **only live values** changed (same parts, pins, wires and design values), the
  running simulation receives just those values; anything else restarts from t = 0 as before.
- The transient swaps the device of each changed part (`run.setProps`), keeping its nodes, branches
  and state slots, and restarts the integrator at the present time: backward Euler, a tiny first
  step, fresh error history — the same rule as a source edge (ADR 016), because a switch flip is a
  jump. Capacitor and inductor states carry on. Values are validated like any property; a bad value
  is refused and the run continues unchanged.
- Live DC results (without Run) need nothing new: they already re-solve after every edit.

### 2. Parts
| Part | Type / designator | Live control | Model |
|---|---|---|---|
| Switch (SPST) | `switch.spst` / SW (exists) | *Closed* | 1 mΩ closed, 1 GΩ open (unchanged) |
| Push button | `switch.push-button` / SW | *Pressed* (momentary) | same contact model; *Contact* NO (makes when pressed) or NC (breaks when pressed) |
| Potentiometer | `resistor.potentiometer` / RV (exists) | *Wiper position* 0–100 % | linear taper (unchanged) |
| LDR | `sensor.ldr` / LDR | *Light* 0–100 klx | R = R₁₀ · (E / 10 lx)^−γ, capped at the dark resistance; defaults R₁₀ = 10 kΩ, γ = 0.7, R_dark = 1 MΩ (a typical 5 mm CdS cell); E = 0 gives R_dark |
| NTC thermistor | `sensor.ntc-thermistor` / TH | *Temperature* −40…125 °C | β model R = R₂₅ · exp(β (1/T − 1/298.15 K)); defaults R₂₅ = 10 kΩ, β = 3950 K; no self-heating |
- The LDR responds instantly (real cells lag by tens of ms; later, if a lab needs it). Light is in
  lux: about 1 lx moonlight, 10 lx a dim room, 500 lx an office, 100 klx sunlight.

### 3. Controls on the canvas
- Under each interactive part, a small **control chip** drawn by the canvas in our own style (not part
  of the symbol): a toggle for the switch, a press pad for the button, a slider with its value for the
  pot, the LDR and the thermistor. Clicking or dragging a chip never selects or moves the part.
- Mouse: click the toggle; press and hold the pad; drag a slider, or turn the mouse wheel over it
  (fine steps with Shift). Keyboard: every chip is focusable (Tab); Space / Enter toggles or presses
  (held while the key is down), arrow keys move a slider by 1 % (10 % with Page Up / Down), Home / End
  go to the ends. Chips have accessible names ("SW1 closed", "RV1 wiper 50 %").
- **Undo:** a switch flip is one edit ("Toggle SW1"); a whole slider drag or a burst of wheel turns
  is **one** edit ("Set RV1 wiper"), merged in the history while the gesture lasts. Holding the push
  button is never an edit and is not saved; it is released when the window loses focus.
- The chips are hidden when zoomed out too far to use them, and follow the part when it moves.

## Consequences
- `PropertyBase` gains `live?: boolean` and `momentary?: boolean` (momentary = never saved, run-time
  only); `checkPart` checks them (a momentary property is boolean and live).
- New quantity `illuminance` (lx). New category use: `input` for the LDR and thermistor.
- `TransientRun.setProps` and the worker call `setLive(changes)` (input validated as untrusted).
- The project store gains an optional merge key on `apply`, so one gesture is one undo step.
- Day 23 (owner test): a chip can sit on wires and value tags, so it can be dragged by a grip at its
  left end. The offset from its usual place is saved as `part.controlOffset` (whole mils, at most
  ±5000, snapped to 10) — project format v5; a v4 project has none, so its migration changes nothing.
  The move is one undo step; double-clicking the grip removes the offset.
- The Arduino and sensors labs reuse the same controls and live path for their inputs.
