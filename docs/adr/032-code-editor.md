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
