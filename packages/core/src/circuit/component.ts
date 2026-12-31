/**
 * Component interface (ADR 007 §2): a part = a static **definition** + a **device** per instance.
 *
 * The definition is data the UI, solver, ERC and exports all read (pins, properties, designator
 * prefix). `create()` turns one placed part into a device that adds its stamp to the MNA system.
 * Devices are pure: no I/O, no hidden mutable state — history lives in the circuit's shared state
 * array at `stateOffset`, so a snapshot is a copy of one Float64Array.
 */
import type { MnaContext, Solution } from "./mna";
import type { NetlistComponent } from "./netlist";
import { QUANTITIES, type Quantity } from "./quantities";

/** Pin electrical types for the electrical rules check, as in professional EDA tools (ADR 007 §5). */
export const PIN_TYPES = [
  "passive",
  "input",
  "output",
  "bidirectional",
  "power-in",
  "power-out",
  "open-collector",
  "not-connected",
] as const;
export type PinType = (typeof PIN_TYPES)[number];

export const PART_CATEGORIES = [
  "passive",
  "source",
  "semiconductor",
  "ic",
  "power",
  "input",
  "output",
  "electromechanical",
  "instrument",
  "connector",
  "microcontroller",
] as const;
export type PartCategory = (typeof PART_CATEGORIES)[number];

export interface PinDefinition {
  /** Stable id used in wires and the netlist: "1", "anode", "+". */
  readonly id: string;
  /** Shown in tooltips: "Anode", "Pin 1". */
  readonly name: string;
  readonly type: PinType;
  /** May be left unconnected without a warning (a scope channel that is not used, ADR 016). */
  readonly optional?: boolean;
}

/**
 * A display property (an instrument setting: a scope's time / div) is saved with the project and
 * edited in the Inspector, but never reaches the solver: changing it only redraws (ADR 016).
 */
interface PropertyBase {
  readonly display?: boolean;
  /**
   * A control a person operates while the circuit runs (a switch, a pot's wiper, light on an LDR,
   * ADR 017): changing only live values never restarts Run, the running circuit takes them as they are.
   */
  readonly live?: boolean;
  /**
   * Held only while a person holds it (a push button, ADR 017): never saved in the project, never in
   * the undo history, and hidden in the Inspector. Always a live boolean.
   */
  readonly momentary?: boolean;
  /**
   * Set only by the program running on a microcontroller board (ADR 029: which pins it drives high,
   * low or pulls up): never saved, never shown in the Inspector, never edited by a person. Always a
   * live number; the drawing starts every run without it (all pins inputs, as after reset).
   */
  readonly driven?: boolean;
}

export interface NumberProperty extends PropertyBase {
  readonly kind: "number";
  readonly key: string;
  readonly label: string;
  readonly quantity: Quantity;
  /** In SI base units (percent as a fraction). */
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
  /** When true the value must be strictly greater than `min` (resistance > 0 Ω). */
  readonly exclusiveMin?: boolean;
}
export interface ChoiceProperty extends PropertyBase {
  readonly kind: "choice";
  readonly key: string;
  readonly label: string;
  readonly options: readonly string[];
  readonly default: string;
  /** Names shown to people ("Red" for "red"); the option itself is what projects store. */
  readonly optionLabels?: Readonly<Record<string, string>>;
}
export interface BooleanProperty extends PropertyBase {
  readonly kind: "boolean";
  readonly key: string;
  readonly label: string;
  readonly default: boolean;
}
export type PropertyDefinition = NumberProperty | ChoiceProperty | BooleanProperty;

export type PropValue = number | string | boolean;
export type ResolvedProps = Readonly<Record<string, PropValue>>;

export type IntegrationMethod = "be" | "trap";

/** A value shown by instruments and the inspector (always SI, always finite). */
export interface Readout {
  readonly key: string;
  readonly label: string;
  readonly quantity: Quantity;
  readonly value: number;
}

