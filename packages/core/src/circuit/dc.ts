/**
 * DC operating point (ADR 011 §2, ADR 012): netlist → beginner checks → devices → stamps →
 * sparse LU → checked solve → results.
 *
 * Pure and synchronous, so the same code runs in unit tests, the analysis worker and CI examples.
 * It never throws for a circuit the user drew: every problem becomes a plain-word `CircuitIssue`
 * naming the parts involved, and every number in the result is finite. Parts with no DC path to
 * ground are left out of the results (a warning), so a half-drawn circuit still shows the values
 * of everything already connected.
 */
import type { DeviceScreen } from "../mcu/devices/device";
import type { Device, Readout } from "./component";
import { createDevice, numberProp, resolveProps } from "./component";
import { formatQuantity } from "./quantities";
import {
  canSimulate,
  checkCircuit,
  floatingNodes,
  METER_FUSE_CURRENT,
  referenceTies,
  solverIssues,
  sortIssues,
  type CircuitIssue,
  type DefinitionLookup,
} from "./issues";

import { MnaStampError, createSolution, type Solution } from "./mna";
import {
  NetlistError,
  buildNetlist,
  type CircuitInput,
  type Netlist,
  type PinRef,
} from "./netlist";
import { solveNewton, type NewtonResult } from "./newton";

/** Largest circuit solved (unknowns = nodes − 1 + branches). Well under the 2 s worker limit. */
export const MAX_UNKNOWNS = 50_000;

/**
 * Conductance (S) tying each floating node to ground so the matrix stays regular. Their values are
 * never shown, so the tie only has to be strong next to any part: a tiny SPICE-style GMIN (1e-12 S)
 * is not, e.g. beside a closed switch (1 kS) the scaled pivot drops below the singular threshold.
 */
export const FLOATING_TIE = 1;

/** Last-resort conductance from every node to ground (S) when a checked circuit still looks singular. */
export const SHUNT_CONDUCTANCE = 1e-9;

/** Floating-node tie for that retry (S): as stiff as the smallest resistance a part may have. */
export const STIFF_TIE = 1e12;

/** More current than a bench supply or battery gives (A): reported as a short circuit. */
export const SHORT_CIRCUIT_CURRENT = 10;

/** Voltage of one net (nets with no DC path to ground are not listed). */
export interface DcNet {
  readonly node: number;
  readonly name: string;
  readonly voltage: number;
  readonly pins: readonly PinRef[];
}

/** One part's results (from its device `report`). */
export interface DcPart {
  readonly id: string;
  readonly designator: string;
  readonly type: string;
  /** Not connected to ground: no values (`readouts` is empty). */
  readonly floating: boolean;
  readonly readouts: readonly Readout[];
  /** Current into each pin (A), in model pin order; empty when unknown or floating (ADR 015). */
  readonly pinCurrents: readonly number[];
  /** Time averages of the part's `averaged` readouts, by key (transient runs only, ADR 034 §4). */
  readonly averages?: Readonly<Record<string, number>>;
  /**
   * The oscillation of the part's `heard` readout (transient runs only, ADR 034 §5): its frequency
   * (Hz) and swing (peak to peak for a square wave), or absent while it does not oscillate.
   */
  readonly tone?: { readonly frequency: number; readonly swing: number };
  /**
   * The averaged readouts that change faster than anyone can follow (PWM): only for them does the average
   * say more than the present value. A lamp that blinks once a second is on or off.
   */
  readonly switching?: readonly string[];
  /** The picture a display shows (runs with a microcontroller only, ADR 037 §3). */
  readonly screen?: DeviceScreen;
}

/**
 * The result as a person sees it (ADR 034 §4): every readout a part averages (`averages`) shows its
 * average. For what the eye and instruments show (LED glow, a buzzer's sound, a meter's display);
 * the Inspector keeps the instantaneous values.
 */
export function perceivedResult(result: DcResult): DcResult {
  if (!result.ok || !result.parts.some((part) => part.averages)) return result;
  return {
    ...result,
    parts: result.parts.map((part) => {
      const averages = part.averages;
      if (!averages) return part;
      return {
        ...part,
        readouts: part.readouts.map((r) =>
          r.key in averages ? { ...r, value: averages[r.key] as number } : r,
        ),
      };
    }),
  };
}

