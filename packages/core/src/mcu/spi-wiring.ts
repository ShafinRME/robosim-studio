/**
 * The SPI bus as the drawing wires it (ADR 037 §2): which virtual devices a board's bytes reach.
 *
 * With the chip's SPI hardware (SCK on D13, MOSI on D11) whole bytes arrive at the end of their
 * eight clocks. A sketch may also clock the bits out itself on any pins ("software SPI", the
 * default of many library examples): then each rising edge of the device's clock line brings one bit.
 *
 * CS, D/C and RES are ordinary pins. Their level is the one the program has given the board pin at
 * that very moment (also through one series resistor), since the chip runs ahead of the circuit;
 * a line that no output pin drives (tied to GND, on a switch) has its voltage in the circuit.
 */
import { formatQuantity } from "../circuit/quantities";
import { GROUND_DIFFERENCE, type DeviceRun } from "./i2c-wiring";
import type { PinWarning } from "./pin-warnings";

/** What the chip tells its SPI wires. */
export type SpiBus = {
  /** A byte from the SPI hardware, after its last clock, first bit in bit 7. */
  transfer(byte: number): void;
  /** The program changed the level of an output pin. */
  edge(pin: string, high: boolean): void;
};

/** A board's side of the bus. */
export type SpiMaster = {
  readonly part: string;
  readonly designator: string;
  /** Its SPI hardware pins, as named on the board. */
  readonly sck: string;
  readonly mosi: string;
  /** Circuit node of each of its io pins. */
  readonly nodes: ReadonlyMap<string, number>;
  /** The level the program drives a pin to; null when it is not an output. */
  driven(pin: string): boolean | null;
  /** The board's GND against the circuit's 0 V (V). */
  ground(): number;
};

/** Voltages at a device's pin now, against the circuit's 0 V. */
export type PinVolts = (device: DeviceRun, pin: string) => number;

/**
 * This many bytes sent and none taken: something is wrong with the wiring. A display's set-up alone
 * is longer than this.
 */
const UNHEARD_BYTES = 24;

/**
 * The board's pins that go only to the signal inputs of SPI devices. No current worth a look flows
 * there, so the circuit need not follow each bit; with a scope or anything else on the wire it does.
 */
export function quietPins(
  master: Pick<SpiMaster, "part" | "nodes">,
  devices: readonly DeviceRun[],
): Set<string> {
  const inputs = new Map(
    devices.flatMap(({ part, spec: { spi } }) =>
      spi ? [[part, new Set([spi.sck, spi.mosi, spi.cs, spi.dc])] as const] : [],
    ),
  );
  const quiet = new Set<string>();
  for (const [pin, node] of master.nodes) {
    const others = (devices[0]?.nets[node]?.pins ?? []).filter(
      (at) => at.part !== master.part || at.pin !== pin,
    );
    if (others.length > 0 && others.every((at) => inputs.get(at.part)?.has(at.pin))) quiet.add(pin);
  }
  return quiet;
}

