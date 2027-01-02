/**
 * The AVR chip runner (ADR 029, ADR 039): one ATmega328P or ATmega2560 (`avr-chips.ts` says what it
 * has) in avr8js — CPU, timers and GPIO ports — driven by its own cycle counter, which is the clock of the whole co-simulation (ADR 028
 * §3). It knows nothing about the circuit: it runs to a cycle and says where a pin's drive changed,
 * so the circuit can catch up exactly there (chip leads, circuit follows).
 *
 * The serial port (USART0, `Serial`, ADR 033): what the program sends is kept with the cycle it was sent at;
 * what the person types is fed in one character at a time at the program's baud rate, as a USB
 * serial adapter does. While the port sends it owns D1 (TX, idle HIGH); while it receives, D0 (RX)
 * is an input whatever the program's pinMode says, as on the real chip.
 *
 * I2C (`avr-twi`) and SPI (avr8js's `AVRSPI`), ADR 037: the program talks to whatever `connectI2c` and
 * `connectSpi` gave it, byte by byte.
 */
import {
  ADCMuxInputType,
  ADCReference,
  AVRADC,
  AVRIOPort,
  AVRSPI,
  AVRUSART,
  CPU,
  PinState,
  avrInstruction,
} from "avr8js";
import { avrChipSpec, type AvrChipSpec, type PortPin } from "./avr-chips";
import { startAvrTimer } from "./avr-timer";
import { EMPTY_BUS, createAvrTwi, type AvrTwi, type I2cBus } from "./avr-twi";
import type { BoardDefinition as Board } from "./board";
import { ATMEGA328P, pinMode, type PinMode } from "./electrical";
import type { SpiBus } from "./spi-wiring";

/** SPCR's bits: SPI on, the lowest bit first, the chip is the master, the clock's rest level. */
const SPE = 0x40;
const DORD = 0x20;
const MSTR = 0x10;
const CPOL = 0x08;

/** MCUCR (data address) and its PUD bit: pull-ups off for every pin. */
const MCUCR = 0x55;
const PUD = 1 << 4;
/** Which pins may interrupt (data addresses): INTn, and the pin-change groups (PCMSKn: their pins). */
const EIMSK = 0x3d;
const PCICR = 0x68;
const PCIFR = 0x3b;
const PCMSK0 = 0x6b;

export type ChipPin = {
  /** Board pin id ("D13"). */
  readonly id: string;
  readonly port: string;
  readonly bit: number;
};

export type ChipBusPins = {
  readonly sda: string;
  readonly scl: string;
  readonly sck: string;
  readonly mosi: string;
};

/** A pin whose drive changed, at the cycle of the instruction that changed it. */
export type PinChange = { readonly pin: string; readonly mode: PinMode; readonly cycle: number };

/** An `analogRead` waiting for the voltage of its pin at this very cycle (ADR 035 §2). */
export type SampleRequest = { readonly pin: string; readonly cycle: number };

/** The voltages a conversion compares, against the board's GND. */
export type AnalogVolts = {
  readonly pin: number;
  /** The board's 5 V rail (AVCC): the DEFAULT reference. */
  readonly supply: number;
  /** The AREF pin: the EXTERNAL reference. */
  readonly aref: number;
};

/** The last conversion of one analog pin (for the Inspector). */
export type AnalogRead = {
  readonly pin: string;
  /** 0–1023, as `analogRead` returns it. */
  readonly value: number;
  readonly volts: number;
  /** The reference it was compared with (V), and which one the program chose. */
  readonly reference: number;
  readonly source: ReferenceSource;
};

/** `analogReference`: DEFAULT (the 5 V supply), EXTERNAL (the AREF pin) or INTERNAL (1.1 V; on the Mega also 2.56 V). */
export type ReferenceSource = "supply" | "aref" | "internal";

/** 10-bit result of `volts` against `reference` (datasheet 24.7: V · 1024 / V_REF, cut off). */
export function adcValue(volts: number, reference: number): number {
  if (!(reference > 0)) return volts > 0 ? 1023 : 0;
  // 0.02 LSB (0.1 mV; a real one is good to ± 2 LSB): a divider at exactly half must not read 511
  // through the model's own 1 GΩ leak on every pin (6 µV on a 10 kΩ potentiometer).
  return Math.min(1023, Math.max(0, Math.floor((volts / reference) * 1024 + 0.02)));
}