/**
 * The rows the Inspector shows for a part (ADR 046 §6): the present values, but the averages for what only
 * exists as one. How bright a lamp is has no value at an instant, and a picture taken at the same moment of
 * each PWM period would show a lit LED as dark. An LED's mean current gets a row of its own.
 */
export function inspectorReadouts(
  part: Pick<DcPart, "readouts" | "averages" | "switching">,
): readonly Readout[] {
  const { readouts, averages, switching = [] } = part;
  if (!averages) return readouts;
  return readouts.flatMap((r) => {
    const mean = averages[r.key];
    if (mean === undefined) return [r];
    const average = switching.includes(r.key) ? mean : r.value;
    if (r.quantity === "percent") return [{ ...r, value: average }];
    if (r.key !== "current" || averages.brightness === undefined) return [r];
    return [r, { ...r, key: "average_current", label: "Average current", value: average }];
  });
}

/** Plain data (crosses the worker boundary as is). */
export type DcResult =
  | {
      readonly ok: true;
      readonly nets: readonly DcNet[];
      readonly parts: readonly DcPart[];
      /** Warnings and tips that did not stop the solve (unconnected pins, over-rating…). */
      readonly issues: readonly CircuitIssue[];
    }
  | { readonly ok: false; readonly issues: readonly CircuitIssue[] };

export type Placed = { id: string; designator: string; type: string; device: Device };

/** The plain-word singular-matrix issue for the unknown the solver could not determine. */
function singularIssue(
  netlist: Netlist,
  unknown: number,
  branchOwner: readonly string[],
  devices: readonly Placed[],
): CircuitIssue {
  const nameOf = (id: string) => devices.find((d) => d.id === id)?.designator ?? id;
  const nodeCount = netlist.nets.length;
  if (unknown < nodeCount - 1) {
    const net = netlist.nets.find((n) => n.node === unknown + 1);
    const parts = [...new Set((net?.pins ?? []).map((p) => p.part))].sort();
    const names = [...new Set(parts.map(nameOf))].sort();
    return solverIssues.singularMatrix(parts, {
      kind: "voltage",
      names,
      nets: net ? [net.node] : [],
    });
  }
  const owner = branchOwner[unknown - (nodeCount - 1)];
  return owner
    ? solverIssues.singularMatrix([owner], { kind: "current", names: [nameOf(owner)] })
    : solverIssues.singularMatrix();
}

const currentOf = (part: DcPart) =>
  Math.abs(part.readouts.find((r) => r.key === "current")?.value ?? 0);

/** A circuit ready to solve: checks passed, one device per part (ADR 011, 014). */
export interface PlacedCircuit {
  readonly checked: readonly CircuitIssue[];
  readonly devices: readonly Placed[];
  /** Part id owning each branch, in branch order. */
  readonly branchOwner: readonly string[];
  readonly nodeCount: number;
  /** Total state slots (capacitor and inductor history). */
  readonly stateSize: number;
}

/**
 * Checks the netlist, then creates the devices with branches and state slots handed out in netlist
 * order. Errors (and anything that stops a solve) come back as issues.
 */
export function placeDevices(
  netlist: Netlist,
  lookup: DefinitionLookup,
  open?: ReadonlyMap<string, readonly boolean[]>,
): { ok: true; circuit: PlacedCircuit } | { ok: false; issues: readonly CircuitIssue[] } {
  const checked = checkCircuit(netlist, lookup);
  if (!canSimulate(checked)) return { ok: false, issues: checked };
  const devices: Placed[] = [];
  const branchOwner: string[] = [];
  let stateOffset = 0;
  for (const component of netlist.components) {
    const definition = lookup(component.type);
    if (!definition) {
      return {
        ok: false,
        issues: [solverIssues.modelError(`unknown part type "${component.type}"`, [component.id])],
      };
    }
    const created = createDevice(
      definition,
      component,
      branchOwner.length,
      stateOffset,
      open?.get(component.id),
    );
    if (!created.ok) {
      // checkCircuit reports invalid values first; this is only a safety net.
      return {
        ok: false,
        issues: [
          solverIssues.modelError(`${component.designator} has invalid values`, [component.id]),
        ],
      };
    }
    for (let k = 0; k < definition.branches; k++) branchOwner.push(component.id);
    stateOffset += definition.stateSize;
    devices.push({
      id: component.id,
      designator: component.designator,
      type: component.type,
      device: created.device,
    });
  }
  const nodeCount = netlist.nets.length;
  const unknowns = nodeCount - 1 + branchOwner.length;
  if (unknowns > MAX_UNKNOWNS) {
    return { ok: false, issues: [solverIssues.tooLarge(unknowns, MAX_UNKNOWNS)] };
  }
  return {
    ok: true,
    circuit: { checked, devices, branchOwner, nodeCount, stateSize: stateOffset },
  };
}

