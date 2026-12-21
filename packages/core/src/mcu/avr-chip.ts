/**
 * The AVR chip runner (ADR 029): one ATmega328P in avr8js — CPU, the three timers and the GPIO
 * ports — driven by its own cycle counter, which is the clock of the whole co-simulation (ADR 028
 * §3). It knows nothing about the circuit: it runs to a cycle and says where a pin's drive changed,
 * so the circuit can catch up exactly there (chip leads, circuit follows).
 *
 * The serial port (USART0, ADR 033): what the program sends is kept with the cycle it was sent at;
 * what the person types is fed in one character at a time at the program's baud rate, as a USB
 * serial adapter does. While the port sends it owns D1 (TX, idle HIGH); while it receives, D0 (RX)
 * is an input whatever the program's pinMode says, as on the real chip.
 */
import {
  AVRIOPort,
  AVRTimer,
  AVRUSART,
  CPU,
  PinState,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from "avr8js";
import type { BoardDefinition as Board } from "./board";
import { pinMode, type PinMode } from "./electrical";

/** USART0's pins on the ATmega328P (PD0 = RXD, PD1 = TXD), as the Uno names them. */
const RX_PIN = "D0";
const TX_PIN = "D1";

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

/** A byte the program sent, at the cycle it was written to the serial port. */
export type SerialByte = { readonly byte: number; readonly cycle: number };

/** Bytes kept for the studio between two `takeSerial` calls; older ones are dropped beyond this. */
export const MAX_SERIAL_OUTPUT = 65_536;
/** Bytes waiting to be sent to the program; more are refused (a person types far less). */
export const MAX_SERIAL_INPUT = 4_096;

export type SerialState = {
  /** The baud rate the program set (`Serial.begin`), or null while the port is off. */
  readonly baud: number | null;
  readonly transmitting: boolean;
  readonly receiving: boolean;
};

export type SerialOutput = {
  readonly bytes: readonly SerialByte[];
  /** Bytes dropped because the studio did not take them in time (the oldest go first). */
  readonly dropped: number;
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
  /** The serial port as the program has set it up. */
  serial(): SerialState;
  /** What the program sent since the last call. */
  takeSerial(): SerialOutput;
  /**
   * Bytes for the program to read: they arrive one character time apart at its baud rate. Returns
   * how many were taken: none while the program does not receive (no `Serial.begin`), and only
   * up to the input limit.
   */
  writeSerial(bytes: ArrayLike<number>): number;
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
  let usart!: AVRUSART;
  let output: SerialByte[] = [];
  let dropped = 0;
  const input: number[] = [];
  /** Feeds the next waiting byte when the receiver is free (paced by the USART itself). */
  const feed = () => {
    if (input.length === 0 || usart.rxBusy || !usart.rxEnable) return;
    if (usart.writeByte(input[0]!)) input.shift();
  };
  let dirty = false;
  const last = new Map<string, PinMode>();

  const readModes = (): Map<string, PinMode> => {
    const pullUpsDisabled = (cpu.data[MCUCR] ?? 0) & PUD;
    const out = new Map<string, PinMode>();
    for (const pin of pins) {
      const config = PORT_CONFIGS[pin.port];
      const mask = 1 << pin.bit;
      const ddr = ((cpu.data[config.DDR] ?? 0) & mask) !== 0;
      // An output follows its timer's compare unit while one drives it (analogWrite sets COMnx,
      // ADR 034), not PORT: the port's own output value has the override in it.
      const port = ddr
        ? ports[pin.port].pinState(pin.bit) === PinState.High
        : ((cpu.data[config.PORT] ?? 0) & mask) !== 0;
      out.set(pin.id, pinMode(ddr, port, pullUpsDisabled !== 0));
    }
    // The serial port takes over its pins (datasheet 20.3, 20.6): TX drives the line, idle HIGH;
    // RX is an input, its pull-up still set by PORTD0.
    if (usart.txEnable && out.has(TX_PIN)) out.set(TX_PIN, "output-high");
    if (usart.rxEnable && out.has(RX_PIN)) {
      const pull = ((cpu.data[portDConfig.PORT] ?? 0) & 1) !== 0;
      out.set(RX_PIN, pinMode(false, pull, pullUpsDisabled !== 0));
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
    usart = new AVRUSART(cpu, usart0Config, board.mcu.clockHz);
    usart.onByteTransmit = (byte) => {
      if (!usart.txEnable) return; // a write to UDR with the transmitter off sends nothing
      output.push({ byte, cycle: cpu.cycles });
      if (output.length > MAX_SERIAL_OUTPUT) {
        const extra = output.length - MAX_SERIAL_OUTPUT;
        output.splice(0, extra);
        dropped += extra;
      }
    };
    usart.onRxComplete = feed;
    // Enabling TX / RX changes what D0 and D1 do.
    usart.onConfigurationChange = () => {
      dirty = true;
      feed();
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
    // A reset clears what was on the way, both ways (the adapter's buffers are not the chip's,
    // but bytes sent to a program that is starting again are lost on a real board too).
    input.length = 0;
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
    serial: () => ({
      baud: usart.txEnable || usart.rxEnable ? usart.baudRate : null,
      transmitting: usart.txEnable,
      receiving: usart.rxEnable,
    }),
    takeSerial() {
      const taken = { bytes: output, dropped };
      output = [];
      dropped = 0;
      return taken;
    },
    writeSerial(bytes) {
      if (!usart.rxEnable) return 0;
      const room = Math.max(0, MAX_SERIAL_INPUT - input.length);
      const n = Math.min(room, bytes.length);
      for (let i = 0; i < n; i++) input.push((bytes[i] ?? 0) & 0xff);
      feed();
      return n;
    },
  };
}