const reversed = (byte: number) => {
  let out = 0;
  for (let i = 0; i < 8; i++) out |= ((byte >> i) & 1) << (7 - i);
  return out;
};

/** ADC clocks from the start to the sample (sample-and-hold, datasheet 24.4): first / later. */
const HOLD_CLOCKS = { first: 13.5, later: 1.5 } as const;
const FIRST_CONVERSION_CLOCKS = 25;
const BANDGAP_VOLTS = 1.1;
/** The ATmega2560's second internal reference (`INTERNAL2V56`). */
const INTERNAL_2V56 = 2.56;
/** The chip's own temperature sensor at 25 °C (datasheet 24.8: 314 mV). */
const TEMPERATURE_VOLTS = 0.314;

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

/** Level changes kept between two `takePins` calls; beyond this the rest is not recorded. */
export const MAX_PIN_CHANGES = 32_768;

/** What the pins did since the last `takePins` (ADR 040 §1); pins are numbered as `pins`. */
export type PinRecord = {
  /** Levels at the beginning, "0" or "1" for each pin. */
  readonly start: string;
  readonly pins: readonly number[];
  /** The cycle of each change. */
  readonly cycles: readonly number[];
  /** The cycle from which changes were not recorded, or null. */
  readonly lostFrom: number | null;
};

export type SerialState = {
  /** The baud rate the program set (`Serial.begin`), or null while the port is off. */
  readonly baud: number | null;
  readonly transmitting: boolean;
  readonly receiving: boolean;
  /** The port is the chip's own USB: it has no baud rate that could be wrong. */
  readonly usb?: boolean;
};

export type SerialOutput = {
  readonly bytes: readonly SerialByte[];
  /** Bytes dropped because the studio did not take them in time (the oldest go first). */
  readonly dropped: number;
};

/** The chip of a running board, whatever kind it is: what the co-simulation asks of it. */
export type McuChip = {
  readonly clockHz: number;
  /** Cycles run since reset. */
  readonly cycles: number;
  /** Seconds since reset (cycles / clock): the time `millis()` keeps. */
  readonly time: number;
  readonly pins: readonly ChipPin[];
  /** The board pins of its I2C and SPI ports. */
  readonly bus: ChipBusPins;
  /** Present drive of every io pin. */
  modes(): ReadonlyMap<string, PinMode>;
  /**
   * Runs until cycle `target`, or, with `stopOnChange`, until just after an instruction that
   * changed a pin's drive (the circuit must see that edge at its own time). It also stops where
   * an `analogRead` samples its pin: answer with `sample` before running on (else it reads 0 V);
   * and, with `stopOnChange`, where the program sets which pins interrupt it.
   */
  runTo(target: number, stopOnChange?: boolean): RunResult;
  /** The voltage the circuit puts on a pin, as the chip reads it (true = high). */
  setInput(pin: string, high: boolean): void;
  /**
   * The program is interrupted by its input pins (`attachInterrupt`, pin-change interrupts), so
   * the moment a pin changes matters to it (ADR 036 §3).
   */
  pinInterrupts(): boolean;
  /** The `analogRead` waiting for its voltage, if any. */
  sampling(): SampleRequest | null;
  /** Answers `sampling`: the voltages in the circuit at that moment. */
  sample(volts: AnalogVolts): void;
  /** The last reading of every analog pin the program has read since reset. */
  analogReads(): readonly AnalogRead[];
  /**
   * Analog pins whose level nobody asks for: the program reads them with `analogRead`, or has not
   * read their port digitally at all. A voltage between LOW and HIGH is fine on them.
   */
  analogOnly(): ReadonlySet<string>;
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
  /** The level of every pin over time since the last call, each change at its own cycle. */
  takePins(): PinRecord;
  /**
   * Bytes for the program to read: they arrive one character time apart at its baud rate. Returns
   * how many were taken: none while the program does not receive (no `Serial.begin`), and only
   * up to the input limit.
   */
  writeSerial(bytes: ArrayLike<number>): number;
  /** What the chip's I2C pins are wired to (an empty bus until then). */
  connectI2c(bus: I2cBus): void;
  /** The I2C port (`Wire.begin`), or null while it is off. */
  i2c(): { readonly frequency: number; readonly stuck: boolean } | null;
  /** What the chip's SPI pins, and the pins a sketch may use beside them, are wired to. */
  /**
   * `quiet`: pins wired to nothing but inputs of virtual devices. The bus hears each of their
   * changes; `runTo` does not stop for them and gives them once, at its end (ADR 037 §2).
   */
  connectSpi(bus: SpiBus, quiet?: ReadonlySet<string>): void;
  /** The SPI port as a master (`SPI.begin`), or null while it is off. */
  spi(): { readonly frequency: number } | null;
  /** The level the program gives an output pin at this moment; null while it is an input. */
  driven(pin: string): boolean | null;
  /** The pin's present level: its output's, or what the circuit puts on it (`digitalRead`). */
  level(pin: string): boolean;
  /** The output pins a timer drives now (analogWrite's PWM, tone's square wave), with their wave. */
  timerOutputs(): readonly TimerOutput[];
  /**
   * What the programs of this chip call these numbers, for the Inspector (default: the Arduino's), and
   * the `top` a PWM output has to have to be shown as such a number (without one, each is).
   */
  readonly words?: { readonly read: string; readonly write: string; readonly writeTop?: number };
  /** What the program asked of the chip in vain, in words ("GPIO 4 has no PWM…"). */
  problems?(): readonly { readonly key: string; readonly message: string }[];
  /** Pins the program asked for something they do not have: an output driver, a pull resistor. */
  refused?(): ReadonlyMap<string, "output" | "pull">;
  /** Pins the program has set up (`pinMode`), when the chip knows. */
  inUse?(): readonly string[];
  /** Why the processor has stopped for good (until a reset); null or absent while it runs. */
  fault?(): string | null;
};