export interface Device {
  /** Linear, time-independent part of the stamp (resistors, ideal sources). */
  stamp(ctx: MnaContext): void;
  /** Re-stamped every Newton–Raphson iteration from the present guess (Day 17). */
  stampNonlinear?(ctx: MnaContext, guess: Solution): void;
  /**
   * Companion model for one time step of `dt` seconds (ADR 014), used instead of `stamp` during a
   * transient. `state` is the whole circuit's state array (values at the last accepted time);
   * `time` is the time at the end of the step (a function generator's value, ADR 016).
   */
  stampTransient?(
    ctx: MnaContext,
    state: Float64Array,
    dt: number,
    method: IntegrationMethod,
    time: number,
  ): void;
  /**
   * The first time after `time` where this device's value jumps or bends (a square wave's edge,
   * ADR 016); the transient never steps over it. Infinity when there is none.
   */
  nextBreakpoint?(time: number): number;
  /** Constant from one `nextBreakpoint` to the next (a square wave): only its edges need a solve. */
  readonly holds?: boolean;
  /** Seconds per cycle of a periodic source (for Run's time scale). */
  readonly period?: number;
  /**
   * Seconds this part needs to settle by itself (a motor's speed: five mechanical time constants).
   * With a periodic source in the circuit, Run shows at least this much (ADR 019 §8).
   */
  readonly settlingTime?: number;
  /** Writes this device's initial conditions (t = 0) into its state slots. */
  initialState?(state: Float64Array): void;
  /** A step of `dt` with `method` was accepted: update this device's state slots. */
  accept?(solution: Solution, state: Float64Array, dt: number, method: IntegrationMethod): void;
  /**
   * Voltages, currents, power… for instruments and the inspector. `state` is given during a
   * transient (a capacitor's current comes from it); absent for the DC operating point.
   */
  report(solution: Solution, state?: Float64Array): readonly Readout[];
  /**
   * Current flowing INTO each pin (A), in definition order, for the current-flow dots (ADR 015).
   * Optional: a two-pin part's "current" readout is taken as flowing in at pin 1 and out at pin 2.
   */
  pinCurrents?(solution: Solution, state?: Float64Array): readonly number[];
}

export interface DeviceSetup {
  readonly props: ResolvedProps;
  /** Node of each pin, in definition order. */
  readonly nodes: readonly number[];
  /** Global branch index of each of this device's branches. */
  readonly branches: readonly number[];
  /** Index of this device's first slot in the circuit state array. */
  readonly stateOffset: number;
  /**
   * Pins whose node joins no other pin (nothing wired to them), in definition order; given by the
   * transient run only (ADR 034 §3), and only to a part whose reference pin is the circuit's 0 V.
   * A part may then solve such a pin itself and stamp it against 0 V, apart from its others: a
   * board's unwired pins otherwise couple every pin node to its GND node.
   */
  readonly open?: readonly boolean[];
  /**
   * Time (s) of the live change that made this device, during a run: a contact pressed then bounces
   * from there (ADR 036 §5). Absent at the start of a run and for DC.
   */
  readonly changedAt?: number;
}

/** For each component, which of its pins join no other pin of the netlist (`DeviceSetup.open`). */
export function openPins(
  components: readonly NetlistComponent[],
): ReadonlyMap<string, readonly boolean[]> {
  const uses = new Map<number, number>();
  for (const component of components) {
    for (const pin of component.pins) uses.set(pin.node, (uses.get(pin.node) ?? 0) + 1);
  }
  return new Map(
    components.map((component) => [
      component.id,
      component.pins.map((pin) => pin.node !== 0 && uses.get(pin.node) === 1),
    ]),
  );
}

/** What a part's SPICE card gets (ADR 024 §3). */
export interface SpiceContext {
  /** The part's designator ("R1"). */
  readonly name: string;
  /** SPICE node of each pin, in pin order ("0" is ground). */
  readonly nodes: readonly string[];
  readonly props: ResolvedProps;
  /** An element name with SPICE type letter `letter` ("R" → "R1"; "V" for BT1 → "VBT1"). */
  element(letter: string, suffix?: string): string;
  /** A node inside this part, unique in the netlist. */
  internal(suffix: string): string;
}

