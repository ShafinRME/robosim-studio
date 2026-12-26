/**
 * The I2C bus as the drawing wires it (ADR 037 §2): which virtual devices share a board's SDA and
 * SCL nets, whether they have power, and what is wrong when nobody answers.
 *
 * A bus goes byte by byte: the lines' 100,000 edges a second are not solved in the circuit. What a
 * real bus needs from the circuit is checked there instead: the wires, the supply, the shared
 * ground, and lines that are HIGH before a START.
 */
import type { PropValue } from "../circuit/component";
import { buildNetlist, type CircuitInput, type Net } from "../circuit/netlist";
import { formatQuantity } from "../circuit/quantities";
import { componentFor } from "../parts/registry";
import type { I2cBus } from "./avr-twi";
import { DEVICE_PARTS, type DevicePart } from "./devices";
import type { VirtualDevice } from "./devices/device";
import type { PinWarning } from "./pin-warnings";

/** A virtual device of the drawing, for one run. */
export type DeviceRun = {
  readonly part: string;
  readonly designator: string;
  readonly spec: DevicePart;
  readonly device: VirtualDevice;
  readonly pinIndex: ReadonlyMap<string, number>;
  /** Circuit node of each pin. */
  readonly nodes: ReadonlyMap<string, number>;
  /** Its pins with a wire on them. */
  readonly wired: ReadonlySet<string>;
  /** What is on each node of the circuit. */
  readonly nets: readonly Net[];
  /** Nodes one resistor away from each node: a series resistor in a signal line. */
  readonly beyond: ReadonlyMap<number, readonly number[]>;
  /**
   * Its supply pins are wired. Without a VCC wire the pull-ups on SDA and SCL would seem to feed it
   * (a few µA, not the milliamps it needs).
   */
  readonly fed: boolean;
  /** Its supply is within range (kept up to date by the co-simulation). */
  powered: boolean;
  /** The supply (V) at the last look, and its GND pin against the circuit's 0 V. */
  volts: number;
  ground: number;
};

/** The drawing's virtual devices, and the node of every pin (part id → pin → node). */
export function startDevices(input: CircuitInput): {
  devices: DeviceRun[];
  nodes: ReadonlyMap<string, ReadonlyMap<string, number>>;
} {
  if (!input.parts.some((part) => Object.hasOwn(DEVICE_PARTS, part.type))) {
    return { devices: [], nodes: new Map() };
  }
  const { components, nets } = buildNetlist(input);
  const nodes = new Map(
    components.map((component) => [
      component.id,
      new Map(component.pins.map((pin) => [pin.id, pin.node])),
    ]),
  );
  const beyond = new Map<number, number[]>();
  for (const { type, pins } of components) {
    const [a, b] = pins;
    if (type !== "resistor" || !a || !b) continue;
    beyond.set(a.node, [...(beyond.get(a.node) ?? []), b.node]);
    beyond.set(b.node, [...(beyond.get(b.node) ?? []), a.node]);
  }
  const devices = input.parts.flatMap((part): DeviceRun[] => {
    const spec = Object.hasOwn(DEVICE_PARTS, part.type) ? DEVICE_PARTS[part.type] : undefined;
    if (!spec) return [];
    const definition = componentFor(part.type);
    const props: Record<string, PropValue> = {};
    for (const property of definition?.properties ?? []) {
      props[property.key] = part.props[property.key] ?? property.default;
    }
    const own = nodes.get(part.id) ?? new Map<string, number>();
    const wired = new Set(
      [...own].filter(([, node]) => (nets[node]?.pins.length ?? 0) > 1).map(([pin]) => pin),
    );
    return [
      {
        part: part.id,
        designator: part.designator,
        spec,
        device: spec.create(props),
        pinIndex: new Map((definition?.pins ?? []).map((pin, index) => [pin.id, index])),
        nodes: own,
        wired,
        nets,
        beyond,
        fed: wired.has(spec.supply.plus) && wired.has(spec.supply.minus),
        powered: false,
        volts: 0,
        ground: 0,
      },
    ];
  });
  return { devices, nodes };
}

export const formatAddress = (address: number) =>
  `0x${address.toString(16).toUpperCase().padStart(2, "0")}`;