/**
 * Nets and part readouts from a solution. Nets in `hidden` (no path to ground) and the parts on
 * them get no values. `state` is passed during a transient (capacitor currents).
 */
/** Far below what the solver resolves (V): rounding noise around 0, shown as 0 (and −0 too). */
const VOLTAGE_NOISE = 1e-13;
const clean = (volts: number) => (Math.abs(volts) < VOLTAGE_NOISE ? 0 : volts);

export function readResults(
  netlist: Netlist,
  devices: readonly Placed[],
  solution: Solution,
  hidden: ReadonlySet<number>,
  state?: Float64Array,
): { nets: DcNet[]; parts: DcPart[] } {
  const nets: DcNet[] = netlist.nets
    .filter((net) => !hidden.has(net.node))
    .map((net) => ({
      node: net.node,
      name: net.name,
      voltage: clean(solution.voltage(net.node)),
      pins: net.pins,
    }));
  const componentById = new Map(netlist.components.map((c) => [c.id, c]));
  const parts: DcPart[] = devices.map(({ id, designator, type, device }) => {
    const component = componentById.get(id);
    const isFloating = component?.pins.some((p) => hidden.has(p.node)) ?? false;
    const readouts = isFloating
      ? []
      : device.report(solution, state).map((r) => ({ ...r, value: r.value + 0 }));
    return {
      id,
      designator,
      type,
      floating: isFloating,
      readouts,
      pinCurrents: isFloating ? [] : pinCurrentsOf(device, solution, state, readouts, component),
    };
  });
  return { nets, parts };
}

/** Current into each pin: the device's own answer, else a two-pin part's "current" readout. */
function pinCurrentsOf(
  device: Device,
  solution: Solution,
  state: Float64Array | undefined,
  readouts: readonly Readout[],
  component: { pins: readonly unknown[] } | undefined,
): number[] {
  const own = device.pinCurrents?.(solution, state);
  if (own) return own.map((i) => (Number.isFinite(i) ? i + 0 : 0));
  const current = readouts.find((r) => r.key === "current")?.value;
  if (component?.pins.length !== 2 || current === undefined) return [];
  return [current + 0, -current + 0];
}

/** A solved operating point: the devices, the solution vector and the nodes left without values. */
export interface OperatingPoint {
  readonly circuit: PlacedCircuit;
  readonly x: Float64Array;
  readonly accurate: boolean;
  /** Nodes with no DC path to ground (tied to ground to keep the matrix regular). */
  readonly floating: ReadonlySet<number>;
  /** Nodes tied to ground at a meter's COM probe. */
  readonly ties: readonly number[];
  /** Extra conductance (S) from every node to ground used to solve it (0 normally). */
  readonly shunt: number;
  /** Conductance (S) tying each floating node to ground. */
  readonly tie: number;
}

/**
 * Newton on the placed devices (ADR 013), with the GSHUNT retry for numerically singular circuits.
 * DC, the DC sweep and the AC analysis (its operating point, ADR 024) all start here.
 */