/**
 * A pin a timer drives (ADR 034 §4): PWM from `analogWrite` or a square wave from `tone`, as the
 * timer's registers set it. `duty` is the share of each period the pin is HIGH, as emulated.
 */
export type TimerOutput = {
  readonly pin: string;
  readonly kind: "pwm" | "toggle";
  readonly frequency: number;
  readonly duty: number;
  /** The compare value (`analogWrite`'s 0–255 for the Arduino set-up). */
  readonly value: number;
  /** What the timer counts to: 255 for `analogWrite`. */
  readonly top: number;
};

/** A timer channel a board brings out: its pin, timer and compare unit. */
type TimerChannel = {
  readonly pin: string;
  readonly timer: string;
  readonly unit: "A" | "B" | "C";
};
/** Each unit's COM bits in TCCRnA. */
const COM_SHIFT = { A: 6, B: 4, C: 2 } as const;

/** The board's PWM pins, by timer and compare unit. */
function timerChannels(board: Board): TimerChannel[] {
  const place = (c: TimerChannel) => `${c.timer}${c.unit}`;
  return board.pins
    .flatMap((pin) =>
      pin.pwm
        ? [{ pin: pin.id, timer: pin.pwm.timer, unit: pin.pwm.channel as TimerChannel["unit"] }]
        : [],
    )
    .sort((a, b) => place(a).localeCompare(place(b)));
}

/**
 * What the timers drive now, from their registers (datasheet §14–17): waveform mode, TOP,
 * prescaler and compare value. Fast PWM: HIGH for OCR / (TOP + 1) (as avr8js runs it, ADR 034 §2);
 * phase-correct: OCR / TOP; inverted output: 1 − that; toggle on match (tone): 50 %.
 */