/** A board's side of the bus. */
export type BusMaster = {
  readonly part: string;
  readonly designator: string;
  /** Its I2C pins, as named on the board, and their nodes. */
  readonly sda: { readonly pin: string; readonly node: number | undefined };
  readonly scl: { readonly pin: string; readonly node: number | undefined };
  /** Both lines are HIGH in the circuit. */
  free(): boolean;
  /** The board's GND against the circuit's 0 V (V). */
  ground(): number;
};

/** The two grounds must be joined: beyond this (V) the logic levels no longer fit. */
export const GROUND_DIFFERENCE = 0.5;
/**
 * This many calls in a row to one address nobody has: a driver talking to its device (each of its
 * messages goes unanswered). A scanner sketch, which tries every address once, is not warned about.
 */
const UNANSWERED_CALLS = 4;

/** What a person should check when `address` does not answer `master`. */
function whyNobodyAnswers(
  master: BusMaster,
  devices: readonly DeviceRun[],
  address: number,
): string {
  const { sda, scl, designator } = master;
  const called = `${designator} calls ${formatAddress(address)} on I2C and nobody answers`;
  const i2c = devices.filter((d) => d.device.i2c && d.spec.i2c);
  const node = (d: DeviceRun, pin: string) => d.nodes.get(pin);
  const wired = i2c.filter(
    (d) => node(d, d.spec.i2c!.sda) === sda.node && node(d, d.spec.i2c!.scl) === scl.node,
  );
  const same = wired.find((d) => d.device.i2c!.address === address);
  if (same && !same.powered) {
    if (!same.fed) return `${called}: wire VCC and GND of ${same.designator}.`;
    const { min, max } = same.spec.volts;
    return `${called}: ${same.designator} has ${formatQuantity(same.volts, "voltage", 3)} between VCC and GND, but needs ${min} V to ${max} V.`;
  }
  if (same) {
    return `${called}: join the GND of ${same.designator} to the GND of ${designator}.`;
  }
  const swapped = i2c.find(
    (d) => node(d, d.spec.i2c!.sda) === scl.node && node(d, d.spec.i2c!.scl) === sda.node,
  );
  if (swapped) {
    return `${called}: SDA and SCL of ${swapped.designator} are swapped. SDA goes to ${sda.pin}, SCL to ${scl.pin}.`;
  }
  if (wired[0]) {
    const own = formatAddress(wired[0].device.i2c!.address);
    return `${called}: ${wired[0].designator} is at ${own}. Use ${own} in the sketch, or change its I2C address in the Inspector.`;
  }
  return `${called}: wire the device's SDA to ${sda.pin} and SCL to ${scl.pin}, with its power and GND.`;
}

/** The bus one board drives. */
export function wireI2c(
  master: BusMaster,
  devices: readonly DeviceRun[],
  report: (warning: PinWarning) => void,
): I2cBus {
  let active: DeviceRun[] = [];
  let missed = { address: -1, calls: 0 };
  const reaches = (d: DeviceRun) =>
    d.powered &&
    d.spec.i2c !== undefined &&
    d.nodes.get(d.spec.i2c.sda) === master.sda.node &&
    d.nodes.get(d.spec.i2c.scl) === master.scl.node &&
    Math.abs(d.ground - master.ground()) < GROUND_DIFFERENCE;
  const end = () => {
    for (const { device } of active) device.i2c?.end();
    active = [];
  };
  return {
    free: () => master.free(),
    start: end, // a repeated START ends the message before it
    address(address, read) {
      active = devices.filter((d) => d.device.i2c?.address === address && reaches(d));
      for (const { device } of active) device.i2c!.begin(read);
      if (active.length) {
        missed = { address: -1, calls: 0 };
        return true;
      }
      missed = { address, calls: missed.address === address ? missed.calls + 1 : 1 };
      if (missed.calls === UNANSWERED_CALLS) {
        report({
          key: `${master.part}:i2c:${address}`,
          part: master.part,
          severity: "warning",
          message: whyNobodyAnswers(master, devices, address),
        });
      }
      return false;
    },
    // Open-drain lines: one device pulling LOW is enough (an ACK, a 0 bit).
    write: (byte) => active.map(({ device }) => device.i2c!.write(byte)).includes(true),
    read: () => active.reduce((bits, { device }) => bits & device.i2c!.read(), 0xff),
    stop: end,
  };
}
