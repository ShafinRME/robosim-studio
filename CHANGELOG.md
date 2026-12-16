# Changelog

All notable changes to RoboSim Studio. Versions follow [Semantic Versioning](https://semver.org/);
before 1.0, minor versions may change anything.

## 0.1.1 — 2026-12-16

### Fixed

- **A way back from the studio:** the logo (top left) now goes to the home page, as in most web apps;
  **Help → Home page** (also in the command palette) and **Help → Documentation** were added. Projects
  and the layout are saved, so leaving the studio loses nothing.

## 0.1.0 — 2026-12-16 · Phase 1: Circuit Lab

The first lab: draw a circuit, simulate it, measure it, build it on a breadboard and export it.

### Added

- **Schematic editor:** place, move, rotate and mirror 34 parts on a grid with IEC or ANSI symbols; wires
  that end on pins by themselves, T-junctions, net labels; copy / paste / duplicate; every change undoable;
  wire colours; pin names and net voltages on hover.
- **Parts:** resistors, capacitors, inductors, sources (DC voltage, DC current, battery, function generator), switches, buttons,
  potentiometer, LDR and thermistor, diodes, Zener, LEDs (also RGB), BJTs, MOSFETs, op-amps, voltage
  regulators (7805, AMS1117-3.3), fuse, motor, buzzer, relay and displays, each with a datasheet link
  where one exists.
- **Simulation:** live DC operating point while you draw, with plain-language problems and warnings; Run
  plays the circuit in time (transient analysis); interactive parts change the circuit while it runs;
  current-flow dots; LED light, motor speed and buzzer sound.
- **Instruments:** multimeter (V, A, Ω), oscilloscope with two channels, function generator.
- **Analysis:** DC sweep and AC / Bode plot; SPICE netlist export, cross-checked against ngspice in CI.
- **Breadboard view** that stays in step with the schematic: what is only on one side is shown and can be
  built with a click.
- **Export:** schematic as SVG or PNG (150–600 dpi, light / dark), bill of materials as CSV.
- **Examples:** 15 circuits from Ohm's law to an active filter, each checked against the textbook in CI;
  project notes.
- **Speed and browsers:** 60 fps editing on the slowest 8 GB laptops (checked in CI); Chrome, Edge, Firefox
  and Safari tested on Windows, macOS and Linux; View → Show frame rate; a notice in browsers that are
  too old.
- **User Manual** (PDF) covering every feature above.

### Changed

- The studio opens faster: dialogs and hidden panels load when first used (Lighthouse desktop: studio 97,
  home page 100 in CI; 92 on the owner's 2017 laptop).

### Security

- No known vulnerabilities (`pnpm audit` gate); CodeQL; SHA-pinned CI actions; strict headers and CSP.
- Everything read back (projects, `.rsim` files, share links, drag data, examples) is validated and
  size-limited; the clipboard and drag-and-drop never trust another page's data.

### Known limitations

- Circuits with two voltage regulators or a 1 kHz PWM motor run slower than real time on a laptop
  (to be sped up with the motor-control lab).
- No microcontrollers yet (next phase), no 3D yet.
- Real Safari on a Mac and a Linux desktop are tested by CI's browser engines only, not yet by hand.

## 0.0.1 — 2026-11-24 · Phase 0: Foundation

First public release: the studio foundation every lab will be built on. No lab is available yet.

### Added

- **Home page** with what works today, the 10 planned labs, and a chart computed by the real simulation kernel.
- **Studio workspace:** dock, split, tab, float and maximize panels; layout saved and restored; top bar with
  File / Edit / View / Help menus; project tabs; status bar; Console; command palette (Ctrl + K); keyboard
  shortcuts with a help window.
- **Projects:** versioned, validated project format with migrations; undo / redo for every change (Ctrl + Z / Y);
  automatic saving in the browser with restore after a reload; Recent projects; `.rsim` export / import; share
  links that carry the project inside the link (nothing uploaded).
- **Simulation kernel:** fixed 1 ms steps in a background worker, Run / Pause / Step / Stop, speed 0.1×–10×,
  typed Signal Bus, demo model; the page stays smooth while it runs.
- **Low-end mode:** detects slower computers (memory, cores, WebGL2, software graphics) and switches itself on with a
  stated reason; Help → System information.
- **Error screens** for pages, the studio and each panel; Page not found.
- **User Manual** (PDF) covering every feature above.

### Security

- Strict security headers and Content Security Policy (no `eval`), SHA-pinned CI actions, CodeQL, Dependabot,
  `pnpm audit` gate (0 known vulnerabilities), 3-day release-age guard for dependencies.
- Everything read back (saved projects, `.rsim` files, share links, layouts) is size-limited and validated;
  zip-bomb and decompression-bomb protection.

### Known limitations

- Studio start-up: Lighthouse desktop Performance 85–88 (home page 100); to be optimized when labs add panels.
- Desktop and laptop browsers only (no phone / tablet layout).