export function solveOperatingPoint(
  netlist: Netlist,
  lookup: DefinitionLookup,
  initialGuess?: ArrayLike<number>,
): { ok: true; op: OperatingPoint } | { ok: false; issues: readonly CircuitIssue[] } {
  const placed = placeDevices(netlist, lookup);
  if (!placed.ok) return { ok: false, issues: placed.issues };
  const { checked, devices, branchOwner, nodeCount } = placed.circuit;

  const floating = new Set(floatingNodes(netlist, lookup));
  const ties = referenceTies(netlist, lookup);
  const nonlinear = devices.filter((d) => d.device.stampNonlinear);
  const attempt = (shunt: number, tie = FLOATING_TIE) =>
    solveNewton({
      nodeCount,
      branchCount: branchOwner.length,
      hasNonlinear: nonlinear.length > 0,
      ...(initialGuess ? { initialGuess } : {}),
      stampLinear(ctx) {
        for (const { device } of devices) device.stamp(ctx);
        for (const node of floating) ctx.conductance(node, 0, tie);
        for (const node of ties) ctx.conductance(node, 0, FLOATING_TIE);
        if (shunt > 0) for (let node = 1; node < nodeCount; node++) ctx.conductance(node, 0, shunt);
      },
      stampNonlinear(ctx, guess) {
        for (const { device } of nonlinear) device.stampNonlinear?.(ctx, guess);
      },
    });
  let outcome: NewtonResult;
  let shunt = 0;
  let tie = FLOATING_TIE;
  try {
    outcome = attempt(0);
    // The checks have already reported every wiring mistake that makes a matrix singular (ADR 012).
    // What is left is numerical: a node held only by switched-off junctions (GMIN) or by extreme
    // values beside an ideal op-amp's gain of 10⁶. Try once more with every node shunted to ground
    // through 1 GΩ, as SPICE's GSHUNT. Only where that can happen (junctions or op-amps), so a
    // part that stamps nothing still shows up as a singular matrix.
    const numerical =
      nonlinear.length > 0 || devices.some((d) => (lookup(d.type)?.groundedPins ?? []).length > 0);
    if (!outcome.ok && outcome.singular && numerical) {
      // Floating nodes show no values, so their ties may be as stiff as the stiffest part (1 pΩ).
      const shunted = attempt(SHUNT_CONDUCTANCE, STIFF_TIE);
      if (shunted.ok) {
        outcome = shunted;
        shunt = SHUNT_CONDUCTANCE;
        tie = STIFF_TIE;
      }
    }
  } catch (error) {
    if (error instanceof MnaStampError) {
      return { ok: false, issues: [solverIssues.modelError(error.message)] };
    }
    throw error;
  }
  if (!outcome.ok) {
    // The warnings found so far often point at the cause ("R2 is short-circuited").
    const failure = outcome.singular
      ? singularIssue(netlist, outcome.singular.unknown, branchOwner, devices)
      : solverIssues.noConvergence(
          nonlinear.map((d) => d.id),
          [...new Set(nonlinear.map((d) => d.designator))].sort((a, b) =>
            a.localeCompare(b, "en", { numeric: true }),
          ),
          nonlinear.map((d) => d.type),
        );
    return { ok: false, issues: sortIssues([failure, ...checked]) };
  }
  return {
    ok: true,
    op: {
      circuit: placed.circuit,
      x: outcome.x,
      accurate: outcome.accurate,
      floating,
      ties,
      shunt,
      tie,
    },
  };
}

