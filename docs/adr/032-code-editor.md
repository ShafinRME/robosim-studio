# ADR 032 — Code editor: CodeMirror 6, sketches saved in the project

- Status: accepted (Day 37)
- Deciders: owner (editor choice, 2026-12-19: "Yes, start with CodeMirror 6"); Claude (design)
- Builds on: ADR 004 (project format, undo on patches), ADR 029 (HEX loader, board programs),
  ADR 031 (compile service: limits, file names, diagnostics)

## Context
Day 36 compiles a single `.ino` picked from disk, and the program is kept for the browser session
only. Day 37 brings the Arduino IDE's core loop into the studio: write the sketch (several files),
compile it, see errors on their lines, put it on the board, and keep it with the project.
Done when clicking an error jumps to its line.

The plan named Monaco. Measured against our rules (8 GB laptops with integrated graphics, strict
CSP, our own visual design, no CDN):

| | CodeMirror 6 | Monaco |
|---|---|---|
| Download (gzip) | ≈ 150–200 kB for what we use | ≈ 1 MB+ core, ≈ 4 MB unpacked, plus workers |
| Build in Next.js 16 / Turbopack | plain ES modules | worker entry points, CSS imports, often a CDN loader |
| CSP | style-mod injects one stylesheet (allowed by our `style-src`) | inline styles + `worker-src blob:` |
| Look | every pixel themable from our tokens | VS Code's look |
| Accessibility | contenteditable, screen-reader tested | good, own approach |
| Licence | MIT (all packages, incl. `@lezer/cpp`) | MIT |

## Decision

### 1. Editor: CodeMirror 6 (owner decision, 2026-12-19)
Packages `@codemirror/{state,view,commands,language,search,autocomplete,lint,lang-cpp}`, all MIT,
pinned, older than three days when added. Loaded only when the Code panel first opens (its own
chunk, like the Breadboard and Oscilloscope panels); never from a CDN. Arduino C++ uses the C++
grammar (`@lezer/cpp`) plus our own highlighting and completion of the Arduino API (`pinMode`,
`digitalWrite`, `HIGH`, `Serial`…), so Arduino words read as Arduino, not as plain identifiers.
The theme is built from the studio's design tokens and follows light / dark. Deep code
intelligence (a language server) is not part of this decision.

### 2. Sketches in the project (format v9)
`project.sketches`: at most one sketch per board part (≤ 8), each `{ part, files, build? }`.
- `files`: 1–16 files, the main `.ino` first (it names the sketch, like the IDE's folder). Names and
  sizes are exactly the compile service's rules (ADR 031 §2: `^[A-Za-z0-9][A-Za-z0-9_-]{0,62}\.
  (ino|h|hpp|c|cpp)$`, no case-only duplicates, ≤ 100 000 characters a file, ≤ 256 KiB together,
  no NUL), so anything the project can hold, the service can compile.
- `build`: the program last **uploaded**: Intel HEX (≤ 1 MB, checked by the strict loader before it
  runs, as any program file), the flash bytes, and a 64-bit FNV-1a fingerprint of the files it came
  from. The fingerprint only tells "edited since upload"; it is not a security check.
- A v8 project has no sketches; the migration changes nothing.

### 3. Upload = what the board runs
Like a real board, the board runs what was last uploaded, not what the editor shows. **Verify**
compiles only; **Upload** compiles, saves the build and sets the board's program to *Sketch*, as one
undo step. Projects therefore run straight after opening, offline and without the compile service.
The program choices are now *Sketch (Code panel)*, the two built-in programs, *From file* (session
only, as before) and *No program*.

### 4. Undo
Sketch edits go through the project history like every other edit (ADR 004), so Undo never
overwrites newer work and a deleted board's sketch comes back with it. Typing in one file merges
into one step until another edit comes between; a merged step that only replaces the same values
keeps just the oldest inverse and the newest value (`history.ts`), so long typing stays one copy
of the file in memory, not one per keystroke. The editor's own Ctrl+Z works inside the editor; the
studio's Undo works everywhere else. The editor commits its text after a short pause and at once
before Verify / Upload, on blur and when the page is hidden.

### 5. Deleting a board deletes its sketch
In the same edit, so Undo brings both back.

## Consequences
- The compile service's limits now live in two places (service and core). Both have tests; the
  e2e test compiles through the real request shape. A change to one must change the other.
- Share links carry sketches; a link too long with the uploaded program falls back to the sources
  only (the receiver presses Upload) — see Day 37 Step 3.
- Program files loaded from disk (`.hex`, `.ino`) stay session-only: a sketch is the saved way.

### 6. Errors on their lines (Step 5)
The compiler's diagnostics (ADR 031: file, line, column, message; notes follow their error) are
shown three ways: CodeMirror lint marks (wavy underline from the column to the end of the word,
gutter dot, message on hover, F8 to the next), a **Problems** list under the editor, and Console
lines that carry their place (`StatusMessage.source`). A click on a problem or a Console line opens
the board's sketch at that file, line and column (`revealInCode`), also when the panel was closed;
the cursor is placed after the panel is laid out, or the browser ignores focus and scrolling.
Marks are put on a file only while its text is the text that was compiled (each check keeps the
compiled texts): after that the editor's own marks, moved along with the typing, stay, and Problems
says the sketch has changed since. Marks are never placed on lines that no longer mean the same.

### 7. Keys
Verify **Alt+R**, Upload **Alt+U** (Arduino's letters; Ctrl+R is the browser's reload and is on the
reserved list). Inside the editor, studio Ctrl shortcuts still work except those the editor keeps:
Ctrl+Z / Ctrl+Y (its own undo) and **Ctrl+/** (comment a line, as in every code editor; outside the
editor it still opens the shortcuts window).

### 8. Examples
*Arduino: Blink* (new, beginner) and *Arduino: button and LED* carry the Arduino sketch that does
what their built-in program does (our own text). They keep running the built-in program, so they
work offline and without the compile service, and no compiled Arduino-core binary enters the
repository (ADR 029). Upload compiles the sketch and switches the board to it.

### 9. Found on the way: zod and `sideEffects`
Core is marked side-effect free for tree shaking, and the file that turned zod's `eval` fast path
off only re-exported `z`: the production bundler sent every import straight to `zod` and dropped
the setting (missing since before Day 37; Day 37's new schema made Firefox report the attempt as a
CSP violation). `packages/core/src/zod.ts` now exports `z` as its own value and is listed in
`sideEffects`; every core file imports zod from it (a test checks), and an e2e test fails on any CSP
violation in the studio.

### Measurements (Day 37)
- Typing (dev build, i7-8550U): 116 keys, main-thread work per key median 0.1 ms, p95 2 ms, max
  6.2 ms; no long task, also when the text is written to the project after a pause.
- The editor is its own chunk, 539 KB (177 KB gzip), downloaded when the Code panel is first
  shown: the studio opens without it (production build: 38 scripts / 2243 KB at open, the Code tab
  adds the one chunk). Two traps, both measured: `next/dynamic` puts a lazy chunk into the page
  load (so `React.lazy` is used), and Dockview creates every panel's component when it builds the
  layout, shown or not (so the panel waits for `api.isVisible`). The other lazy panels (Breadboard
  11 KB, Oscilloscope 22 KB gzip) are still fetched at start: small, left as they are.
