/**
 * Runs one example check (ADR 026 §3) on the real engine: DC operating point, a run in time, or an
 * AC analysis, after applying the check's settings to a fresh copy of the example.
 */
import { solveCircuitAc } from "../circuit/ac";
import { solveCircuitDc, type DcNet, type DcPart } from "../circuit/dc";
import type { CircuitInput } from "../circuit/netlist";
import { createCircuitTransient } from "../circuit/transient";
import { accuracyFor, createCosim, startBoards } from "../mcu/cosim";
import { isPythonSketch } from "../mcu/sketch";
import { componentFor } from "../parts/registry";
import type { Project } from "../project";
import { connectivityOf } from "../schematic/connectivity";
import {
  exampleProject,
  type ExampleCheck,
  type ExampleProbe,
  type ExampleSettings,
  type ExampleSpec,
} from "./examples";

export type CheckOutcome =
  | { readonly ok: true; readonly actual: number; readonly pass: boolean; readonly allowed: number }
  | { readonly ok: false; readonly error: string };

/**
 * The solver input of `project` with `settings` applied (part name → property → value). Applied
 * to the input, not the project, so a held button counts too (ADR 017: a saved project never holds
 * one; the app adds what the person holds in the same way).
 */
export function inputWithSettings(project: Project, settings: ExampleSettings = {}): CircuitInput {
  const input = connectivityOf(project).input;
  for (const name of Object.keys(settings)) {
    if (!input.parts.some((p) => p.designator === name)) throw new Error(`no part ${name}`);
  }
  return {
    ...input,
    parts: input.parts.map((part) => {
      const change = settings[part.designator];
      return change ? { ...part, props: { ...part.props, ...change } } : part;
    }),
  };
}

function probe(
  values: { readonly nets: readonly DcNet[]; readonly parts: readonly DcPart[] },
  target: ExampleProbe,
): number | undefined {
  if ("net" in target) return values.nets.find((n) => n.name === target.net)?.voltage;
  return values.parts
    .find((p) => p.designator === target.part)
    ?.readouts.find((r) => r.key === target.readout)?.value;
}

/** Allowed difference: the larger of the relative and the absolute tolerance. */
export function allowedError(check: ExampleCheck): number {
  return Math.max((check.relative ?? 0) * Math.abs(check.expected), check.absolute ?? 0);
}

/** Samples per window for a min / max over a stretch of time. */
const WINDOW_SAMPLES = 400;

/**
 * `firmware`: MicroPython's file, for the examples with a Pico. `programs`: what the compile service made
 * of the sketches of those that need an upload (part id → HEX text).
 */
export function measureCheck(
  example: ExampleSpec,
  check: ExampleCheck,
  firmware: Uint8Array | null = null,
  programs: ReadonlyMap<string, string> = new Map(),
): CheckOutcome {
  const project = exampleProject(example);
  const input = inputWithSettings(project, check.set);
  const done = (actual: number | undefined, what: string): CheckOutcome => {
    if (actual === undefined || !Number.isFinite(actual)) {
      return { ok: false, error: `no value for ${what}` };
    }
    const allowed = allowedError(check);
    return { ok: true, actual, allowed, pass: Math.abs(actual - check.expected) <= allowed };
  };

  if (check.kind === "dc") {
    const result = solveCircuitDc(input, componentFor);
    if (!result.ok) return { ok: false, error: result.issues.map((i) => i.message).join("; ") };
    return done(probe(result, check), JSON.stringify(check));
  }

  if (check.kind === "transient") {
    const started = createCircuitTransient(input, componentFor, accuracyFor(input));
    if (!started.ok) return { ok: false, error: started.issues.map((i) => i.message).join("; ") };
    const run = started.run;
    // Boards run their programs with the circuit (ADR 029), as Run does in the studio.
    const files = new Map(
      (project.sketches ?? []).filter(isPythonSketch).map((s) => [s.part, s.files]),
    );
    const boards = startBoards(input, programs, firmware && { firmware, files });
    if (!boards.ok) return { ok: false, error: boards.message };
    const cosim = createCosim(run, boards.boards, boards.devices);
    const at = (t: number) => {
      const advanced = cosim.advanceTo(t);
      if (!advanced.ok) throw new Error(advanced.message);
      const sample = run.sample();
      return probe({ ...sample, parts: cosim.withChipReadouts(sample.parts) }, check);
    };
    try {
      if (check.window) {
        const { from, to, take } = check.window;
        let best: number | undefined;
        for (let k = 0; k <= WINDOW_SAMPLES; k++) {
          const v = at(from + ((to - from) * k) / WINDOW_SAMPLES);
          if (v === undefined) return done(undefined, JSON.stringify(check));
          best = best === undefined ? v : take === "min" ? Math.min(best, v) : Math.max(best, v);
        }
        return done(best, JSON.stringify(check));
      }
      return done(at(check.at ?? 0), JSON.stringify(check));
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  const source = project.parts.find((p) => p.name === check.input);
  if (!source) return { ok: false, error: `no source ${check.input}` };
  const result = solveCircuitAc(input, componentFor, {
    input: source.id,
    start: check.frequency,
    stop: check.frequency,
    pointsPerDecade: 1,
  });
  if (!result.ok) return { ok: false, error: result.issues.map((i) => i.message).join("; ") };
  const net = result.nets.find((n) => n.name === check.net);
  const re = net?.re[0];
  const im = net?.im[0];
  if (re === undefined || im === undefined) return done(undefined, `net ${check.net}`);
  return done(
    check.quantity === "gain-db"
      ? 20 * Math.log10(Math.hypot(re, im))
      : (Math.atan2(im, re) * 180) / Math.PI,
    `net ${check.net}`,
  );
}
