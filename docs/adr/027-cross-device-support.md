# ADR 027 — Supported browsers and devices, and the editing frame budget

- Status: accepted (Day 31)
- Deciders: Claude (technical design, under the owner's industry-standard rule: choose the best
  option and own it); owner (test hardware)

## Context
PLAN Day 31: "Cross-device test: Chrome, Edge, Firefox, Safari on Windows, macOS and Linux; 8 GB
RAM laptop with integrated graphics. Fix performance issues. Done when: 60 fps editing on a
low-end laptop." The PRD targets desktops and laptops only, in a browser, usable on an 8 GB laptop
with integrated graphics (Low-end mode).

Until Day 30 every automated browser test ran in Chromium on Linux only. The owner tests on
Windows (Chrome, Edge, Brave). The owner has no Mac and no Linux desktop (WSL only).

The owner's test laptop (2026-12-16): Intel Core i7-8550U (4 cores / 8 threads, 15 W, 2017),
12 GB RAM, Intel UHD Graphics 620 (integrated) plus AMD Radeon 530 (2 GB), Windows 11. It is a
realistic mid/low-end laptop; a true low-end 8 GB laptop (Celeron / Pentium Silver / i3 class) is
2–4× slower per core.

The web features the studio relies on set the oldest browsers that can run it:
- Tailwind CSS 4 (cascade layers, `@property`, `color-mix()`, `oklch()`): Chrome / Edge 111,
  Firefox 128, Safari 16.4.
- The Popover API (menus, tooltips): Chrome / Edge 114, Firefox 125, Safari 17.
- Pointer events with pointer capture, `ResizeObserver`, `structuredClone`, IndexedDB, module Web
  Workers, `CompressionStream` (share links): all in those versions.
- WebGL2 (3D labs later; today only for the Low-end check): all of them.

## Decision
1. **Support matrix.**

   | Browser | Engine | Oldest supported | Windows | macOS | Linux |
   |---|---|---|---|---|---|
   | Chrome | Chromium | 114 | ✅ | ✅ | ✅ |
   | Edge | Chromium | 114 | ✅ | ✅ | ✅ |
   | Brave, Opera, Vivaldi | Chromium | (same as Chrome) | ✅ | ✅ | ✅ |
   | Firefox | Gecko | 128 (ESR) | ✅ | ✅ | ✅ |
   | Safari | WebKit | 17 | — | ✅ | — |

   Phones and tablets are not supported (PRD non-goal); the studio may open there but is not
   tested. Browsers older than the oldest supported version get a clear notice (Step 5), not a
   broken page.

2. **How each cell is tested.**
   - **CI, every pull request** (GitHub-hosted runners; free for this public repository):
     - Linux: the full browser suite in Chromium, Firefox and WebKit (three parallel jobs).
     - Windows: the full suite in Chromium and Firefox. (Edge is Chromium; Chrome on Windows is
       covered by the Chromium engine. The Windows job catches font, path, line-ending and
       high-DPI differences.)
     - macOS: the full suite in WebKit, Playwright's build of Safari's engine. It is the closest
       automated stand-in for Safari; it shares WebKit and JavaScriptCore but not every Safari
       setting.
   - **The owner, on real hardware** (final test of the Day): Chrome, Edge and Firefox on the
     Windows laptop above, including the frame-rate overlay (rule 3).
   - **Real Safari on a Mac and a real Linux desktop**: no device yet. They are listed in
     `docs/testing/deferred-tests.md` and run before v1.0, when the owner has a Mac. WSL is not used
     as a Linux desktop: WSLg draws through a remote-desktop layer, so its frame rate would mislead;
     the Linux CI runners already cover the Linux engines.

3. **The editing frame budget: "60 fps editing".** Editing means: dragging a selection of parts,
   panning, zooming, and drawing a wire, on a circuit of 60 parts with wires, with the simulation
   running. The budget, measured with `requestAnimationFrame` and the Long Tasks API:
   - at least **55 frames per second** on average while editing;
   - **95 % of frames within 20 ms** (one 60 Hz frame is 16.7 ms; 20 ms allows timer jitter);
   - **no main-thread task of 50 ms or more** (the "long task" limit browsers use for jank).

   It is checked in two ways:
   - **Automated, in CI (Chromium):** the same editing actions with the CPU slowed by Chromium's
     DevTools throttling, calibrated to the slowest 8 GB laptops sold (Pentium Silver / Celeron N
     class, about 450 single-core in Geekbench 5): **3× on a GitHub runner** (about 1 300), **2.5×
     on the owner's i7-8550U** (about 1 100). 4× was first chosen and is too harsh: it is below the
     slowest Celeron. Firefox and WebKit have no CPU throttling, so the budget runs in Chromium
     only; the other engines run every functional test.
   - The budget is measured on a **production build** (the dev server is several times slower)
     and in **normal mode** (Low-end mode off): an 8 GB, 4-thread laptop with integrated graphics
     does not switch Low-end mode on by itself.
   - **On the owner's laptop:** **Help ▸ System information** gets a frame-rate meter (Step 6) that
     shows frames per second and the slowest frame of the last few seconds while editing.

4. **Performance fixes follow measurements.** The frame-time test (Step 3) records a baseline on
   this computer and in CI; every fix (Step 4) states the before and after numbers. Heavy work stays
   in the simulation worker (CLAUDE.md); the main thread only draws.

5. **What the measurements found (Day 31, Step 4).** On the 62-part test circuit, running, at the
   calibrated slowdown, the studio started at 2–24 fps. The fixes, each measured:
   - the canvas toolbars (tooltips) and the grid are memoized with stable handlers: no re-render
     on every mouse move;
   - a wheel zoom scales the drawn picture on the compositor and draws the new zoom once the wheel
     rests (150 ms), like panning;
   - the drawing and what changes every frame (wire preview, ghosts, selection box, current dots)
     are two stacked SVGs: Chrome re-records the paint of a whole `<svg>` when anything in it
     changes;
   - the tool ghost reads the pointer from a small store, so only it re-renders on a move;
   - a drag that only shifts selected items (`isPureMove`) moves wires and labels by transform,
     with no redraw per grid step; each wire is memoized, so a stretching drag redraws two wires;
   - live values while Run plays arrive as React transitions (one low-priority render each), are
     shown at most twice a second during a gesture, and unchanged LED glows, meters and outputs
     keep their identity;
   - the current-flow dots move by a CSS animation (duration = speed) instead of a script setting
     100 dash offsets every frame, which alone cost half the frames.

## Consequences
- Every pull request runs the browser suite six times (3 engines on Linux, 2 on Windows, 1 on
  macOS). The jobs run in parallel, so CI takes about as long as the slowest job; free minutes are
  not limited for public repositories.
- A test that relies on Chromium-only behaviour must say so and skip the other engines with a
  reason; a feature that differs by engine gets a fallback, never a broken path.
- Safari support is only as good as WebKit in CI until a real Mac is available.
- The frame budget is a CI gate: a change that makes editing slow fails the pull request.
