/**
 * The simulation host that runs inside the Web Worker (ADR 006).
 *
 * It owns one simulation, ticks it from its own timer with real elapsed time, and sends snapshots to
 * one listener (the studio) at display rate — never once per step. Clock and timers are injected,
 * so the host is unit-tested without a real worker. Everything that arrives from the main thread is
 * checked: Comlink delivers structured clones, but their values are still untrusted input.
 */
import {
  componentFor,
  createCircuitTransient,
  accuracyFor,
  createCosim,
  MAX_HEX_TEXT,
  MAX_MCU_BOARDS,
  MAX_UF2_BYTES,
  isPythonSketch,
  sketchSchema,
  startBoards,
  createSimulation,
  settlingSpan,
  timeScaleFor,
  type CircuitInput,
  type DcNet,
  type LiveChange,
  type MicroPythonSetup,
  type SketchFile,
  type DcPart,
  type SignalDefinition,
  type SimModel,
  type PinChunk,
  type PinStep,
  type PinWarning,
  type SerialChunk,
  type SerialPort,
  type Simulation,
  type SimulationSnapshot,
  type TraceChunk,
  type TransientRun,
} from "@robosim/core";

/** Tick the scheduler about this often (ms). 4 ms ≈ 4 steps per tick at 1 kHz. */
export const TICK_MS = 4;
/** Send snapshots about this often (ms) by default: ~30 per second is enough for any display. */
export const SNAPSHOT_MS = 33;
const MIN_SNAPSHOT_MS = 16;
const MAX_SNAPSHOT_MS = 1000;
const MAX_WATCHED = 100;
/** Most live values one `setLive` call may carry (ADR 017). */
export const MAX_LIVE_CHANGES = 64;

/** Checks untrusted live changes (ADR 017): plain `{ part, key, value }` records only. */
function liveChangesFrom(changes: unknown): LiveChange[] {
  if (!Array.isArray(changes) || changes.length > MAX_LIVE_CHANGES) {
    throw new SimHostError(`live changes must be a list of at most ${MAX_LIVE_CHANGES}`);
  }
  return changes.map((change: unknown) => {
    const { part, key, value } = (change ?? {}) as Record<string, unknown>;
    const valid =
      typeof part === "string" &&
      part.length <= 64 &&
      typeof key === "string" &&
      key.length <= 64 &&
      (typeof value === "boolean" ||
        typeof value === "string" ||
        (typeof value === "number" && Number.isFinite(value)));
    if (!valid) throw new SimHostError("a live change must be { part, key, value }");
    return { part, key, value } as LiveChange;
  });
}

/** Checks untrusted program files (ADR 029): part id → Intel HEX text, a few, each ≤ 1 MB. */
function programsFrom(programs: unknown): Map<string, string> {
  const files = new Map<string, string>();
  if (programs === undefined) return files;
  if (typeof programs !== "object" || programs === null || Array.isArray(programs)) {
    throw new SimHostError("program files must be { part id: HEX text }");
  }
  const entries = Object.entries(programs);
  if (entries.length > MAX_MCU_BOARDS) {
    throw new SimHostError(`at most ${MAX_MCU_BOARDS} program files`);
  }
  for (const [part, text] of entries) {
    if (part.length > 64 || typeof text !== "string" || text.length > MAX_HEX_TEXT) {
      throw new SimHostError("a program file must be HEX text of at most 1 MB");
    }
    files.set(part, text);
  }
  return files;
}

/**
 * Checks what a Pico starts with (ADR 041): MicroPython's file (bytes, no more than a UF2 file for 2 MB
 * of flash can have) and the Python files of each board, by the project file's own rules.
 */