function timerOutputs(
  data: Uint8Array,
  clockHz: number,
  outputPins: ReadonlySet<string>,
  timers: AvrChipSpec["timers"],
  channels: readonly TimerChannel[],
) {
  const word = (low: number) => (data[low] ?? 0) | ((data[low + 1] ?? 0) << 8);
  const out: TimerOutput[] = [];
  for (const { pin, timer, unit } of channels) {
    const regs = timers[timer];
    if (!regs || !outputPins.has(pin)) continue;
    const a = data[regs.TCCRA] ?? 0;
    const b = data[regs.TCCRB] ?? 0;
    const com = (a >> COM_SHIFT[unit]) & 3;
    const prescale = regs.dividers[(b & 7) as keyof typeof regs.dividers];
    if (com === 0 || prescale === 0) continue;
    const sixteen = regs.bits === 16;
    const register = unit === "A" ? regs.OCRA : unit === "B" ? regs.OCRB : regs.OCRC;
    const ocr = sixteen ? word(register) : (data[register] ?? 0);
    const toggle = (cycles: number, top: number) =>
      out.push({
        pin,
        kind: "toggle",
        frequency: clockHz / prescale / (2 * cycles),
        duty: 0.5,
        value: ocr,
        top,
      });
    let top: number;
    let fast: boolean;
    if (sixteen) {
      const wgm = (a & 3) | ((b >> 1) & 0b1100);
      const tops: Record<number, number> = {
        1: 0xff,
        2: 0x1ff,
        3: 0x3ff,
        5: 0xff,
        6: 0x1ff,
        7: 0x3ff,
      };
      top =
        tops[wgm] ??
        (wgm === 8 || wgm === 10 || wgm === 14 || wgm === 12 ? word(regs.ICR) : word(regs.OCRA));
      fast = wgm === 5 || wgm === 6 || wgm === 7 || wgm === 14 || wgm === 15;
      if (wgm === 4 || wgm === 12) {
        // CTC: only a toggle makes a wave.
        if (com === 1) toggle(top + 1, top);
        continue;
      }
      if (wgm === 0) continue;
    } else {
      const wgm = (a & 3) | ((b >> 1) & 0b100);
      top = wgm >= 5 ? (data[regs.OCRA] ?? 0) : 0xff;
      fast = wgm === 3 || wgm === 7;
      if (wgm === 2) {
        if (com === 1) toggle(top + 1, top);
        continue;
      }
      if (wgm === 0) continue;
    }
    if (com === 1) {
      // Toggle in a PWM mode: only OCnA with TOP = OCRnA (WGM 7 / 15 fast, 5 / 9 phase-correct).
      if (unit === "A") toggle(fast ? top + 1 : 2 * top, top);
      continue;
    }
    const share = Math.min(1, Math.max(0, fast ? ocr / (top + 1) : top === 0 ? 0 : ocr / top));
    out.push({
      pin,
      kind: "pwm",
      frequency: clockHz / prescale / (fast ? top + 1 : 2 * top),
      duty: com === 3 ? 1 - share : share,
      value: ocr,
      top,
    });
  }
  return out;
}

/**
 * avr8js 0.21.1 runs CBI (a pin LOW, among others) in one cycle; the chip takes two, as for SBI
 * (datasheet, instruction set summary). Only CBI and SBI write with a mask of one bit.
 */
class ExactCpu extends CPU {
  override writeData(address: number, value: number, mask = 0xff): void {
    super.writeData(address, value, mask);
    if (mask !== 0xff && (value & mask) === 0) this.cycles++;
  }
}

export class ChipError extends Error {
  override name = "ChipError";
}

/** Most cycles one `runTo` call may run: 1 s of a 16 MHz chip. Guards the worker against a hang. */
export const MAX_CYCLES_PER_RUN = 16_000_000;

export type AvrChip = McuChip;

