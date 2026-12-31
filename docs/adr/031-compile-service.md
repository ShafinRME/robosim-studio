# ADR 031 — Compile service: arduino-cli in Docker, cache, limits, rate limiting

- Status: accepted (Day 36)
- Deciders: Claude (technical design, under the owner's industry-standard and security-first rules); owner (review)
- Builds on: ADR 028 (MCU architecture, board files), ADR 029 (strict HEX loader, no Arduino-core
  binary in the repository), PRD §7 (the compile service is the only server-side code; free tiers)

## Context
Days 34–35 run firmware on an emulated ATmega328P, but only built-in programs or a `.hex` the user
brings. Day 36 adds the compiler: an Arduino sketch goes to a server, comes back as Intel HEX.
Done when a warm compile takes < 10 s and a cached one < 1 s. The service runs untrusted C++
through a compiler, on Render's free plan (0.1 CPU, 512 MB, sleeps after 15 idle minutes).

### Measurements (Day 36, i7-8550U, Docker Desktop; "0.1 CPU" = `--cpus=0.1 --memory=512m`)
| Case | Full CPU | 0.1 CPU |
|---|---|---|
| arduino-cli with a fresh `--build-path` (rebuilds the core every time) | 1.2 s | 22–26 s |
| Default build folder, core from the cache | 0.8 s | 6.4–11.5 s |
| + `GOMAXPROCS=1`, empty library index (final) | 0.8 s | median of 3: 7.1–7.7 s |
| Same sketch again (result cache) | 5–30 ms | 5–96 ms |
CPU per warm compile (container CPU counter): avr-gcc tools ≈ 430 ms (LTO link 190 ms, sketch
94 ms, preprocessing 90 ms), arduino-cli itself ≈ 380 ms with `GOMAXPROCS=1` (median 506 ms and
wide swings without: its parallel garbage collector spends a throttled quota in bursts).

## Decision

### 1. Toolchain and image (`apps/compile/Dockerfile`)
- arduino-cli **1.6.0** (1.6.1 was one day old: our 3-day supply-chain rule), checked by SHA-256
  from the release's checksum file; AVR core **arduino:avr 1.8.8** from Arduino's signed package
  index; base image `node:22-bookworm-slim` pinned by digest (Dependabot `docker` updates it).
- **Licences.** arduino-cli and avr-gcc are GPL-3.0, the Arduino AVR core LGPL-2.1. They are
  downloaded into the image at build time and run as separate programs: nothing of them is in the
  repository or linked into our MIT code (the same line as ngspice, ADR 024). The HEX a user
  compiles is their program, built with the LGPL core as any Arduino IDE build is.
- Runs as user `compiler` (uid 10001); the service code is owned by root and read-only; `tini` is
  PID 1 so processes a timeout kills are reaped.
- **The core cache is warmed at build** with exactly the service's flags, and arduino-cli keeps
  its **default build folder**: only then does it link the cached `core.a` (with `--build-path` it
  rebuilds the core: 25 s at 0.1 CPU). The service removes that folder after each job.
- The 62 MB library index is replaced by an empty one: arduino-cli parses it on every compile and
  downloads it again when it is missing. Libraries are installed at build from the same index, at pinned
  versions (`--no-deps`), before it is emptied.
- **Libraries are precompiled at build** (Day 42, `docker/precompile-libraries.sh`): a sketch with the
  Adafruit display library took 40–49 s at 0.1 CPU, with `precompiled=full` archives 14–20 s and the
  same flash size. Each archive's link flags name the libraries it depends on, or the link fails when
  a sketch calls only the outer one. The smoke test compiles such a sketch.
- **Which libraries** (Day 43): `docker/libraries.txt`, name, version and licence. LGPL-2.1 libraries (Servo,
  Stepper, LiquidCrystal) are in the image only, by the owner's decision of 2026-12-27 (ADR 038 §1).
- No npm packages at run time: Node 22 runs the TypeScript sources directly (type stripping, so
  only erasable syntax); `node:http`, `node:crypto`, `node:child_process`. Nothing to audit or
  update but Node itself.

### 2. API
- `GET /health` → `{ status: "ok", toolchain: { cli, core } }` (also wakes a sleeping instance).
- `POST /compile` with `{ board: "arduino-uno", files: [{ name, content }, …] }`, the first file
  the main `.ino`. Board ids are ours (ADR 028), mapped to FQBNs on the server.
- 200 `{ ok: true, hex, memory: { flash, flashMax, ram, ramMax }, diagnostics, board, toolchain,
  cached, compileMs }` · 422 `{ ok: false, diagnostics, log, … }` when the sketch has errors ·
  errors `{ error: { code, message } }`: 400 `invalid_request` / `bad_json` / `unsafe_source`,
  403 `origin_not_allowed`, 404, 405, 413 `too_large`, 415, 429 `too_many_requests` /
  `too_many_compiles` (with `Retry-After`), 500 `internal` (no details to the client), 503 `busy`,
  504 `compile_timeout`.
- A diagnostic is `{ severity, file, line, column, message, detail }`: the file is the sketch's
  own name (`blink.ino`), line and column as the compiler gives them (arduino-cli maps `.ino` lines
  back), so the Day 37 editor can jump to them. Server paths never reach the client: the job
  folder becomes nothing, the toolchain folder `<arduino>/`, the build folder `<build>/`, any other
  absolute path its file name.

### 3. Input checks (`request.ts`, `source-guard.ts`)
- Strict JSON shape (unknown fields refused), ≤ 16 files, ≤ 100 000 characters each, ≤ 256 KiB in
  all, body ≤ 512 KiB, no NUL. File names `[A-Za-z0-9][A-Za-z0-9_-]{0,62}` + `.ino .h .hpp .c .cpp`,
  unique ignoring case: no paths, no dots, nothing hidden.
- **Source guard.** The compiler copies any file it can read into an error message or the HEX
  (`#include "/etc/passwd"`, `asm(".incbin …")`). Refused: `#include` / `#include_next` / `#import`
  / `#embed` with an absolute path, a drive letter, a backslash or a `..` step, or a computed
  (macro) name; `__has_include` with the same; `.incbin` / `.include` anywhere; `#pragma GCC
  dependency` and `_Pragma`. Comments, line splices and the `%:` digraph are handled first, so
  `#/**/include` and `#inc\⏎lude` are caught. This is defence in depth, not the boundary: string
  concatenation inside `asm()` can still reach `.incbin`. The boundary is that **the container
  holds nothing private**: no secrets in its environment or files, the compiler gets a clean
  environment (PATH, HOME, locale, `GOMAXPROCS`, arduino-cli folders only), and a compile needs no
  network (verified with `--network none`).

### 4. Running a job (`runner.ts`)
- A fresh folder per job (`mkdtemp`), files written with `wx`; arduino-cli `compile --format json
  --warnings default`; the folder and the job's build folder are removed afterwards, and build
  folders older than the timeout + 60 s are swept (a killed job never reports its folder).
- **Limits.** Wall clock 120 s (`COMPILE_TIMEOUT_MS`; 60 s until Day 47), then the whole process group is killed →
  504. Every avr-gcc tool runs through a wrapper (`compiler.path` build property) with `ulimit`:
  384 MiB virtual memory, 60 s CPU, 64 MiB per written file. A memory or CPU limit hit is the
  sketch's fault: 422 with a plain sentence (tested: a 2³⁴-token macro bomb → "ran out of
  memory", 8 s; served from the cache in 22 ms the second time). Output is capped (8 MB JSON,
  16 000-character log, 100 diagnostics, 1 MB HEX).

