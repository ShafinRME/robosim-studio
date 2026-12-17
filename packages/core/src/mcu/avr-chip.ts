/**
 * The AVR chip runner (ADR 029): one ATmega328P in avr8js — CPU, the three timers and the GPIO
 * ports — driven by its own cycle counter, which is the clock of the whole co-simulation (ADR 028
 * §3). It knows nothing about the circuit: it runs to a cycle and says where a pin's drive changed,
 * so the circuit can catch up exactly there (chip leads, circuit follows).
 */
import {
  AVRIOPort,
  AVRTimer,
  CPU,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
} from "avr8js";
import type { BoardDefinition as Board } from "./board";
import { pinMode, type PinMode } from "./electrical";

/** MCUCR (data address) and its PUD bit: pull-ups off for every pin. */
const MCUCR = 0x55;
const PUD = 1 << 4;

const PORT_CONFIGS = { B: portBConfig, C: portCConfig, D: portDConfig } as const;

export type ChipPin = {
  /** Board pin id ("D13"). */
  readonly id: string;
  readonly port: keyof typeof PORT_CONFIGS;
  readonly bit: number;
};

/** A pin whose drive changed, at the cycle of the instruction that changed it. */
export type PinChange = { readonly pin: string; readonly mode: PinMode; readonly cycle: number };

export type RunResult = {
  /** The cycle reached (≥ the target unless a pin changed first). */
  readonly cycle: number;
  /** Pins whose drive changed, in order; the run stops after the instruction that changed them. */
  readonly changes: readonly PinChange[];
};

export type AvrChip = {
  readonly clockHz: number;
  /** Cycles run since reset. */
  readonly cycles: number;
  /** Seconds since reset (cycles / clock): the time `millis()` keeps. */
  readonly time: number;
  readonly pins: readonly ChipPin[];
  /** Present drive of every io pin. */
  modes(): ReadonlyMap<string, PinMode>;
  /**
   * Runs until cycle `target`, or, with `stopOnChange`, until just after an instruction that
   * changed a pin's drive (the circuit must see that edge at its own time).
   */
  runTo(target: number, stopOnChange?: boolean): RunResult;
  /** The voltage the circuit puts on a pin, as the chip reads it (true = high). */
  setInput(pin: string, high: boolean): void;
  /**
   * The board's reset button: the program starts again from the beginning (registers, RAM and
   * peripherals as after reset, every pin an input) while time goes on — the cycle counter keeps
   * counting, as the circuit's clock does.
   */
  reset(): void;
};

export class ChipError extends Error {
  override name = "ChipError";
}

/** Most cycles one `runTo` call may run: 1 s of a 16 MHz chip. Guards the worker against a hang. */
export const MAX_CYCLES_PER_RUN = 16_000_000;

/** Starts an ATmega328P board with `flash` (from `parseIntelHex`) in it. */
export function createAvrChip(board: Board, flash: Uint8Array): AvrChip {
  if (board.mcu.emulator !== "avr8js") {
    throw new ChipError(`${board.name} does not run on the AVR emulator`);
  }
  if (flash.length > board.mcu.flashBytes) throw new ChipError("program larger than the flash");
  const program = new Uint16Array(board.mcu.flashBytes / 2);
  // Little-endian words, as the chip fetches them.
  for (let i = 0; i + 1 < flash.length; i += 2) {
    program[i / 2] = (flash[i] ?? 0xff) | ((flash[i + 1] ?? 0xff) << 8);
  }
  if (flash.length % 2)
    program[(flash.length - 1) / 2] = (flash[flash.length - 1] ?? 0xff) | 0xff00;

  const pins: ChipPin[] = board.pins
    .filter((pin) => pin.kind === "io" && pin.port && pin.port.name in PORT_CONFIGS)
    .map((pin) => ({
      id: pin.id,
      port: pin.port!.name as ChipPin["port"],
      bit: pin.port!.bit,
    }));

  let cpu!: CPU;
  let ports!: Record<ChipPin["port"], AVRIOPort>;
  let dirty = false;
  const last = new Map<string, PinMode>();

  const readModes = (): Map<string, PinMode> => {
    const pullUpsDisabled = (cpu.data[MCUCR] ?? 0) & PUD;
    const out = new Map<string, PinMode>();
    for (const pin of pins) {
      const config = PORT_CONFIGS[pin.port];
      const mask = 1 << pin.bit;
      const ddr = ((cpu.data[config.DDR] ?? 0) & mask) !== 0;
      const port = ((cpu.data[config.PORT] ?? 0) & mask) !== 0;
      out.set(pin.id, pinMode(ddr, port, pullUpsDisabled !== 0));
    }
    return out;
  };

  const powerOn = (cycles = 0) => {
    cpu = new CPU(program, board.mcu.sramBytes);
    // Before the peripherals: they schedule their events from the present cycle.
    cpu.cycles = cycles;
    new AVRTimer(cpu, timer0Config);
    new AVRTimer(cpu, timer1Config);
    new AVRTimer(cpu, timer2Config);
    ports = {
      B: new AVRIOPort(cpu, portBConfig),
      C: new AVRIOPort(cpu, portCConfig),
      D: new AVRIOPort(cpu, portDConfig),
    };
    const mark = () => {
      dirty = true;
    };
    for (const port of Object.values(ports)) port.addListener(mark);
    // PUD changes every pull-up at once.
    cpu.writeHooks[MCUCR] = (value) => {
      cpu.data[MCUCR] = value;
      dirty = true;
      return true;
    };
    last.clear();
    for (const [id, mode] of readModes()) last.set(id, mode);
    dirty = false;
  };
  powerOn();

  const byId = new Map(pins.map((pin) => [pin.id, pin]));

  return {
    clockHz: board.mcu.clockHz,
    get cycles() {
      return cpu.cycles;
    },
    get time() {
      return cpu.cycles / board.mcu.clockHz;
    },
    pins,
    modes: () => new Map(last),
    runTo(target, stopOnChange = false) {
      if (!Number.isFinite(target)) throw new RangeError("target cycle must be finite");
      const limit = cpu.cycles + MAX_CYCLES_PER_RUN;
      const end = Math.min(target, limit);
      const changes: PinChange[] = [];
      while (cpu.cycles < end) {
        avrInstruction(cpu);
        cpu.tick();
        if (!dirty) continue;
        dirty = false;
        for (const [id, mode] of readModes()) {
          if (last.get(id) === mode) continue;
          last.set(id, mode);
          changes.push({ pin: id, mode, cycle: cpu.cycles });
        }
        if (stopOnChange && changes.length) break;
      }
      return { cycle: cpu.cycles, changes };
    },
    setInput(id, high) {
      const pin = byId.get(id);
      if (!pin) throw new ChipError(`no pin "${id}"`);
      ports[pin.port].setPin(pin.bit, high);
    },
    reset() {
      powerOn(cpu.cycles);
    },
  };
}