/** Starts a board's chip with `flash` (from `parseIntelHex`) in it. */
export function createAvrChip(board: Board, flash: Uint8Array): AvrChip {
  if (board.mcu.emulator !== "avr8js") {
    throw new ChipError(`${board.name} does not run on the AVR emulator`);
  }
  const spec = avrChipSpec(board.mcu.part);
  if (!spec) throw new ChipError(`no emulation of the ${board.mcu.part}`);
  if (flash.length > board.mcu.flashBytes) throw new ChipError("program larger than the flash");
  const program = new Uint16Array(board.mcu.flashBytes / 2);
  // Little-endian words, as the chip fetches them.
  for (let i = 0; i + 1 < flash.length; i += 2) {
    program[i / 2] = (flash[i] ?? 0xff) | ((flash[i + 1] ?? 0xff) << 8);
  }
  if (flash.length % 2)
    program[(flash.length - 1) / 2] = (flash[flash.length - 1] ?? 0xff) | 0xff00;

  const pins: ChipPin[] = board.pins
    .filter((pin) => pin.kind === "io" && pin.port && pin.port.name in spec.ports)
    .map((pin) => ({
      id: pin.id,
      port: pin.port!.name,
      bit: pin.port!.bit,
    }));
  const portOf = (name: string) => spec.ports[name]!;
  /** The board's name for a pin of the chip; "" when the board does not bring it out. */
  const boardPin = ({ port, bit }: PortPin) =>
    pins.find((pin) => pin.port === port && pin.bit === bit)?.id ?? "";
  const SDA_PIN = boardPin(spec.i2c.sda);
  const SCL_PIN = boardPin(spec.i2c.scl);
  const SCK_PIN = boardPin(spec.spi.sck);
  const MOSI_PIN = boardPin(spec.spi.mosi);
  const MISO_PIN = boardPin(spec.spi.miso);
  const serialPins = spec.usarts.map(({ rx, tx }) => ({
    rx,
    rxId: boardPin(rx),
    txId: boardPin(tx),
  }));
  const spiConfig = spec.spi.config;
  const misoPort = portOf(spec.spi.miso.port);
  const channels = timerChannels(board);
  const pcmsk = spec.pinChange.map((_, group) => PCMSK0 + group);

  let cpu!: CPU;
  let ports!: Record<string, AVRIOPort>;
  let usart!: AVRUSART;
  /** All of them; the first is `usart`. What the others send goes nowhere yet (ADR 039 §4). */
  let usarts!: AVRUSART[];
  let adc!: AVRADC;
  let twi!: AvrTwi;
  let i2cBus: I2cBus = EMPTY_BUS;
  let spi!: AVRSPI;
  let spiBus: SpiBus | null = null;
  let quietPins: ReadonlySet<string> = new Set();
  const spiMaster = () => ((cpu.data[spiConfig.SPCR] ?? 0) & (SPE | MSTR)) === (SPE | MSTR);
  /** The conversion between its start and its sample: what to do with the voltages. */
  let request: (SampleRequest & { take: (volts: AnalogVolts) => void }) | null = null;
  const reads = new Map<string, AnalogRead>();
  /** Ports with analog pins that the program has read digitally. */
  const portsRead = new Set<string>();
  const analogPins = new Map(
    board.pins.flatMap((pin) => (pin.adc ? [[pin.adc.channel, pin.id] as const] : [])),
  );
  const analogPorts = new Map(
    pins.flatMap((pin) =>
      [...analogPins.values()].includes(pin.id) ? [[pin.id, pin.port] as const] : [],
    ),
  );
  let output: SerialByte[] = [];
  let dropped = 0;
  const input: number[] = [];
  /** Feeds the next waiting byte when the receiver is free (paced by the USART itself). */
  const feed = () => {
    if (input.length === 0 || usart.rxBusy || !usart.rxEnable) return;
    if (usart.writeByte(input[0]!)) input.shift();
  };
  let dirty = false;
  /** The program has just set which pins interrupt it: the circuit must look at them from now on. */
  let interruptsSet = false;
  const last = new Map<string, PinMode>();

  // ─── Recorder (ADR 040 §1): a pin's level is its output's, or what the circuit puts on it. ───
  const pinNumber = new Map(pins.map((pin, i) => [pin.id, i]));
  const inputs = pins.map(() => false);
  const levels = pins.map(() => false);
  let recorded: { pins: number[]; cycles: number[]; start: string; lostFrom: number | null } = {
    pins: [],
    cycles: [],
    start: "0".repeat(pins.length),
    lostFrom: null,
  };
  /** Pin `i` may have changed: its mode, or the voltage on it. */
  const record = (i: number, mode: PinMode | undefined) => {
    const level =
      mode === "output-high" || mode === "output-low" ? mode === "output-high" : inputs[i]!;
    if (levels[i] === level) return;
    levels[i] = level;
    if (recorded.pins.length >= MAX_PIN_CHANGES) {
      recorded.lostFrom ??= cpu.cycles;
      return;
    }
    recorded.pins.push(i);
    recorded.cycles.push(cpu.cycles);
  };

  const readModes = (): Map<string, PinMode> => {
    const pullUpsDisabled = (cpu.data[MCUCR] ?? 0) & PUD;
    const out = new Map<string, PinMode>();
    for (const pin of pins) {
      const config = portOf(pin.port);
      const mask = 1 << pin.bit;
      const ddr = ((cpu.data[config.DDR] ?? 0) & mask) !== 0;
      // An output follows its timer's compare unit while one drives it (analogWrite sets COMnx,
      // ADR 034), not PORT: the port's own output value has the override in it.
      const port = ddr
        ? ports[pin.port]!.pinState(pin.bit) === PinState.High
        : ((cpu.data[config.PORT] ?? 0) & mask) !== 0;
      out.set(pin.id, pinMode(ddr, port, pullUpsDisabled !== 0));
    }
    // The serial port takes over its pins (datasheet 20.3, 20.6): TX drives the line, idle HIGH;
    // RX is an input, its pull-up still set by its PORT bit.
    usarts.forEach(({ txEnable, rxEnable }, i) => {
      const { rx, rxId, txId } = serialPins[i]!;
      if (txEnable && out.has(txId)) out.set(txId, "output-high");
      if (rxEnable && out.has(rxId)) {
        const pull = ((cpu.data[portOf(rx.port).PORT] ?? 0) & (1 << rx.bit)) !== 0;
        out.set(rxId, pinMode(false, pull, pullUpsDisabled !== 0));
      }
    });
    // I2C takes over its pins (datasheet 21.4): they only ever pull LOW, for bits the circuit does
    // not follow (ADR 037 §2), so at rest they are inputs, with their pull-ups if PORT says so.
    if (twi.enabled) {
      for (const [id, { port, bit }] of [
        [SDA_PIN, spec.i2c.sda],
        [SCL_PIN, spec.i2c.scl],
      ] as const) {
        const pull = ((cpu.data[portOf(port).PORT] ?? 0) & (1 << bit)) !== 0;
        if (out.has(id)) out.set(id, pinMode(false, pull, pullUpsDisabled !== 0));
      }
    }
    // SPI takes over its pins (datasheet 19.3): MISO is an input; SCK and MOSI, where the program
    // made them outputs, are at rest: the bits are too fast for the circuit (ADR 037 §2).
    if (spiMaster()) {
      const high = ((cpu.data[spiConfig.SPCR] ?? 0) & CPOL) !== 0;
      const isOutput = (id: string) => out.get(id)?.startsWith("output") ?? false;
      if (isOutput(SCK_PIN)) out.set(SCK_PIN, high ? "output-high" : "output-low");
      if (isOutput(MOSI_PIN)) out.set(MOSI_PIN, "output-low");
      if (isOutput(MISO_PIN)) out.set(MISO_PIN, "input");
    }
    return out;
  };

  const powerOn = (cycles = 0) => {
    cpu = new ExactCpu(program, board.mcu.sramBytes + spec.extraRegisterBytes);
    // Before the peripherals: they schedule their events from the present cycle.
    cpu.cycles = cycles;
    for (const config of Object.values(spec.timers)) startAvrTimer(cpu, config);
    ports = Object.fromEntries(
      Object.entries(spec.ports).map(([name, config]) => [name, new AVRIOPort(cpu, config)]),
    );
    usarts = spec.usarts.map(({ config }) => new AVRUSART(cpu, config, board.mcu.clockHz));
    usart = usarts[0]!;
    if (twi?.enabled) i2cBus.stop(); // a reset in the middle of a message
    // Stops the run, so the circuit shows the lines' level before the first START.
    twi = createAvrTwi(
      cpu,
      board.mcu.clockHz,
      () => i2cBus,
      () => {
        dirty = interruptsSet = true;
      },
      spec.i2c.interrupt,
    );
    spi = new AVRSPI(cpu, spiConfig, board.mcu.clockHz);
    spi.onByte = (value) => {
      if (!spi.isMaster) return; // a slave waits for clocks nobody gives
      cpu.addClockEvent(() => {
        const lsbFirst = ((cpu.data[spiConfig.SPCR] ?? 0) & DORD) !== 0;
        spiBus?.transfer(lsbFirst ? reversed(value) : value);
        // Nothing answers on MISO: eight times its level.
        spi.completeTransfer((cpu.data[misoPort.PIN] ?? 0) & (1 << spec.spi.miso.bit) ? 0xff : 0);
      }, spi.transferCycles);
    };
    const setSpi = cpu.writeHooks[spiConfig.SPCR];
    cpu.writeHooks[spiConfig.SPCR] = (value, oldValue, address, mask) => {
      dirty = true;
      return setSpi?.(value, oldValue, address, mask) ?? false;
    };
    portsRead.clear();
    for (const name of new Set(analogPorts.values())) {
      cpu.readHooks[portOf(name).PIN] = (address) => {
        portsRead.add(name); // digitalRead(A0…)
        return cpu.data[address] ?? 0;
      };
    }
    adc = new AVRADC(cpu, spec.adc);
    request = null;
    reads.clear();
    // A conversion (ADR 035 §1): the pin is sampled 1.5 ADC clocks after the start (13.5 for the
    // first one), the result is ready after 13 (25), as on the chip.
    adc.onADCRead = (input) => {
      const clocks = adc.sampleCycles / adc.prescaler;
      const hold = clocks === FIRST_CONVERSION_CLOCKS ? HOLD_CLOCKS.first : HOLD_CLOCKS.later;
      const type = adc.referenceVoltageType;
      let result = 0;
      const convert = (volts: number, { supply, aref }: Omit<AnalogVolts, "pin">) => {
        const reference =
          type === ADCReference.Internal1V1
            ? BANDGAP_VOLTS
            : type === ADCReference.Internal2V56
              ? INTERNAL_2V56
              : type === ADCReference.AREF
                ? aref
                : supply;
        result = adcValue(volts, reference);
        return reference;
      };
      const pin =
        input.type === ADCMuxInputType.SingleEnded ? analogPins.get(input.channel) : undefined;
      const inside =
        input.type === ADCMuxInputType.Constant
          ? input.voltage
          : input.type === ADCMuxInputType.Temperature
            ? TEMPERATURE_VOLTS
            : 0; // a channel this board has no pin for
      cpu.addClockEvent(() => {
        // The inside sources need the reference too: any analog pin's sample brings it.
        const asked = pin ?? analogPins.get(0) ?? "";
        request = {
          pin: asked,
          cycle: cpu.cycles,
          take: (volts) => {
            const reference = convert(pin === undefined ? inside : volts.pin, volts);
            if (pin !== undefined) {
              const source =
                type === ADCReference.Internal1V1 || type === ADCReference.Internal2V56
                  ? "internal"
                  : type === ADCReference.AREF
                    ? "aref"
                    : "supply";
              reads.set(pin, { pin, value: result, volts: volts.pin, reference, source });
            }
          },
        };
        dirty = true; // leaves the instruction loop, like a pin change
      }, hold * adc.prescaler);
      cpu.addClockEvent(() => adc.completeADCRead(result), adc.sampleCycles);
    };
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
    // Enabling TX / RX changes what the port's pins do.
    for (const port of usarts) {
      port.onConfigurationChange = () => {
        dirty = true;
        if (port === usart) feed();
      };
    }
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
    const enableInts = cpu.writeHooks[EIMSK];
    cpu.writeHooks[EIMSK] = (value, oldValue, address, mask) => {
      dirty = interruptsSet = true;
      return enableInts?.(value, oldValue, address, mask) ?? false;
    };
    // avr8js takes a write to a pin mask (PCMSKn) for one to the enable bits (PCICR), and does not
    // see PCICR itself: a change could interrupt while switched off, or a waiting one get lost
    // (ADR 036 §3). As on the chip (datasheet 13.2): the mask only picks pins, PCICR enables.
    for (const register of pcmsk) {
      cpu.writeHooks[register] = (value) => {
        dirty = interruptsSet = true;
        cpu.data[register] = value;
        return true;
      };
    }
    cpu.writeHooks[PCICR] = (value) => {
      dirty = interruptsSet = true;
      cpu.data[PCICR] = value;
      for (const [group, address] of spec.pinChange.entries()) {
        cpu.updateInterruptEnable(
          {
            address,
            flagRegister: PCIFR,
            flagMask: 1 << group,
            enableRegister: PCICR,
            enableMask: 1 << group,
          },
          value,
        );
      }
      return true;
    };
    interruptsSet = false;
    last.clear();
    // The circuit hands the levels of the inputs again.
    inputs.fill(false);
    for (const [id, mode] of readModes()) {
      last.set(id, mode);
      record(pinNumber.get(id)!, mode);
    }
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
    bus: { sda: SDA_PIN, scl: SCL_PIN, sck: SCK_PIN, mosi: MOSI_PIN },
    modes: () => new Map(last),
    runTo(target, stopOnChange = false) {
      if (!Number.isFinite(target)) throw new RangeError("target cycle must be finite");
      const limit = cpu.cycles + MAX_CYCLES_PER_RUN;
      const end = Math.min(target, limit);
      const changes: PinChange[] = [];
      const quiet = new Map<string, PinChange>();
      if (request) this.sample({ pin: 0, supply: ATMEGA328P.vcc, aref: 0 }); // nobody answered
      while (cpu.cycles < end) {
        avrInstruction(cpu);
        cpu.tick();
        if (!dirty) continue;
        dirty = false;
        const now: PinChange[] = [];
        for (const [id, mode] of readModes()) {
          if (last.get(id) === mode) continue;
          last.set(id, mode);
          record(pinNumber.get(id)!, mode);
          now.push({ pin: id, mode, cycle: cpu.cycles });
        }
        for (const change of now) {
          const { pin, mode } = change;
          if (mode === "output-high" || mode === "output-low")
            spiBus?.edge(pin, mode === "output-high");
          if (quietPins.has(pin)) quiet.set(pin, change);
          else changes.push(change);
        }
        const watch = interruptsSet;
        interruptsSet = false;
        if (request || (stopOnChange && (changes.length || watch))) break;
      }
      return { cycle: cpu.cycles, changes: [...changes, ...quiet.values()] };
    },
    setInput(id, high) {
      const pin = byId.get(id);
      if (!pin) throw new ChipError(`no pin "${id}"`);
      ports[pin.port]!.setPin(pin.bit, high);
      const i = pinNumber.get(id)!;
      inputs[i] = high;
      record(i, last.get(id));
    },
    pinInterrupts: () =>
      ((cpu.data[EIMSK] ?? 0) & spec.externalInterrupts) !== 0 ||
      pcmsk.some(
        (register, group) =>
          ((cpu.data[PCICR] ?? 0) & (1 << group)) !== 0 && (cpu.data[register] ?? 0) !== 0,
      ),
    sampling: () => (request ? { pin: request.pin, cycle: request.cycle } : null),
    sample(volts) {
      const waiting = request;
      request = null;
      waiting?.take(volts);
    },
    analogReads: () => [...reads.values()],
    analogOnly: () =>
      new Set(
        [...analogPins.values()].filter(
          (pin) =>
            (!portsRead.has(analogPorts.get(pin) ?? "") || reads.has(pin)) &&
            !(twi.enabled && (pin === SDA_PIN || pin === SCL_PIN)),
        ),
      ),
    reset() {
      powerOn(cpu.cycles);
    },
    serial: () => ({
      baud: usart.txEnable || usart.rxEnable ? usart.baudRate : null,
      transmitting: usart.txEnable,
      receiving: usart.rxEnable,
    }),
    connectI2c(bus) {
      i2cBus = bus;
    },
    i2c: () => (twi.enabled ? { frequency: twi.frequency, stuck: twi.stuck } : null),
    connectSpi(bus, quiet = new Set()) {
      spiBus = bus;
      quietPins = quiet;
    },
    spi: () => (spiMaster() ? { frequency: spi.spiFrequency } : null),
    driven(id) {
      const mode = last.get(id);
      return mode === "output-high" ? true : mode === "output-low" ? false : null;
    },
    level: (id) => levels[pinNumber.get(id) ?? -1] ?? false,
    takeSerial() {
      const taken = { bytes: output, dropped };
      output = [];
      dropped = 0;
      return taken;
    },
    takePins() {
      const taken = recorded;
      const start = levels.map((level) => (level ? "1" : "0")).join("");
      recorded = { pins: [], cycles: [], start, lostFrom: null };
      return taken;
    },
    timerOutputs() {
      const outputs = new Set<string>();
      for (const [id, mode] of last)
        if (mode === "output-low" || mode === "output-high") outputs.add(id);
      return timerOutputs(cpu.data, board.mcu.clockHz, outputs, spec.timers, channels);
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