### 5. Cache, queue, rate limits
- **Result cache:** SHA-256 over toolchain versions, FQBN and every file name and text in order;
  successes and sketch errors are cached (deterministic), timeouts and internal faults are not.
  In memory, least recently used first out, 32 MiB (`CACHE_MAX_BYTES`), no entry over a quarter of
  it. In memory only: a sleeping instance starts empty, which is acceptable for v1.
- **One compile at a time** (0.1 CPU: parallel jobs only slow each other and risk the 512 MB); at
  most 4 waiting (`COMPILE_MAX_QUEUE`), more → 503 with `Retry-After: 5`.
- **Rate limits per client**, token buckets: all requests 30 burst / 60 per minute; compiles that
  miss the cache 6 burst / 6 per minute. Cache hits need no compile token. At most 10 000 clients
  are tracked. The client is the socket address, or with `TRUST_PROXY_HOPS=1` (Render) the
  right-most `X-Forwarded-For` entry, the one Render's proxy wrote: a client cannot forge it.

### 6. HTTP hardening (`server.ts`)
- CORS: `ALLOWED_ORIGINS` lists exact origins (checked at start: no `*`, no paths); a request
  with any other `Origin` is refused with 403 before any work; requests without `Origin` (curl, the
  smoke test) are allowed and rate-limited. Preflight allows `POST` + `Content-Type` only.
- Only `application/json` (no CORS "simple request" bypass); body size checked from the header and
  while reading.