function microPythonFrom(setup: unknown): MicroPythonSetup | null {
  if (setup === undefined || setup === null) return null;
  const { firmware, files } = setup as { firmware?: unknown; files?: unknown };
  if (!(firmware instanceof Uint8Array) || firmware.length > MAX_UF2_BYTES) {
    throw new SimHostError("the firmware must be a UF2 file of at most 4 MB");
  }
  const byPart = new Map<string, readonly SketchFile[]>();
  for (const [part, list] of Object.entries((files ?? {}) as Record<string, unknown>)) {
    const checked = sketchSchema.safeParse({ part, files: list });
    if (byPart.size >= MAX_MCU_BOARDS || !checked.success || !isPythonSketch(checked.data)) {
      throw new SimHostError("a board's Python files must be main.py and other .py files");
    }
    byPart.set(part, checked.data.files);
  }
  return { firmware, files: byPart };
}

/** The input with live values applied (what Stop and Run start from again). */
function withLive(input: CircuitInput, live: ReadonlyMap<string, LiveChange>): CircuitInput {
  if (live.size === 0 || !Array.isArray((input as { parts?: unknown }).parts)) return input;
  return {
    ...input,
    parts: input.parts.map((part) => {
      const changes = [...live.values()].filter((c) => c.part === part.id);
      if (changes.length === 0) return part;
      const props = { ...part.props };
      for (const change of changes) props[change.key] = change.value;
      return { ...part, props };
    }),
  };
}

export type ModelRegistry = Readonly<Record<string, () => readonly SimModel[]>>;

/** The circuit at the present time, while the circuit model runs (ADR 014). */
export type CircuitSnapshot = {
  /** Circuit time (s); the scheduler's time × `scale`. */
  time: number;
  /** Circuit seconds per simulated (real-time) second. */
  scale: number;
  nets: readonly DcNet[];
  parts: readonly DcPart[];
  /** Why the run stopped, if it could not continue. */
  failure: string | null;
  /**
   * What the oscilloscopes recorded since the previous snapshot (ADR 016): every accepted step of
   * the run. The studio appends it; a time earlier than what it has means a new run.
   */
  trace: TraceChunk | null;
  /**
   * Circuit seconds run per real second over the last five seconds, as a fraction of `scale` (1 =
   * keeping up). Below 1 the computer is too slow for real time; a program's own timing (millis,
   * delays) stays exact, only the wall clock runs ahead. Null until there is enough to measure.
   */
  speed: number | null;
  /**
   * Warnings about the boards' pins found so far in this run (ADR 028 §2: over-current, clamp
   * current, unreliable input levels), each once, oldest first.
   */
  warnings: readonly PinWarning[];
  /** What the boards sent over serial since the previous snapshot (ADR 033). */
  serial: readonly SerialChunk[];
  /** Each board's serial port (baud rate, receiving). */
  serialPorts: readonly SerialPort[];
  /** The boards' pin levels since the previous snapshot, for the Logic Analyzer (ADR 040). */
  pins: readonly PinChunk[];
};

/** Most characters one `writeSerial` call takes (a line typed in the Serial Monitor). */
export const MAX_SERIAL_WRITE_CHARS = 1_024;

/** "Next change" looks this far ahead at most: simulated steps (1 ms each), and real time (ms). */
export const MAX_CHANGE_STEPS = 5_000;
const MAX_CHANGE_MS = 4_000;

/** Averaged light: an LED's, an RGB LED's colours, a 7-segment display's segments. */
const LIGHT = /^(brightness|red|green|blue|seg\..+)$/;

/** The part without the averages of its light; a meter keeps its own. */
function withoutLightAverage(part: DcPart): DcPart {
  if (!part.averages) return part;
  const averages = Object.entries(part.averages).filter(([key]) => !LIGHT.test(key));
  return { ...part, averages: Object.fromEntries(averages) };
}

/** Part type whose readouts are recorded at every step (ADR 016). */
export const SCOPE_TYPE = "instrument.oscilloscope";

/** Ids of the oscilloscopes in an (untrusted) circuit input. */
function scopeIds(input: unknown): string[] {
  const parts = (input as { parts?: unknown } | null)?.parts;
  if (!Array.isArray(parts)) return [];
  return parts
    .filter(
      (part): part is { id: string; type: string } =>
        typeof part === "object" &&
        part !== null &&
        (part as { type?: unknown }).type === SCOPE_TYPE &&
        typeof (part as { id?: unknown }).id === "string",
    )
    .map((part) => part.id)
    .slice(0, 16);
}