export function wireSpi(
  master: SpiMaster,
  devices: readonly DeviceRun[],
  volts: PinVolts,
  report: (warning: PinWarning) => void,
): SpiBus & { look(): void } {
  const pinAt = new Map([...master.nodes].map(([pin, node]) => [node, pin]));
  const targets = devices.flatMap((run) => {
    const { spi } = run.spec;
    if (!spi || !run.device.spi) return [];
    /** The board pin a line comes from: on its net, or behind one resistor. */
    const source = (pin: string) => {
      const node = run.nodes.get(pin) ?? -1;
      const near = pinAt.get(node);
      if (near !== undefined) return near;
      return (run.beyond.get(node) ?? []).map((n) => pinAt.get(n)).find((p) => p !== undefined);
    };
    const line = (pin: string) => ({ pin, from: source(pin), wired: run.wired.has(pin) });
    return [
      {
        run,
        device: run.device.spi,
        sck: line(spi.sck),
        mosi: line(spi.mosi),
        cs: line(spi.cs),
        dc: line(spi.dc),
        reset: line(spi.reset),
        /** Software SPI: the bits of the byte on its way. */
        bits: 0,
        count: 0,
        heard: false,
        unheard: 0,
      },
    ];
  });
  type Target = (typeof targets)[number];
  type Line = Target["sck"];

  const level = ({ run }: Target, { pin, from }: Line): boolean => {
    const driven = from === undefined ? null : master.driven(from);
    if (driven !== null) return driven;
    return volts(run, pin) - run.ground > run.volts / 2;
  };
  const inReset = (t: Target) => t.reset.wired && !level(t, t.reset);
  const alive = (t: Target) =>
    t.run.powered && Math.abs(t.run.ground - master.ground()) < GROUND_DIFFERENCE && !inReset(t);
  const listening = (t: Target) => alive(t) && t.cs.wired && t.dc.wired && !level(t, t.cs);

  /** What to check when `t` takes none of the bytes; null: nothing is wrong. */
  const why = (t: Target): string | null => {
    const { run, sck, mosi, cs, dc } = t;
    const name = run.designator;
    if (!run.fed) return `wire VCC and GND of ${name}.`;
    if (!run.powered) {
      const { min, max } = run.spec.volts;
      return `${name} has ${formatQuantity(run.volts, "voltage", 3)} between VCC and GND, but needs ${min} V to ${max} V.`;
    }
    if (Math.abs(run.ground - master.ground()) >= GROUND_DIFFERENCE) {
      return `join the GND of ${name} to the GND of ${master.designator}.`;
    }
    if (sck.from === master.mosi && mosi.from === master.sck) {
      return `CLK and MOSI of ${name} are swapped. CLK goes to ${master.sck}, MOSI to ${master.mosi}.`;
    }
    if (sck.from !== master.sck || mosi.from !== master.mosi) {
      return `the sketch uses the SPI pins of the board: wire CLK of ${name} to ${master.sck} and MOSI to ${master.mosi}.`;
    }
    if (inReset(t))
      return `RES of ${name} is LOW, which holds it in reset. The sketch must set it HIGH.`;
    if (!dc.wired) return `wire DC of ${name} to the pin the sketch uses for it.`;
    if (!cs.wired) return `wire CS of ${name} to the pin the sketch uses for it (or to GND).`;
    // Another device on the same wires may be the one that is spoken to.
    if (targets.some((other) => other.heard)) return null;
    return `CS of ${name} stays HIGH, so it does not listen. Wire it to the CS pin the sketch uses.`;
  };

  const missed = (t: Target) => {
    t.unheard++;
    if (t.heard || t.unheard !== UNHEARD_BYTES) return;
    const reason = why(t);
    if (reason === null) return;
    report({
      key: `${t.run.part}:spi`,
      part: t.run.part,
      severity: "warning",
      message: `${master.designator} sends data over SPI and ${t.run.designator} does not take it: ${reason}`,
    });
  };
  const take = (t: Target, byte: number) => {
    t.heard = true;
    t.device.write(byte, level(t, t.dc));
  };

  return {
    transfer(byte) {
      for (const t of targets) {
        t.count = 0;
        const wired = t.sck.from === master.sck && t.mosi.from === master.mosi;
        if (wired && listening(t)) take(t, byte);
        else missed(t);
      }
    },
    edge(pin, high) {
      for (const t of targets) {
        if (pin === t.reset.from && !high) t.device.reset();
        if (pin === t.cs.from) t.count = 0; // a new byte starts at its first bit
        if (pin !== t.sck.from || !high) continue;
        if (!listening(t)) {
          t.count = 0;
          continue;
        }
        t.bits = ((t.bits << 1) | (level(t, t.mosi) ? 1 : 0)) & 0xff;
        if (++t.count < 8) continue;
        t.count = 0;
        take(t, t.bits);
      }
    },
    /** RES may also be pulled LOW by the circuit (a button). */
    look() {
      for (const t of targets) if (t.run.powered && inReset(t)) t.device.reset();
    },
  };
}