/** Solves the DC operating point of a netlist (from `initialGuess` when given: a sweep's last point). */
export function solveDc(
  netlist: Netlist,
  lookup: DefinitionLookup,
  initialGuess?: ArrayLike<number>,
): DcResult {
  const solved = solveOperatingPoint(netlist, lookup, initialGuess);
  if (!solved.ok) return { ok: false, issues: solved.issues };
  const { circuit, x, accurate, floating } = solved.op;
  const { checked, devices, branchOwner, nodeCount } = circuit;

  const solution = createSolution(x, nodeCount, branchOwner.length);
  const { nets, parts } = readResults(netlist, devices, solution, floating);
  const componentById = new Map(netlist.components.map((c) => [c.id, c]));
  for (const part of parts) {
    if (part.readouts.some((r) => !Number.isFinite(r.value))) {
      return { ok: false, issues: [solverIssues.singularMatrix([part.id])] };
    }
  }

  const found: CircuitIssue[] = [];
  if (!accurate) found.push(solverIssues.lowAccuracy());

  // Short circuits: more current than any real supply gives. Current sources set their own current.
  const isVoltageSource = (part: DcPart) => (lookup(part.type)?.voltagePairs ?? []).length > 0;
  const isCurrentSource = (part: DcPart) => {
    const definition = lookup(part.type);
    return definition?.category === "source" && !isVoltageSource(part);
  };
  const strong = parts.filter((p) => currentOf(p) > SHORT_CIRCUIT_CURRENT && !isCurrentSource(p));
  if (strong.length > 0) {
    const named = (list: DcPart[]) =>
      list
        .map((p) => ({ name: p.designator, id: p.id }))
        .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    found.push(
      solverIssues.shortCircuit(
        named(strong.filter(isVoltageSource)),
        named(strong.filter((p) => !isVoltageSource(p))),
        Math.max(...strong.map(currentOf)),
      ),
    );
  }

  // A meter on Current (A) across a voltage: more than its fuse (ADR 015).
  for (const part of parts) {
    if (lookup(part.type)?.category !== "instrument") continue;
    const current = currentOf(part);
    if (current > METER_FUSE_CURRENT) {
      found.push(solverIssues.meterAcrossVoltage(part.designator, part.id, current));
    }
  }

  // Ratings: power, current or voltage above "powerRating", "maxCurrent" or "maxVoltage" warns (one per part).
  const RATINGS = [
    { key: "powerRating", readout: "power", quantity: "power" },
    { key: "maxCurrent", readout: "current", quantity: "current" },
    { key: "maxVoltage", readout: "voltage", quantity: "voltage" },
  ] as const;
  for (const part of parts) {
    const component = componentById.get(part.id);
    const definition = lookup(part.type);
    if (!component || !definition) continue;
    const resolved = resolveProps(definition, component.props);
    if (!resolved.ok) continue;
    for (const rating of RATINGS) {
      if (!definition.properties.some((p) => p.key === rating.key)) continue;
      const limit = numberProp(resolved.props, rating.key);
      const value = Math.abs(part.readouts.find((r) => r.key === rating.readout)?.value ?? 0);
      if (value > limit) {
        found.push(
          solverIssues.overLimit(
            part.designator,
            `${formatQuantity(value, rating.quantity)} of ${formatQuantity(limit, rating.quantity)}`,
            part.id,
          ),
        );
        break;
      }
    }
  }

  // Fuses (ADR 020): over the rating warns; over `hold` × the rating would blow.
  for (const part of parts) {
    const definition = lookup(part.type);
    const component = componentById.get(part.id);
    if (!definition?.fuse || !component || part.floating) continue;
    const resolved = resolveProps(definition, component.props);
    if (!resolved.ok) continue;
    const rated = numberProp(resolved.props, "ratedCurrent");
    const current = currentOf(part);
    if (current > definition.fuse.hold * rated) {
      found.push(solverIssues.fuseWouldBlow(part.designator, part.id, current, rated));
    } else if (current > rated) {
      found.push(
        solverIssues.overLimit(
          part.designator,
          `${formatQuantity(current, "current")} of ${formatQuantity(rated, "current")}`,
          part.id,
        ),
      );
    }
  }

  // Regulators in dropout (ADR 020): output more than 2 % below the rated voltage.
  for (const part of parts) {
    const regulates = lookup(part.type)?.regulates;
    if (!regulates || part.floating) continue;
    const read = (key: string) => part.readouts.find((r) => r.key === key)?.value ?? 0;
    if (read("vout") < 0.98 * regulates.output) {
      found.push(
        solverIssues.dropout(
          part.designator,
          part.id,
          regulates.output,
          read("voltage"),
          regulates.output + regulates.dropout,
        ),
      );
    }
  }

  return { ok: true, nets, parts, issues: sortIssues([...checked, ...found]) };
}

/** DC operating point straight from the drawing (`connectivityOf(project).input`). */
export function solveCircuitDc(input: CircuitInput, lookup: DefinitionLookup): DcResult {
  let netlist: Netlist;
  try {
    netlist = buildNetlist(input);
  } catch (error) {
    if (error instanceof NetlistError) {
      return { ok: false, issues: [solverIssues.modelError(error.message)] };
    }
    throw error;
  }
  return solveDc(netlist, lookup);
}