/** A part's SPICE lines (elements) and the `.model` cards they use. */
export interface SpiceCard {
  readonly lines: readonly string[];
  readonly models?: readonly string[];
}

export interface ComponentDefinition {
  /** Part type as stored in projects: "resistor", "source.dc-voltage". */
  readonly type: string;
  readonly name: string;
  readonly category: PartCategory;
  /** Reference designator prefix: R, C, L, D, Q, U, V, I, SW… */
  readonly designatorPrefix: string;
  readonly pins: readonly PinDefinition[];
  readonly properties: readonly PropertyDefinition[];
  /** Extra current unknowns this part needs (V source = 1). */
  readonly branches: number;
  /** State slots this part keeps between time steps. */
  readonly stateSize: number;
  /**
   * Readouts a person or an instrument averages over time (ADR 034 §4), by key, with the time
   * constant (s): an eye sees an LED switched 490 times a second as steadily dim (≈ 30 ms), a
   * multimeter shows a PWM voltage's mean (≈ 100 ms). A transient run keeps these averages beside
   * the instantaneous values (`DcPart.averages`).
   */
  readonly averaged?: Readonly<Record<string, number>>;
  /**
   * A readout whose oscillation is heard (ADR 034 §5): a passive buzzer sounds at the frequency of
   * the voltage across it. A transient run measures that frequency and the swing (`DcPart.tone`).
   */
  readonly heard?: string;
  /**
   * Pin pairs (indices into `pins`) with a DC path between them, for the floating-node check.
   * Omitted = all pins are joined (safe default: never a false alarm). A current source or a
   * capacitor has none (`[]`).
   */
  readonly dcPaths?: readonly (readonly [number, number])[];
  /**
   * Pin pairs whose voltage the part fixes like an ideal voltage source (V source, VCVS output,
   * inductor at DC), for the voltage-source-loop check.
   */
  readonly voltagePairs?: readonly (readonly [number, number])[];
  /**
   * Index of a pin that serves as 0 V for a part of the circuit with no ground (a meter's COM probe,
   * ADR 015): such an island is tied to ground at that single point, which changes no current.
   */
  readonly referencePin?: number;
  /**
   * Pins (indices) with a DC path to ground inside the part: an op-amp's output is driven from the
   * ground reference (ADR 018), so a net fed only by it is not floating.
   */
  readonly groundedPins?: readonly number[];
  /**
   * Pins whose voltage the part fixes against ground like an ideal source (an ideal op-amp's output,
   * ADR 018), for the voltage-source-loop check.
   */
  readonly groundVoltagePins?: readonly number[];
  /**
   * A voltage regulator (ADR 020): its rated output and the least input − output it needs. When its
   * "vout" readout is more than 2 % low, the solve warns that it is in dropout.
   */
  readonly regulates?: { readonly output: number; readonly dropout: number };
  /**
   * A fuse (ADR 020): its "ratedCurrent" property is the rating. In DC, more than that warns; more
   * than `hold` × the rating warns that it would blow.
   */
  readonly fuse?: { readonly hold: number };
  /**
   * Its SPICE card (ADR 024 §3), when the part has an exact SPICE equivalent; left out for
   * behavioural parts, which the export reports instead.
   */
  spice?(ctx: SpiceContext): SpiceCard;
  /**
   * The number property that sets this source (ADR 024 §5): the AC analysis can drive the circuit
   * from it with an amplitude of 1 (SPICE "AC 1"), the DC sweep steps it.
   */
  readonly acInput?: string;
  create(setup: DeviceSetup): Device;
}

// ─── Checks ──────────────────────────────────────────────────────────────────────────────────────

