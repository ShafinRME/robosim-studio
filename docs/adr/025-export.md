# ADR 025 — Export: schematic SVG / PNG and a bill of materials (CSV)

- Status: accepted (Day 29)
- Deciders: Claude (technical design; owner: "do what will make easy and more reliable and long
  term stable solution")

## Context
PLAN Day 29: "Export: SPICE netlist, schematic PNG/SVG, BOM CSV. Done when: exports open in
LTspice/KiCad viewers." The SPICE netlist was built on Day 28 (ADR 024 §3). The schematic on screen
is React SVG styled with CSS variables (`--schematic-ink`, `oklch(…)` colours), zoom-dependent line
widths, selection halos, pin circles, DC labels and other overlays.

Copying the on-screen `<svg>` would carry all of that: CSS variables and `oklch()` colours that
other programs do not understand, the current zoom and selection, the app's web fonts.

## Decision
1. **One SVG writer in `packages/core`** (`schematicSvg`), framework-free and unit-tested. It
   draws from the same geometry the canvas uses (`bodyFor`, `placementTransform`, `placeLabels`,
   `connectivityOf` junctions, `labelBounds`), so the export cannot drift from the screen.
   Output is plain SVG 1.1: hex colours, presentation attributes (no CSS, no `<style>`, no
   scripts, no links, no external resources), generic monospace fonts.
2. **What is drawn:** parts (symbol, designator, value), wires in their colours, junction dots,
   net labels. Never: grid, open-pin circles, selection, hover, DC results, LED glow, ratsnest.
3. **Real size.** The world unit is the mil, so the SVG's `width` / `height` are given in mm
   (1 mil = 0.0254 mm): printed at 100 % the schematic has the real 100-mil grid. Margin 200 mils.
4. **Two palettes**, light (default: dark ink on white, for documents and printing) and dark, each
   with its own background, plus a transparent-background option.
5. **PNG** is the same SVG drawn onto a canvas in the browser at 150, 300 (default) or 600 dpi
   (print resolutions; the drawing is in mils, so dpi is exact), capped at 8 192 px a side
   (memory on an 8 GB laptop; the message says when the resolution was reduced). No second
   renderer.
6. **BOM** (`buildBom`, `bomCsv`): parts grouped by type and every electrical property, so two
   10 kΩ resistors share a row but a 10 kΩ 0.25 W and a 10 kΩ 1 W do not. Columns: Item,
   Quantity, Designators (natural order: R2 before R10), Part, Value, Details, Datasheet.
   Grounds and instruments (multimeter, oscilloscope) are not components and are left out; boards
   and jumpers are listed when the breadboard is used.
7. **CSV safety:** RFC 4180 quoting, CRLF line ends, a UTF-8 byte-order mark so Excel reads "Ω"
   and "µ" correctly. A cell that starts with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'`
   (CSV formula injection, OWASP): a part name is user text.
8. **File names** come from the project name through one shared safe-name function (the SPICE
   one, generalised): `rc-filter-day-28.svg`, `…-bom.csv`.
9. **One Export image window** (File ▸ Export schematic image…; the palette also has "as SVG…" /
   "as PNG…", which open it with that format chosen). It shows a live preview of the exact file
   (the same `schematicSvg` output) and the choices: format, theme, background (solid /
   transparent, previewed on a checkerboard in the theme's tones), symbols (as on the canvas, IEC
   or ANSI) and PNG resolution, with the real size (mm) or pixel size before saving. The last
   choices are kept in this browser (`robosim-export`, validated on read). Every choice is a
   visible segmented radio group, so nothing hides in a drop-down. The BOM needs no choices and
   stays a direct menu item.

## Consequences
- Every new symbol is exported automatically; a unit test exports every registered part.
- Exported SVG opens in browsers, Inkscape, LibreOffice and KiCad's image import; the CSV in Excel,
  LibreOffice Calc and KiCad-style BOM tools.
- The PNG's text uses the viewer's monospace font, so letter shapes can differ slightly from the
  app; positions do not.