- Headers on every answer: `Cache-Control: no-store`, `Content-Security-Policy: default-src 'none';
  frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, HSTS.
- Timeouts: headers 20 s, whole request 30 s, keep-alive 75 s (longer than the proxy's).
- Logs: one JSON line per request with method, path, status, cache, times; never the source or the
  client address. Internal faults are logged with their reason and answered without it.
- Settings come from the environment with bounds (`config.ts`): a wrong value stops the start.

### 7. The studio (`apps/web`)
- **Program → From file (.hex or .ino)** (the Day 34 choice, renamed; the project format is not
  changed: saved sketches come with the editor on Day 37). A `.ino` goes to the service as one
  file; the name is made acceptable (`My Blink (2).ino` → `My_Blink__2_.ino`) and the person's
  own name is shown in every message. The HEX is checked again by the strict loader (ADR 029).
- Errors: one red Console line each, `file:line:column: error: message` (at most 8, then a count);
  warnings orange; the board's program is not changed. After 12 s without an answer (longer than a
  warm compile at 0.1 CPU, so only when the server was asleep: owner test, 8.3 s warm) the Console
  explains that the free server may be waking up; the request gives up after 150 s.
- Core reads the answer (`readCompileResponse`, zod, limits on every field); the `fetch` call is
  in the web app, so core stays free of I/O. Requests carry no cookies and no referrer.
- **CSP:** `connect-src` adds the service's exact origin only. Vercel builds take it from the
  `NEXT_PUBLIC_COMPILE_URL` project variable (none → the studio says compiling is not available);
  every other build (dev, CI, local tests) uses `http://localhost:3200`. Guarded by the e2e
  security-header test.

### 8. Deployment (`render.yaml`, `docs/guides/render.md`)
- Render Blueprint: Docker, **free**, Singapore, health check `/health`, rebuilt only when
  `apps/compile/**` changes; `ALLOWED_ORIGINS` = the public site and the develop preview (pull-
  request previews are refused on purpose: their addresses change); `TRUST_PROXY_HOPS=1`.
- **Warm-up at start:** the service compiles a tiny sketch through its own queue as soon as it
  starts (measured locally: 12.3 s right after start, then ≈ 4.5 s), so the first visitor after a
  wake-up does not pay for reading the toolchain from disk.
- The owner creates the service and sets the Vercel variable (guide); Claude never operates the
  accounts.

### 9. Tests
- Unit tests (96 in the service, 15 for the client): request shapes and names, the guard (18 refused tricks, 10 allowed forms, line
  numbers after splices), arduino-cli JSON from real runs, path scrubbing, resource-limit messages,
  cache eviction, rate limits, the queue, config bounds, and the HTTP routes with a fake compiler
  (cache hit, 422, CORS, 403/415/400/413/404/405/429/503/504/500, forged `X-Forwarded-For`, logs).
- CI job **Compile service · Docker image**: builds the image, runs it at 0.1 CPU / 512 MB, warms
  up once, then `scripts/smoke.mjs`: median of 3 warm Blink compiles < 10 s, cached < 1 s, a
  Serial/String/float sketch, errors with file:line, no server paths, the guard.

### Found on the way: a false pin warning with real firmware
The first compiled Blink showed *A1 pin D13 supplies 96.4 mA … would be damaged* at t = 0. The
Arduino core's `pinMode(13, OUTPUT)` drives the pin LOW and `digitalWrite(13, HIGH)` follows ≈ 4 µs
later, inside one input quantum: the co-simulation checked the circuit's LOW edge against the
chip's mode at the end of the quantum (HIGH), i.e. a HIGH driver into 0 V. Pins are now checked
against the drive that was applied to the circuit (ADR 030 §4 note); regression test with our own
assembler (gaps of 0–400 instructions), and the e2e sketch test checks there is no pin line.

## Consequences
- **Live on Render free (2026-12-19, from Dhaka):** warm Blink median of 3 **2.0 s** (2124 / 2039 /
  1954 ms), Serial sketch 2.4 s, cache hit 64 ms, warm-up at start 2.2 s; CORS, 403 for other
  sites, headers and the per-visitor limit (forged X-Forwarded-For ignored) checked live. Render's
  free CPU is faster than Docker's 0.1 quota (local: median 7.1–7.7 s), so the target holds with a
  wide margin.
- A sleeping Render instance takes time to wake (the web client says so: half 2).
- The cache does not survive a restart; a shared cache (Redis, a disk) is not needed for v1.
- Toolchain upgrades are a Dockerfile edit (versions + checksum) and change every cache key.

## Alternatives rejected
- **Fastify / Express + middleware:** more code to audit for two routes; `node:http` does it.
- **`--build-path` per job:** clean, but the core is rebuilt every time (25 s at 0.1 CPU).
- **arduino-cli daemon (gRPC):** saves its start-up (~250 ms CPU) but needs a gRPC client
  dependency and long-lived state; not worth it at this size.
- **Calling avr-g++ directly:** fastest, but re-implements Arduino's sketch preprocessing
  (prototypes, `#line`); the output would no longer be exactly what the Arduino IDE builds.
- **`GOGC=off`:** a little less CPU, but arduino-cli's memory would grow toward the 512 MB limit.