const TYPE_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const PIN_ID_PATTERN = /^[A-Za-z0-9+_-]{1,32}$/;
const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const PREFIX_PATTERN = /^[A-Z]{1,3}$/;
const RESERVED_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** Finds mistakes in a part definition (used by tests and the parts registry). Empty = valid. */
export function checkDefinition(definition: ComponentDefinition): string[] {
  const problems: string[] = [];
  const where = `"${definition.type}"`;
  if (definition.type.length > 64 || !TYPE_PATTERN.test(definition.type))
    problems.push(`${where}: invalid type`);
  if (!PREFIX_PATTERN.test(definition.designatorPrefix)) {
    problems.push(`${where}: designator prefix must be 1–3 capital letters`);
  }
  if (!PART_CATEGORIES.includes(definition.category)) problems.push(`${where}: unknown category`);
  if (definition.pins.length === 0) problems.push(`${where}: needs at least one pin`);
  const pinIds = new Set<string>();
  for (const pin of definition.pins) {
    if (!PIN_ID_PATTERN.test(pin.id)) problems.push(`${where}: invalid pin id "${pin.id}"`);
    if (pinIds.has(pin.id)) problems.push(`${where}: duplicate pin "${pin.id}"`);
    if (!PIN_TYPES.includes(pin.type))
      problems.push(`${where}: pin "${pin.id}" has an unknown type`);
    pinIds.add(pin.id);
  }
  const keys = new Set<string>();
  for (const property of definition.properties) {
    if (!KEY_PATTERN.test(property.key) || RESERVED_KEYS.has(property.key)) {
      problems.push(`${where}: invalid property key "${property.key}"`);
    }
    if (keys.has(property.key)) problems.push(`${where}: duplicate property "${property.key}"`);
    keys.add(property.key);
    const fault = checkValue(property, property.default);
    if (fault) problems.push(`${where}: default of "${property.key}" ${fault}`);
    if (property.kind === "choice") {
      for (const option of Object.keys(property.optionLabels ?? {})) {
        if (!property.options.includes(option))
          problems.push(`${where}: label for unknown option "${option}" of "${property.key}"`);
      }
    }
    if (property.kind === "number" && !(property.quantity in QUANTITIES)) {
      problems.push(`${where}: "${property.key}" has an unknown quantity`);
    }
    if (property.live && property.display) {
      problems.push(`${where}: "${property.key}" cannot be both live and display`);
    }
    if (property.momentary && !(property.live && property.kind === "boolean")) {
      problems.push(`${where}: momentary "${property.key}" must be a live boolean`);
    }
    if (property.driven && !(property.live && property.kind === "number" && !property.momentary)) {
      problems.push(`${where}: driven "${property.key}" must be a live number`);
    }
  }
  for (const [name, count] of [
    ["branches", definition.branches],
    ["stateSize", definition.stateSize],
  ] as const) {
    if (!Number.isInteger(count) || count < 0 || count > 64)
      problems.push(`${where}: invalid ${name}`);
  }
  for (const [name, pairs] of [
    ["dcPaths", definition.dcPaths],
    ["voltagePairs", definition.voltagePairs],
  ] as const) {
    for (const [a, b] of pairs ?? []) {
      const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < definition.pins.length;
      if (!valid(a) || !valid(b) || a === b) problems.push(`${where}: invalid ${name} pair`);
    }
  }
  for (const pin of [...(definition.groundedPins ?? []), ...(definition.groundVoltagePins ?? [])]) {
    if (!Number.isInteger(pin) || pin < 0 || pin >= definition.pins.length) {
      problems.push(`${where}: invalid groundedPins entry`);
    }
  }
  const reference = definition.referencePin;
  if (
    reference !== undefined &&
    (!Number.isInteger(reference) || reference < 0 || reference >= definition.pins.length)
  ) {
    problems.push(`${where}: invalid referencePin`);
  }
  if (definition.acInput !== undefined) {
    const input = definition.properties.find((p) => p.key === definition.acInput);
    if (input?.kind !== "number" || input.display || input.momentary || input.driven) {
      problems.push(`${where}: acInput must name a number property the solver reads`);
    }
  }
  return problems;
}

/** Pin pairs (indices) that conduct at DC; undefined = every pin connects to every other. */
export function dcPathsOf(definition: ComponentDefinition): readonly (readonly [number, number])[] {
  if (definition.dcPaths) return definition.dcPaths;
  return definition.pins.slice(1).map((_, i) => [0, i + 1] as const);
}

export type PropProblem = {
  key: string;
  reason: "wrong-type" | "not-finite" | "too-small" | "too-large" | "not-an-option";
};

