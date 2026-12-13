# UX review checklist (ADR 023 §5)

A fixed list run over every panel. Re-run it whenever a panel is added or changed a lot. A row is
**done** when it passes, or when the finding is fixed or recorded in `docs/STATUS.md` with a fix Day.

**Run:** Day 27 (2026-12-13), dark and light themes, 1366 × 768 and 1024 × 768, in the in-app
browser and in the owner's Brave. Panels: menu bar, toolbar, project tabs, Explorer, Parts, Canvas
(schematic), Breadboard, Inspector, Console, Oscilloscope, status bar, command palette.

| # | Check | How it was checked | Result |
|---|---|---|---|
| 1 | Every control has a name that a screen reader reads | Script over every visible button, link, input, tab, menu item and option | ✅ all named |
| 2 | Every icon-only button shows a tooltip with its name and shortcut | Script: icon-only buttons with no tooltip or title | ⚠ → ✅ The Breadboard zoom bar (−, +, fit) had none. It now uses the Canvas's toolbar with tooltips |
| 3 | A shortcut named in a tooltip really works | The tooltips compared with each view's key handling | ⚠ → ✅ The Breadboard had no F / + / − keys. Added, same as the Canvas (e2e) |
| 4 | The same control looks and works the same in every view | Canvas and Breadboard compared side by side | ⚠ → ✅ The Breadboard zoom was a plain number. It is now the Canvas's typable field (owner request) |
| 5 | Every control can be reached with the keyboard and shows a visible focus ring | Tab through each panel | ✅ (new: wire colour swatches, Auto button and datasheet link have focus rings) |
| 6 | Text and lines have enough contrast in both themes | Computed for the new wire colours (WCAG 1.4.11, ≥ 3 : 1); the theme's tokens were checked on Day 05 | ✅ lowest is 3.6 : 1 (yellow, light theme) |
| 7 | Colour is never the only signal | Ratsnest lines, LED states, conflict marks | ✅ conflicts are red dots, not just red (Day 26); jumper and wire swatches have names |
| 8 | Empty states say what to do | Inspector with nothing selected, empty Canvas, empty Breadboard, empty Console | ✅ |
| 9 | Messages say what happened and what to do next | Messages from the ratsnest, zoom, wire colour, Shift+Delete, refused fixes | ✅ e.g. "Zoom not changed: type a number from 10 % to 3 200 %." |
| 10 | Names and units are the same everywhere | Pin tooltips, Inspector, voltage tags, status bar | ✅ one formatter (`formatQuantity`). Tooltips show 4 digits, tags 3 |
| 11 | Hover feedback is quick and never hides what you point at | Pin tooltips, ratsnest labels, hole labels | ✅ a pin's tooltip wins over a line that ends there; tooltips sit beside the pointer |
| 12 | No layout jumps when panels open or the selection changes | Select a part / a wire / nothing; maximize and restore panels | ✅ |
| 13 | Links that leave the app are safe and say so | Datasheet links | ✅ new tab, `noopener noreferrer`, HTTPS to allowed makers, "opens in a new tab" for screen readers |
| 14 | Low-end mode stays light | Breadboard with 34 parts in Low-end mode | ✅ the new shading and LED glow are left out in Low-end mode |
| 15 | Everything still reads well at the smallest supported window (1024 × 768) | All panels at 1024 × 768 | ✅ the Inspector's colour row wraps to two lines and nothing is cut off |

Open findings: none.
