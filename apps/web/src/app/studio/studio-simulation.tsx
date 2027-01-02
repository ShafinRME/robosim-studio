"use client";

import {
  componentFor,
  formatQuantity,
  liveChanges,
  needsMicroPython,
  performanceProfile,
  type CircuitInput,
  type MessageLevel,
  type PinStep,
  type SignalDefinition,
} from "@robosim/core";
import {
  createContext,
  startTransition,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { DEFAULT_SIM_MODEL } from "../../sim/models";
import { startSimWorker, type SimWorker } from "../../sim/sim-client";
import { CIRCUIT_MODEL, type HostSnapshot } from "../../sim/sim-host";
import { microPython } from "../../sim/micropython";
import { boardProgramsOf, startPython, uploadBeforeRun } from "./board-programs";
import { setCheck } from "./code/code-state";
import { getCircuitDrawing, onCircuitDrawing } from "./dc-results";
import { receivePins } from "./logic/logic-store";
import { receiveScopeTrace } from "./scope-store";
import { receiveSerial } from "./serial/serial-store";

/**
 * The studio's simulation (ADR 006). The worker starts on first use (Run or Step), so opening the
 * studio costs nothing. Snapshots (~30/s) go into a small external store: only the parts that show
 * simulation values re-render, not the whole studio.
 *
 * Run plays the drawing as a circuit in time (ADR 014) when it has parts; an empty project plays
 * the Day 09 demo model.
 */
export type SimView = {
  snapshot: HostSnapshot | null;
  signals: readonly SignalDefinition[];
  /** The project whose circuit is loaded (null for the demo model or nothing). */
  circuitProject: string | null;
  /** The speed chosen in the top bar (real-time factor), kept across loads. */
  rate: number;
};

/** "2 ms of circuit time per second" or "real time". */
export function describeTimeScale(scale: number): string {
  return scale >= 1
    ? "real time"
    : `${formatQuantity(scale, "time", 3)} of circuit time per second`;
}

/**
 * A circuit edit while it runs restarts it after this pause (ms), so typing a value is one restart.
 * Live values (a switch, a pot, ADR 017) go to the running circuit at once instead.
 */
const RELOAD_DEBOUNCE_MS = 150;

/**
 * Text readouts change at most every `readoutMs` (performance profile: 100 ms, 250 ms in Low-end
 * mode) while running. People cannot read numbers that change faster, and each update costs the
 * page layout and paint work (measured on Day 09: 30 text updates per second cost up to half the
 * frames). State changes (run, pause, stop) show at once.
 */
function createSimStore() {
  let view: SimView = { snapshot: null, signals: [], circuitProject: null, rate: 1 };
  let latest: HostSnapshot | null = null;
  let lastUpdate = 0;
  let trailing: ReturnType<typeof setTimeout> | null = null;
  let readoutMs = performanceProfile(false).readoutMs;
  /** When the user last dragged, panned, zoomed or drew on a canvas (performance.now()). */
  let lastGesture = -Infinity;
  const listeners = new Set<() => void>();
  const publish = (next: Partial<SimView>) => {
    view = { ...view, ...next };
    lastUpdate = performance.now();
    for (const listener of listeners) listener();
  };
  return {
    get: () => view,
    setReadoutMs(ms: number) {
      readoutMs = ms;
    },
    set(next: Partial<SimView>) {
      publish(next);
    },
    /** A new snapshot from the worker: shown at once if something important changed. */
    receive(snapshot: HostSnapshot) {
      latest = snapshot;
      const shown = view.snapshot;
      const important =
        !shown ||
        shown.state !== snapshot.state ||
        shown.model !== snapshot.model ||
        shown.rate !== snapshot.rate ||
        shown.behind !== snapshot.behind ||
        snapshot.state !== "running";
      // During a gesture new values show at most every GESTURE_READOUT_MS, so redrawing them never
      // competes with the gesture's own frames (Day 31, ADR 027 §3).
      const now = performance.now();
      const interval =
        now - lastGesture < GESTURE_QUIET_MS ? Math.max(readoutMs, GESTURE_READOUT_MS) : readoutMs;
      const wait = interval - (now - lastUpdate);
      if (important || wait <= 0) {
        if (trailing) clearTimeout(trailing);
        trailing = null;
        publish({ snapshot });
      } else if (!trailing) {
        trailing = setTimeout(() => {
          trailing = null;
          publish({ snapshot: latest });
        }, wait);
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** A canvas gesture is going on (called on its pointer moves and wheel turns). */
    gesture() {
      lastGesture = performance.now();
    },
  };
}

/** While a gesture goes on, values show at most this often (ms)... */
const GESTURE_READOUT_MS = 500;
/** ...until this long after its last move (ms). */
const GESTURE_QUIET_MS = 250;

export type SimController = {
  /** Run, or pause when running. */
  toggle: () => void;
  run: () => void;
  pause: () => void;
  /** One step (1 ms) while paused or stopped. */
  step: () => void;
  /**
   * On to the next level change of a board's pins (any when empty), and pauses exactly there. Null
   * when none came, undefined when the circuit cannot run.
   */
  stepToChange: (partId: string, pins: readonly string[]) => Promise<PinStep | null | undefined>;
  /** Back to time 0. */
  stop: () => void;
  setRate: (rate: number) => void;
  /** A board's reset button (ADR 029): its program starts again while the circuit goes on. */
  resetBoard: (partId: string) => void;
  /** Starts the loaded circuit again from t = 0 if it runs or is paused (a new program file). */
  restart: () => void;
  /**
   * Text typed in the Serial Monitor for a board's program (ADR 033). Resolves with the bytes the
   * program's port took: 0 while nothing runs or the program does not receive.
   */
  writeSerial: (partId: string, text: string) => Promise<number>;
};

type SimContextValue = { store: ReturnType<typeof createSimStore>; controller: SimController };

const SimContext = createContext<SimContextValue | null>(null);

export function SimulationProvider({
  post,
  lowEnd,
  children,
}: {
  post: (level: MessageLevel, text: string) => void;
  /** Low-end mode: slower readouts and fewer snapshots from the worker. */
  lowEnd: boolean;
  children: ReactNode;
}) {
  const [store] = useState(createSimStore);
  const worker = useRef<Promise<SimWorker> | null>(null);
  const profile = useRef(performanceProfile(lowEnd));
  useEffect(() => {
    profile.current = performanceProfile(lowEnd);
    store.setReadoutMs(profile.current.readoutMs);
    void worker.current?.then((w) => w.api.setSnapshotInterval(profile.current.snapshotMs));
  }, [lowEnd, store]);
  const postRef = useRef(post);
  useEffect(() => {
    postRef.current = post;
  });

  useEffect(
    () => () => {
      // The studio is closing: stop the worker and everything running in it.
      void worker.current?.then((w) => w.terminate());
      worker.current = null;
    },
    [],
  );

  const [{ controller, reload, changed }] = useState(() => {
    // The last "could not continue" already written to the Console (each is written once).
    let reportedFailure: string | null = null;
    /** Fuses already reported as blown in this run (ADR 020): each is written once. */
    const blownFuses = new Set<string>();
    /** Board pin warnings already written in this run (each once); a new run starts afresh. */
    const postedWarnings = new Set<string>();
    let lastTime = 0;
    /** The circuit the worker runs, with the live values it has taken (ADR 017). */
    let loaded: CircuitInput | null = null;
    /** Live values waiting while one `setLive` call is on its way (only the newest matters). */
    let pendingLive: CircuitInput | null = null;
    let sendingLive = false;
    const ensure = (): Promise<SimWorker> => {
      worker.current ??= (async () => {
        const w = startSimWorker();
        await w.api.setSnapshotInterval(profile.current.snapshotMs);
        await w.subscribe((snapshot) => {
          // Every snapshot, before the display throttle: the scope must not miss a recording.
          receiveScopeTrace(snapshot, store.get().circuitProject);
          receiveSerial(snapshot, store.get().circuitProject);
          receivePins(snapshot, store.get().circuitProject);
          store.receive(snapshot);
          const failure = snapshot.circuit?.failure ?? null;
          if (failure && failure !== reportedFailure) postRef.current("error", failure);
          reportedFailure = failure;
          const time = snapshot.circuit?.time ?? 0;
          // A new run from t = 0 (Stop and Run, a restart): what it finds is said afresh.
          if (time < lastTime) {
            postedWarnings.clear();
            blownFuses.clear();
          }
          lastTime = time;
          for (const warning of snapshot.circuit?.warnings ?? []) {
            if (postedWarnings.has(warning.key)) continue;
            postedWarnings.add(warning.key);
            postRef.current(warning.severity === "error" ? "error" : "warning", warning.message);
          }
          // A board that starts talking: once per run, say where its text is (ADR 033).
          for (const chunk of snapshot.circuit?.serial ?? []) {
            const note = `serial:${chunk.part}`;
            if (postedWarnings.has(note) || chunk.bytes.length === 0) continue;
            postedWarnings.add(note);
            const designator =
              snapshot.circuit?.parts.find((p) => p.id === chunk.part)?.designator ?? chunk.part;
            postRef.current(
              "info",
              `${designator} sends on its serial port: its text is in the Serial Monitor (View ▸ Serial Monitor, Alt+9).`,
            );
          }
          for (const part of snapshot.circuit?.parts ?? []) {
            const blown = part.readouts.find((r) => r.key === "blown")?.value === 1;
            if (!blown || blownFuses.has(part.id)) continue;
            blownFuses.add(part.id);
            postRef.current(
              "warning",
              `${part.designator} blew at about t = ${formatQuantity(snapshot.circuit?.time ?? 0, "time", 3)}: too much current for too long. It stays open until you stop and run again.`,
            );
          }
        });
        return w;
      })();
      return worker.current;
    };
    /**
     * Loads what Run plays: the drawing as a circuit when it has parts, else the demo model.
     * False (with the reason in the Console) when the circuit cannot run.
     */
    const load = async (w: SimWorker, restarted = false): Promise<boolean> => {
      const drawn = getCircuitDrawing();
      if (drawn && !restarted && !(await uploadBeforeRun(drawn.projectId, drawn.input.parts))) {
        return false;
      }
      const current = getCircuitDrawing();
      const parts = current?.input.parts.filter((p) => p.type !== "ground").length ?? 0;
      if (!current || parts === 0) {
        loaded = null;
        store.set({ signals: await w.api.load(DEFAULT_SIM_MODEL), circuitProject: null });
        await w.api.setRate(store.get().rate);
        postRef.current("info", "Demo simulation loaded: a spring with a switching force.");
        return true;
      }
      try {
        // On a restart the last run still sends until the new circuit is loaded: cleared here, its
        // warnings would be written again. The first snapshot of the new run clears them (above).
        if (!restarted) {
          blownFuses.clear();
          postedWarnings.clear();
          lastTime = 0;
        }
        const python = needsMicroPython(current.input.parts)
          ? {
              firmware: await microPython(),
              files: startPython(current.projectId, current.input.parts),
            }
          : undefined;
        // A new run: what the last one said about the Python files is over.
        for (const part of Object.keys(python?.files ?? {}))
          setCheck(current.projectId, part, null);
        const { scale, missing } = await w.api.loadCircuit(
          current.input,
          boardProgramsOf(current.projectId, current.input.parts),
          python,
        );
        loaded = current.input;
        store.set({ signals: [], circuitProject: current.projectId });
        await w.api.setRate(store.get().rate);
        postRef.current(
          "info",
          restarted
            ? "Circuit changed: the simulation starts again from t = 0."
            : `Circuit simulation from t = 0, ${describeTimeScale(scale)}.`,
        );
        for (const name of missing) {
          const program = current.input.parts.find((p) => p.designator === name)?.props.program;
          const sketch = program === "sketch";
          postRef.current(
            "warning",
            program === "python"
              ? `${name} is set to run Python files, but it has none yet: only its >>> prompt answers. Write main.py in the Code panel.`
              : sketch
                ? `${name} is set to run its sketch, but the sketch has not been uploaded yet: its pins stay inputs. Open the Code panel and press Upload.`
                : `${name} is set to run a program file, but none is loaded: its pins stay inputs. Load the .hex in the Inspector (program files are not saved with the project).`,
          );
        }
        return true;
      } catch (error) {
        const reason = error instanceof Error ? error.message : "unknown problem";
        postRef.current("error", `The circuit cannot run: ${reason}`);
        return false;
      }
    };
    const call = (action: (w: SimWorker) => Promise<unknown>) => {
      ensure()
        .then(action)
        .catch((error: unknown) => {
          console.error("Simulation:", error);
          postRef.current(
            "error",
            `Simulation error: ${error instanceof Error ? error.message : "unknown"}.`,
          );
        });
    };
    const running = () => store.get().snapshot?.state === "running";
    /** Stopped (or never started): Run and Step load the drawing as it is now. */
    const fresh = () => {
      const snapshot = store.get().snapshot;
      return !snapshot || snapshot.state === "stopped";
    };
    const run = (w: SimWorker) =>
      fresh() ? load(w).then((ok) => (ok ? w.api.run() : undefined)) : w.api.run();
    const controller: SimController = {
      toggle: () => call((w) => (running() ? w.api.pause() : run(w))),
      run: () => call(run),
      pause: () => call((w) => w.api.pause()),
      step: () =>
        call((w) =>
          fresh() ? load(w).then((ok) => (ok ? w.api.step(1) : undefined)) : w.api.step(1),
        ),
      stepToChange: async (partId, pins) => {
        const w = await ensure();
        if (fresh() && !(await load(w))) return undefined;
        return w.api.stepToChange(partId, [...pins]);
      },
      stop: () => {
        // Nothing to stop before the worker exists.
        if (worker.current) call((w) => w.api.reset());
      },
      resetBoard: (partId) => {
        if (worker.current) call((w) => w.api.resetBoard(partId));
      },
      restart: () => reload(true),
      writeSerial: async (partId, text) => {
        // Nothing to write to before the worker exists (and starting it would start nothing).
        if (!worker.current) return 0;
        const w = await worker.current;
        return w.api.writeSerial(partId, text);
      },
      setRate: (rate) => {
        // Remembered, so the next load (Run) uses it too; applied now if something is loaded.
        store.set({ rate });
        if (store.get().snapshot?.model) call((w) => w.api.setRate(rate));
      },
    };
    /**
     * The circuit changed while it runs or is paused: start it again from t = 0. Without `force`,
     * nothing happens when the loaded circuit already is the drawing: an edit's debounced restart
     * that arrives after Run loaded that edit would restart a fresh run for nothing (Day 36: seen on
     * a slow runner as every warning written twice). `force`: something outside the drawing
     * changed (a program file was loaded).
     */
    const reload = (force = false) => {
      const snapshot = store.get().snapshot;
      if (snapshot?.model !== CIRCUIT_MODEL || snapshot.state === "stopped") return;
      if (!force && loaded !== null && getCircuitDrawing()?.input === loaded) return;
      const wasRunning = snapshot.state === "running";
      call(async (w) => {
        if (!(await load(w, true))) return;
        if (wasRunning) await w.api.run();
      });
    };
    /**
     * Sends the live values of `input` to the worker (ADR 017); one call at a time, the newest input
     * wins. If the worker refuses them, the circuit starts again instead.
     */
    const sendLive = (input: CircuitInput) => {
      pendingLive = input;
      if (sendingLive) return;
      sendingLive = true;
      call(async (w) => {
        try {
          while (pendingLive) {
            const next = pendingLive;
            pendingLive = null;
            const changes = loaded ? liveChanges(loaded, next, componentFor) : null;
            if (changes === null) {
              reload();
              return;
            }
            if (changes.length === 0) continue;
            if (!(await w.api.setLive(changes))) {
              reload();
              return;
            }
            loaded = next;
          }
        } finally {
          sendingLive = false;
        }
      });
    };
    /**
     * The drawing changed while its circuit is loaded: only live values → sent now (true); anything
     * else → false, and the caller restarts the circuit (debounced).
     */
    const changed = (input: CircuitInput): boolean => {
      const snapshot = store.get().snapshot;
      if (!loaded || snapshot?.model !== CIRCUIT_MODEL || snapshot.state === "stopped") {
        return false;
      }
      if (liveChanges(loaded, input, componentFor) === null) return false;
      sendLive(input);
      return true;
    };
    return { controller, reload, changed };
  });

  // Edits to the circuit while it runs restart it (live values go straight in, ADR 017); switching
  // to another project stops it.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = onCircuitDrawing((next) => {
      clearTimeout(timer);
      const { circuitProject } = store.get();
      if (!circuitProject) return;
      if (next?.projectId !== circuitProject) {
        if (worker.current) controller.stop();
        return;
      }
      if (changed(next.input)) return;
      timer = setTimeout(() => reload(), RELOAD_DEBOUNCE_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [store, controller, reload, changed]);

  return <SimContext.Provider value={{ store, controller }}>{children}</SimContext.Provider>;
}

function useSimContext(): SimContextValue {
  const value = useContext(SimContext);
  if (!value) throw new Error("useSimulation needs a SimulationProvider");
  return value;
}

export function useSimController(): SimController {
  return useSimContext().controller;
}

/**
 * One value from the simulation view, taken as a transition (Day 31): each update renders once, at
 * low priority and in slices that let input go first. For what changes many times a second while
 * Run plays and is costly to draw (the canvas's live values). `select` must be stable (useCallback)
 * and return a stable value for an unchanged view.
 */
export function useSimTransition<T>(select: (view: SimView) => T): T {
  const { store } = useSimContext();
  const [value, setValue] = useState(() => select(store.get()));
  useEffect(() => {
    const update = () => {
      const next = select(store.get());
      startTransition(() => setValue(() => next));
    };
    update();
    return store.subscribe(update);
  }, [store, select]);
  return value;
}

/** Tells the simulation view that a canvas gesture is going on (stable function). */
export function useSimGesture(): () => void {
  return useSimContext().store.gesture;
}

/** Live simulation view (re-renders ~30 times per second while running). */
export function useSimView(): SimView {
  const { store } = useSimContext();
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/**
 * One value from the simulation view; the component re-renders only when that value changes (by
 * identity). `select` must return a stable value for an unchanged view (a field, a primitive).
 */
export function useSimSelect<T>(select: (view: SimView) => T): T {
  const { store } = useSimContext();
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.get()),
    () => select(store.get()),
  );
}

/** "Idle" before anything ran, then Running / Paused / Stopped. */
export function simStateLabel(snapshot: HostSnapshot | null): string {
  if (!snapshot || (snapshot.state === "stopped" && snapshot.steps === 0)) return "Idle";
  return { running: "Running", paused: "Paused", stopped: "Stopped" }[snapshot.state];
}

/** Simulated time, e.g. "12.345 s". */
export function formatSimTime(seconds: number): string {
  return `${seconds.toFixed(3)} s`;
}