function checkValue(property: PropertyDefinition, value: PropValue): PropProblem["reason"] | null {
  switch (property.kind) {
    case "number": {
      if (typeof value !== "number") return "wrong-type";
      if (!Number.isFinite(value)) return "not-finite";
      if (property.min !== undefined) {
        if (property.exclusiveMin ? value <= property.min : value < property.min)
          return "too-small";
      }
      if (property.max !== undefined && value > property.max) return "too-large";
      return null;
    }
    case "choice":
      if (typeof value !== "string") return "wrong-type";
      return property.options.includes(value) ? null : "not-an-option";
    case "boolean":
      return typeof value === "boolean" ? null : "wrong-type";
  }
}

/**
 * Fills defaults for missing properties and checks the rest. Unknown keys are ignored (kept in the
 * project for forward compatibility, never passed to the device). Problems become the beginner
 * issue `invalid-value` (Step 6).
 */
export function resolveProps(
  definition: ComponentDefinition,
  props: Readonly<Record<string, PropValue>>,
): { ok: true; props: ResolvedProps } | { ok: false; problems: PropProblem[] } {
  const resolved: Record<string, PropValue> = {};
  const problems: PropProblem[] = [];
  for (const property of definition.properties) {
    const value = Object.hasOwn(props, property.key) ? props[property.key] : undefined;
    if (value === undefined) {
      resolved[property.key] = property.default;
      continue;
    }
    const reason = checkValue(property, value);
    if (reason) problems.push({ key: property.key, reason });
    else resolved[property.key] = value;
  }
  return problems.length ? { ok: false, problems } : { ok: true, props: resolved };
}

/**
 * Props without the display properties (ADR 016) and without momentary ones (ADR 017: a held
 * button comes from the person holding it, never from a saved project): what the solver gets.
 */
export function solverProps(
  definition: ComponentDefinition | undefined,
  props: Readonly<Record<string, PropValue>>,
): Readonly<Record<string, PropValue>> {
  const display = definition?.properties.filter((p) => p.display || p.momentary || p.driven) ?? [];
  if (display.length === 0) return props;
  const out: Record<string, PropValue> = { ...props };
  for (const property of display) delete out[property.key];
  return out;
}

/** Keys of the live properties of a part (ADR 017); empty for an unknown or static part. */
export function liveKeys(definition: ComponentDefinition | undefined): ReadonlySet<string> {
  return new Set(definition?.properties.filter((p) => p.live).map((p) => p.key) ?? []);
}

/** Reads a number property the device declared (a missing one is a bug in the part file). */
export function numberProp(props: ResolvedProps, key: string): number {
  const value = props[key];
  if (typeof value !== "number") throw new Error(`property "${key}" is not a number`);
  return value;
}

/**
 * Creates the device of one netlist component. `firstBranch` / `stateOffset` are handed out by the
 * solver as it walks the components in netlist order.
 */
export function createDevice(
  definition: ComponentDefinition,
  component: NetlistComponent,
  firstBranch: number,
  stateOffset: number,
  open?: readonly boolean[],
  changedAt?: number,
): { ok: true; device: Device } | { ok: false; problems: PropProblem[] } {
  if (component.type !== definition.type) {
    throw new Error(`component "${component.id}" is a ${component.type}, not a ${definition.type}`);
  }
  const ids = component.pins.map((pin) => pin.id);
  const expected = definition.pins.map((pin) => pin.id);
  if (ids.length !== expected.length || ids.some((id, i) => id !== expected[i])) {
    throw new Error(
      `component "${component.id}" pins [${ids.join(", ")}] ≠ [${expected.join(", ")}]`,
    );
  }
  const resolved = resolveProps(definition, component.props);
  if (!resolved.ok) return resolved;
  const device = definition.create({
    props: resolved.props,
    nodes: component.pins.map((pin) => pin.node),
    branches: Array.from({ length: definition.branches }, (_, i) => firstBranch + i),
    stateOffset,
    ...(open ? { open } : {}),
    ...(changedAt === undefined ? {} : { changedAt }),
  });
  return { ok: true, device };
}