export type HostSnapshot = SimulationSnapshot & {
  model: string | null;
  /** Steps actually run during the last second of real time. */
  stepsPerSecond: number;
  /** Present only while the circuit model is loaded. */
  circuit: CircuitSnapshot | null;
};

/** Model id of the circuit (transient) simulation. */
export const CIRCUIT_MODEL = "circuit";

export type HostClock = {
  now: () => number;
  setTimer: (callback: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
};

const realClock: HostClock = {
  now: () => performance.now(),
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export class SimHostError extends Error {
  override name = "SimHostError";
}

const EMPTY: HostSnapshot = {
  model: null,
  state: "stopped",
  steps: 0,
  time: 0,
  dt: 0.001,
  rate: 1,
  behind: false,
  droppedTime: 0,
  signals: {},
  stepsPerSecond: 0,
  circuit: null,
};

export type SimHost = ReturnType<typeof createSimHost>;

export function createSimHost(registry: ModelRegistry, clock: HostClock = realClock) {
  let sim: Simulation | null = null;
  let modelId: string | null = null;
  /** The loaded circuit, while the circuit model runs. */
  let circuit: {
    /** The run, caught up to the scheduler's time. */
    run: () => TransientRun;
    scale: number;
    /** Why it stopped (after catching up). */
    failure: () => string | null;
    /** Whether it has stopped, without catching up (cheap, for every tick). */
    failed: () => boolean;
    /** Whether any oscilloscope is recording. */
    traced: boolean;
    /** Takes new live values (ADR 017); false if the run refused them. */
    setLive: (changes: readonly LiveChange[]) => boolean;
    /** Presses a board's reset button (ADR 029); false if the part runs no program. */
    resetBoard: (part: string) => boolean;
    /** The pin warnings of this run so far. */
    warnings: () => readonly PinWarning[];
    takeSerial: () => SerialChunk[];
    serialPorts: () => SerialPort[];
    takePins: () => PinChunk[];
    /** Goes on to the next change of a board's pins, at most to the scheduler's time. */
    stepToChange: (part: string, pins: readonly string[]) => PinStep | null;
    /** Lets the circuit go on from where `stepToChange` holds it. */
    release: () => void;
    /** Whether it stands exactly at a pin's change. */
    atChange: () => boolean;
    writeSerial: (part: string, bytes: Uint8Array) => number;
    /** The boards' PWM pins as readouts: duty, frequency, average voltage (ADR 034 §4). */
    withChipReadouts: <T extends DcPart>(parts: readonly T[]) => T[];
  } | null = null;
  let listener: ((snapshot: HostSnapshot) => void) | null = null;
  let tickTimer: unknown = null;
  let lastTick = 0;
  let lastSent = -Infinity;
  let snapshotMs = SNAPSHOT_MS;
  /** Step counts per tick over the last second, for `stepsPerSecond`. */
  let recent: { at: number; steps: number }[] = [];

  const stepsPerSecond = () => {
    const since = clock.now() - 1000;
    recent = recent.filter((entry) => entry.at > since);
    return recent.reduce((sum, entry) => sum + entry.steps, 0);
  };

  /**
   * (real ms, simulated s) at each tick over the last ~5 s (a steady reading), for `speed`. The scheduler drops the
   * time the computer cannot keep up with, so simulated time per real second is the pace.
   */
  let pace: { at: number; time: number }[] = [];
  const speed = (): number | null => {
    const first = pace[0];
    const last = pace[pace.length - 1];
    if (!first || !last || last.at - first.at < 3000) return null;
    const rate = sim?.snapshot().rate ?? 1;
    return Math.min(1, (last.time - first.time) / (((last.at - first.at) / 1000) * rate));
  };

  const circuitSnapshot = (): CircuitSnapshot | null => {
    if (!circuit) return null;
    const run = circuit.run();
    const sampled = run.sample();
    const nets = sampled.nets;
    const seen = circuit.withChipReadouts(sampled.parts);
    // Light as the eye averages it lags behind: standing exactly at a change it would show the
    // moment before (an LED dark at its pin's HIGH). There, an LED shines as it does just then.
    const parts = circuit.atChange() ? seen.map(withoutLightAverage) : seen;
    return {
      time: run.time,
      scale: circuit.scale,
      nets,
      parts,
      failure: circuit.failure(),
      trace: circuit.traced ? run.takeTrace() : null,
      speed: speed(),
      warnings: circuit.warnings(),
      serial: circuit.takeSerial(),
      serialPorts: circuit.serialPorts(),
      pins: circuit.takePins(),
    };
  };

  const snapshot = (): HostSnapshot =>
    sim
      ? {
          ...sim.snapshot(),
          model: modelId,
          stepsPerSecond: stepsPerSecond(),
          circuit: circuitSnapshot(),
        }
      : { ...EMPTY };

  const send = () => {
    lastSent = clock.now();
    listener?.(snapshot());
  };

  const stopTicking = () => {
    if (tickTimer !== null) clock.clearTimer(tickTimer);
    tickTimer = null;
  };

  const tick = () => {
    tickTimer = null;
    if (!sim || sim.snapshot().state !== "running") return;
    const now = clock.now();
    const steps = sim.advance((now - lastTick) / 1000);
    lastTick = now;
    recent.push({ at: now, steps });
    pace.push({ at: now, time: sim.snapshot().time });
    while ((pace[0]?.at ?? now) < now - 5000) pace.shift();
    if (now - lastSent >= snapshotMs) send();
    if (circuit?.failed()) {
      // The circuit could not continue: stop there and tell the studio (the snapshot says why).
      sim.pause();
      send();
      return;
    }
    tickTimer = clock.setTimer(tick, TICK_MS);
  };

  const requireSim = (): Simulation => {
    if (!sim) throw new SimHostError("no simulation loaded");
    return sim;
  };

  return {
    /** Loads a model set by id (replacing the current simulation). Returns its signals. */
    load(id: unknown): SignalDefinition[] {
      if (typeof id !== "string" || !Object.hasOwn(registry, id)) {
        throw new SimHostError("unknown simulation model");
      }
      stopTicking();
      sim = createSimulation(registry[id]!());
      modelId = id;
      circuit = null;
      recent = [];
      const definitions = sim.bus.names().map((name) => sim!.bus.definition(name));
      send();
      return definitions;
    },

    /**
     * Loads the drawing as a circuit simulation (ADR 014), stopped at t = 0. The input is untrusted:
     * `buildNetlist` validates it with the circuit schema. Throws `SimHostError` with the plain-word
     * reason when the circuit cannot run. Returns the time scale (circuit s per second) and the
     * boards whose program file is missing. `programs` (untrusted too): program files loaded in the
     * studio, part id → Intel HEX text (ADR 029). `micropython`: the firmware
     * and the Python files a Pico needs (ADR 041).
     */
    loadCircuit(
      input: unknown,
      programs?: unknown,
      micropython?: unknown,
    ): { scale: number; missing: string[] } {
      const files = programsFrom(programs);
      const python = microPythonFrom(micropython);
      // Live values taken while it ran, so Stop starts again from what the controls show.
      const live = new Map<string, LiveChange>();
      const begin = () =>
        createCircuitTransient(
          withLive(input as CircuitInput, live),
          componentFor,
          accuracyFor(input as CircuitInput),
        );
      const started = begin();
      if (!started.ok) {
        const reason = started.issues.find((i) => i.severity === "error") ?? started.issues[0];
        throw new SimHostError(reason?.message ?? "The circuit cannot be simulated.");
      }
      // Microcontroller boards (ADR 029): each runs its program in an emulator, here in the worker.
      // The input passed the circuit schema above (`createCircuitTransient` validates it).
      const boardsFor = () => {
        const boards = startBoards(input as CircuitInput, files, python);
        if (!boards.ok) throw new SimHostError(boards.message);
        return boards;
      };
      const setup = boardsFor();
      const boards = setup.boards;
      // A program runs in real time: one circuit second per second.
      const scale = boards.length > 0 ? 1 : timeScaleFor(settlingSpan(begin));
      const scopes = scopeIds(input);
      let run = started.run;
      if (scopes.length) run.trace(scopes);
      run.watchAt(scale);
      let cosim = createCosim(run, boards, setup.devices);
      let failure: string | null = null;
      // The scheduler ticks at 1 kHz but nobody looks more often than a snapshot: each step only
      // moves the target time, and the circuit catches up (in its own adaptive steps) when it is
      // looked at — a few dozen solves a second instead of one per tick.
      let target = 0;
      /** Standing at a pin's change, a little short of `target` (ADR 040 §5). */
      let held = false;
      const catchUp = () => {
        if (failure || held || target <= run.time) return;
        const advanced = cosim.advanceTo(target);
        if (!advanced.ok) failure = advanced.message;
      };
      const model: SimModel = {
        id: CIRCUIT_MODEL,
        signals: [],
        reset() {
          const fresh = begin();
          if (fresh.ok) {
            run = fresh.run;
            if (scopes.length) run.trace(scopes);
            run.watchAt(scale);
            // The chips start again from reset with the circuit.
            const again = boardsFor();
            cosim = createCosim(run, again.boards, again.devices);
          }
          failure = null;
          target = 0;
          held = false;
        },
        step(time, dt) {
          target = (time + dt) * scale;
        },
      };
      stopTicking();
      circuit = {
        run: () => {
          catchUp();
          return run;
        },
        scale,
        failure: () => {
          catchUp();
          return failure;
        },
        failed: () => failure !== null,
        traced: scopes.length > 0,
        setLive: (changes) => {
          // Only the running program sets a board's pins (driven properties, ADR 029).
          const types = new Map((input as CircuitInput).parts.map((p) => [p.id, p.type]));
          const driven = changes.some((change) =>
            componentFor(types.get(change.part) ?? "")?.properties.some(
              (p) => p.key === change.key && p.driven,
            ),
          );
          if (driven) return false;
          catchUp();
          const result = run.setProps(changes);
          if (!result.ok) return false;
          for (const change of changes) live.set(`${change.part}\u0000${change.key}`, change);
          return true;
        },
        resetBoard: (part) => {
          catchUp();
          return cosim.resetBoard(part);
        },
        warnings: () => cosim.warnings(),
        takeSerial: () => cosim.takeSerial(),
        serialPorts: () => cosim.serialPorts(),
        takePins: () => cosim.takePins(),
        stepToChange: (part, pins) => {
          held = false;
          if (failure || target <= run.time) return null;
          const moved = cosim.stepToChange(target, part, pins);
          if (!moved.ok) failure = moved.message;
          held = moved.change !== null;
          return moved.change;
        },
        release: () => {
          held = false;
        },
        atChange: () => held,
        withChipReadouts: (parts) => cosim.withChipReadouts(parts),
        writeSerial: (part, bytes) => {
          // The chip takes the bytes at its present time: bring it there first.
          catchUp();
          return cosim.writeSerial(part, bytes);
        },
      };
      sim = createSimulation([model]);
      modelId = CIRCUIT_MODEL;
      recent = [];
      send();
      return { scale, missing: [...setup.missing] };
    },

    /**
     * Text typed in the Serial Monitor for a board's program (ADR 033), sent as UTF-8. Returns how
     * many bytes the program's serial port took (0 when it does not receive, or nothing runs).
     */
    writeSerial(part: unknown, text: unknown): number {
      if (typeof part !== "string" || part.length > 64) {
        throw new SimHostError("a board is named by its part id");
      }
      if (typeof text !== "string" || text.length > MAX_SERIAL_WRITE_CHARS) {
        throw new SimHostError(`serial text must be at most ${MAX_SERIAL_WRITE_CHARS} characters`);
      }
      if (!circuit) return 0;
      return circuit.writeSerial(part, new TextEncoder().encode(text));
    },

    /** The board's reset button (ADR 029): its program starts again, time goes on. */
    resetBoard(part: unknown): boolean {
      if (typeof part !== "string" || part.length > 64) {
        throw new SimHostError("a board is named by its part id");
      }
      if (!circuit) return false;
      const ok = circuit.resetBoard(part);
      if (ok) send();
      return ok;
    },

    run() {
      const current = requireSim();
      circuit?.release();
      current.run();
      if (tickTimer === null) {
        lastTick = clock.now();
        pace = [];
        tickTimer = clock.setTimer(tick, TICK_MS);
      }
      send();
    },

    pause() {
      requireSim().pause();
      stopTicking();
      send();
    },

    step(count: unknown = 1): number {
      if (typeof count !== "number") throw new SimHostError("step count must be a number");
      circuit?.release();
      const ran = requireSim().step(count);
      send();
      return ran;
    },

    /**
     * Runs on, paused, until one of a board's pins (any when the list is empty) changes its level,
     * and stands exactly there (ADR 040 §5). Null when none changes in the next 5 s of the circuit,
     * or when finding out takes the computer too long.
     */
    stepToChange(part: unknown, pins: unknown): PinStep | null {
      if (typeof part !== "string" || part.length > 64) {
        throw new SimHostError("a board is named by its part id");
      }
      if (
        !Array.isArray(pins) ||
        pins.length > 128 ||
        !pins.every((pin): pin is string => typeof pin === "string" && pin.length <= 16)
      ) {
        throw new SimHostError("pins must be a list of pin names");
      }
      const current = requireSim();
      if (!circuit) return null;
      current.pause();
      stopTicking();
      const begun = clock.now();
      let change = circuit.stepToChange(part, pins);
      for (let n = 0; !change && n < MAX_CHANGE_STEPS; n++) {
        if (circuit.failed() || clock.now() - begun > MAX_CHANGE_MS) break;
        current.step(1);
        change = circuit.stepToChange(part, pins);
      }
      send();
      return change;
    },

    reset() {
      requireSim().reset();
      stopTicking();
      recent = [];
      send();
    },

    setRate(rate: unknown) {
      if (typeof rate !== "number") throw new SimHostError("rate must be a number");
      requireSim().setRate(rate);
      pace = [];
      send();
    },

    /**
     * New live values for the running circuit (ADR 017): a switch flipped, a pot turned. It goes on
     * from the present time. Returns false (nothing changed) when they cannot be applied; then the
     * studio starts the circuit again instead.
     */
    setLive(changes: unknown): boolean {
      const checked = liveChangesFrom(changes);
      if (!circuit) return false;
      const ok = circuit.setLive(checked);
      if (ok) send();
      return ok;
    },

    watch(names: unknown) {
      if (!Array.isArray(names) || names.length > MAX_WATCHED) {
        throw new SimHostError(`watch takes a list of at most ${MAX_WATCHED} names`);
      }
      requireSim().watch(names.filter((name): name is string => typeof name === "string"));
      send();
    },

    /** How often snapshots are sent while running (Low-end mode sends fewer). */
    setSnapshotInterval(ms: unknown) {
      if (
        typeof ms !== "number" ||
        !Number.isFinite(ms) ||
        ms < MIN_SNAPSHOT_MS ||
        ms > MAX_SNAPSHOT_MS
      ) {
        throw new SimHostError(
          `snapshot interval must be ${MIN_SNAPSHOT_MS}–${MAX_SNAPSHOT_MS} ms`,
        );
      }
      snapshotMs = ms;
    },

    /** One listener receives every snapshot (the studio). Sends the current state at once. */
    subscribe(callback: (snapshot: HostSnapshot) => void) {
      listener = callback;
      send();
    },

    snapshot,

    dispose() {
      stopTicking();
      listener = null;
      sim = null;
      modelId = null;
      circuit = null;
    },
  };
}
