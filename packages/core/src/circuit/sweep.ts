/**
 * DC sweep (ADR 024 §5), as SPICE's `.dc`: one source is stepped from `start` to `stop` and the
 * operating point is solved at every step, each from the previous answer (so a diode's knee or a
 * transistor switching on is followed, not re-found from zero).
 */
import { resolveProps } from "./component";
import { readResults, solveOperatingPoint } from "./dc";
import { solverIssues, sortIssues, type CircuitIssue, type DefinitionLookup } from "./issues";
import { MnaStampError, createSolution } from "./mna";
import { NetlistError, buildNetlist, type CircuitInput, type Netlist } from "./netlist";

/** Most steps in one sweep. */
export const MAX_SWEEP_POINTS = 1_001;

export interface DcSweepOptions {
  /** Part id of the swept source (a part whose definition has `acInput`). */
  readonly source: string;
  /** Value at the first and last step, in the source's unit (V or A). */
  readonly start: number;
  readonly stop: number;
  /** Number of steps, both ends included (2 … 1 001). */
  readonly points: number;
}

/** Voltage of one net at every step. */
export interface SweepNet {
  readonly node: number;
  readonly name: string;
  readonly voltages: readonly number[];
}

export type DcSweepResult =
  | {
      readonly ok: true;
      /** The swept value at each step. */
      readonly values: readonly number[];
      readonly nets: readonly SweepNet[];
      /** The current through the swept source at each step (SPICE sign: + → through → −). */
      readonly sourceCurrent: readonly number[];
      readonly issues: readonly CircuitIssue[];
    }
  | { readonly ok: false; readonly issues: readonly CircuitIssue[] };

/** `points` evenly spaced values from `start` to `stop` (both exact). */
export function sweepValues(start: number, stop: number, points: number): number[] {
  return Array.from({ length: points }, (_, k) =>
    k === points - 1 ? stop : start + ((stop - start) * k) / (points - 1),
  );
}

const setup = solverIssues.analysisSetup;

/** DC sweep straight from the drawing (`connectivityOf(project).input`). */
export function solveCircuitDcSweep(
  input: CircuitInput,
  lookup: DefinitionLookup,
  options: DcSweepOptions,
): DcSweepResult {
  const { start, stop, points } = options;
  const part = input.parts.find((p) => p.id === options.source);
  const definition = part ? lookup(part.type) : undefined;
  const key = definition?.acInput;
  if (!part || !definition || !key) {
    return {
      ok: false,
      issues: [
        setup(
          part ? `${part.designator} cannot be swept.` : "Choose the source to sweep.",
          "Pick a DC voltage source or a DC current source.",
          part ? [part.id] : [],
        ),
      ],
    };
  }
  if (!Number.isInteger(points) || points < 2 || points > MAX_SWEEP_POINTS) {
    return {
      ok: false,
      issues: [
        setup(
          `The sweep needs 2 to ${MAX_SWEEP_POINTS} points.`,
          "101 points draws a smooth curve.",
          [part.id],
        ),
      ],
    };
  }
  const values = sweepValues(start, stop, points);
  for (const value of [start, stop]) {
    if (!Number.isFinite(value) || !resolveProps(definition, { ...part.props, [key]: value }).ok) {
      return {
        ok: false,
        issues: [
          setup(
            `${part.designator} cannot be set to ${Number.isFinite(value) ? value : "that value"}.`,
            "Use start and stop values the source accepts in the Inspector.",
            [part.id],
          ),
        ],
      };
    }
  }

  let netlist: Netlist;
  try {
    netlist = buildNetlist(input);
  } catch (error) {
    if (error instanceof NetlistError) {
      return { ok: false, issues: [solverIssues.modelError(error.message)] };
    }
    throw error;
  }
  const index = netlist.components.findIndex((c) => c.id === part.id);
  const voltages = new Map<number, number[]>();
  const sourceCurrent: number[] = [];
  let names: { node: number; name: string }[] = [];
  let checked: readonly CircuitIssue[] = [];
  let lowAccuracy = false;
  let guess: Float64Array | undefined;

  for (const value of values) {
    const components = netlist.components.map((c, i) =>
      i === index ? { ...c, props: { ...c.props, [key]: value } } : c,
    );
    const stepped: Netlist = { ...netlist, components };
    const solved = solveOperatingPoint(stepped, lookup, guess);
    if (!solved.ok) {
      const at = setup(
        `The sweep stopped at ${part.designator} = ${value}: the circuit has no answer there.`,
        "Narrow the sweep, or fix the problem below.",
        [part.id],
      );
      return { ok: false, issues: sortIssues([at, ...solved.issues]) };
    }
    const { op } = solved;
    guess = op.x;
    if (!op.accurate) lowAccuracy = true;
    if (names.length === 0) {
      checked = op.circuit.checked;
      names = netlist.nets
        .filter((n) => n.node > 0 && !op.floating.has(n.node))
        .map((n) => ({ node: n.node, name: n.name }));
      for (const { node } of names) voltages.set(node, []);
    }
    const { nodeCount, branchOwner, devices } = op.circuit;
    const solution = createSolution(op.x, nodeCount, branchOwner.length);
    for (const { node } of names) voltages.get(node)?.push(solution.voltage(node) + 0);
    let current = 0;
    try {
      const { parts } = readResults(
        stepped,
        devices.filter((d) => d.id === part.id),
        solution,
        op.floating,
      );
      current = parts[0]?.readouts.find((r) => r.key === "current")?.value ?? 0;
    } catch (error) {
      if (!(error instanceof MnaStampError)) throw error;
    }
    sourceCurrent.push(current + 0);
  }

  return {
    ok: true,
    values,
    nets: names.map(({ node, name }) => ({ node, name, voltages: voltages.get(node) ?? [] })),
    sourceCurrent,
    issues: sortIssues([...checked, ...(lowAccuracy ? [solverIssues.lowAccuracy()] : [])]),
  };
}
