/**
 * The RP2040 of a Raspberry Pi Pico, running firmware from its flash (ADR 041): rp2040js's chip with our
 * own boot ROM (`bootrom.ts`), clock (`clock.ts`) and instruction fast path (`thumb.ts`), behind the
 * interface every board's chip has (`McuChip`). Time is counted in ticks of 125 MHz.
 *
 * Its serial port is the USB one: the studio is the computer at the other end of the cable, plugged
 * in all the time, and MicroPython's prompt is on it.
 */
import { GPIOPinState, RP2040, USBCDC, type GPIOPin } from "rp2040js";
import type { BoardDefinition } from "../board";
import {
  ChipError,
  MAX_PIN_CHANGES,
  MAX_SERIAL_INPUT,
  MAX_SERIAL_OUTPUT,
  type AnalogRead,
  type AnalogVolts,
  type ChipPin,
  type McuChip,
  type PinChange,
  type PinRecord,
  type SampleRequest,
  type SerialByte,
} from "../avr-chip";
import type { PinMode } from "../electrical";
import { LockupError, installBootRom } from "./bootrom";
import { CycleClock, TICK_HZ } from "./clock";
import { createThumbRunner, type ThumbRunner } from "./thumb";

const FLASH_START = 0x10000000;
/** Half a second of chip time. Guards the worker against a hang. */
const MAX_TICKS_PER_RUN = TICK_HZ / 2;
/** VBUS is there: the board hangs on its USB cable. */
const VBUS_SENSE = 24;
const TEMPERATURE_CHANNEL = 4;
/** The chip's own sensor at 27 °C (datasheet 4.9.5). */
const TEMPERATURE_VOLTS = 0.706;
/** A conversion takes 96 clocks of 48 MHz (datasheet 4.9.2). */
const CONVERSION_NANOS = 2000;
const WATCHDOG = 0x40058;

const MODES: Readonly<Record<GPIOPinState, PinMode>> = {
  [GPIOPinState.Low]: "output-low",
  [GPIOPinState.High]: "output-high",
  [GPIOPinState.Input]: "input",
  [GPIOPinState.InputPullUp]: "input-pullup",
  [GPIOPinState.InputPullDown]: "input-pulldown",
  // Both pulls at once hold the last level (datasheet 2.19.4.1); too weak to matter in a circuit.
  [GPIOPinState.InputBusKeeper]: "input",
};

const QUIET = { debug() {}, info() {}, warn() {}, error() {} };

/** 12-bit result of `volts` against `reference`; the hundredths as for the Uno (`adcValue`). */
export function picoAdcValue(volts: number, reference: number): number {
  if (!(reference > 0)) return volts > 0 ? 4095 : 0;
  return Math.min(4095, Math.max(0, Math.floor((volts / reference) * 4096 + 0.02)));
}

/** Starts a Pico with `flash` (from its start; the rest is erased). */
export function createPicoChip(
  board: BoardDefinition,
  pieces: readonly { readonly offset: number; readonly data: Uint8Array }[],
): McuChip {
  if (board.mcu.emulator !== "rp2040js") {
    throw new ChipError(`${board.name} does not run on the RP2040 emulator`);
  }
  const pins: ChipPin[] = board.pins.flatMap((pin) =>
    pin.kind === "io" && pin.port ? [{ id: pin.id, port: pin.port.name, bit: pin.port.bit }] : [],
  );
  const byId = new Map(pins.map((pin, i) => [pin.id, i]));
  const analogPins = new Map(
    board.pins.flatMap((pin) => (pin.adc ? [[pin.adc.channel, pin.id] as const] : [])),
  );

  let mcu!: RP2040;
  let clock!: CycleClock;
  let run!: ThumbRunner;
  let cdc!: USBCDC;
  let connected = false;
  /** Ticks the board had lived when this chip was powered on. */
  let born = 0;
  let restart = false;
  /** Why the processor stands still until the next reset, or null. */
  let fault: string | null = null;

  /** Pins that changed since they were last looked at. */
  let dirty = false;
  let request: (SampleRequest & { take: (volts: AnalogVolts) => void }) | null = null;
  const reads = new Map<string, AnalogRead>();
  const last = new Map<string, PinMode>();

  let output: SerialByte[] = [];
  let dropped = 0;
  const input: number[] = [];

  const inputs = pins.map(() => false);
  const levels = pins.map(() => false);
  let recorded: { pins: number[]; cycles: number[]; start: string; lostFrom: number | null } = {
    pins: [],
    cycles: [],
    start: "0".repeat(pins.length),
    lostFrom: null,
  };

  /** Ticks since the board was first powered. In 4096ths: other clock rates must not leave a rest. */
  const now = () => born + Math.round(clock.ticks * 4096) / 4096;
  const gpio = (i: number): GPIOPin => mcu.gpio[pins[i]!.bit]!;

  const record = (i: number, mode: PinMode | undefined) => {
    const level =
      mode === "output-high" || mode === "output-low" ? mode === "output-high" : inputs[i]!;
    if (levels[i] === level) return;
    levels[i] = level;
    if (recorded.pins.length >= MAX_PIN_CHANGES) {
      recorded.lostFrom ??= now();
      return;
    }
    recorded.pins.push(i);
    recorded.cycles.push(now());
  };

  const powerOn = (ticks: number) => {
    const files = mcu?.flash;
    born = ticks;
    restart = false;
    fault = null;
    clock = new CycleClock();
    mcu = new RP2040(clock);
    mcu.logger = QUIET;
    clock.attach(mcu.core);
    installBootRom(mcu);
    // What the program has saved in the flash is still there after a reset.
    if (files) mcu.flash.set(files);
    else for (const { offset, data } of pieces) mcu.flash.set(data, offset);
    mcu.addClockListener((hz) => clock.setRate(hz));
    run = createThumbRunner(mcu);

    connected = false;
    cdc = new USBCDC(mcu.usbCtrl);
    cdc.onDeviceConnected = () => {
      connected = true;
    };
    cdc.onSerialData = (bytes) => {
      const cycle = now();
      for (const byte of bytes) output.push({ byte, cycle });
      if (output.length > MAX_SERIAL_OUTPUT) {
        const extra = output.length - MAX_SERIAL_OUTPUT;
        output.splice(0, extra);
        dropped += extra;
      }
    };
    input.length = 0;

    const watchdog = mcu.peripherals[WATCHDOG] as unknown as { onWatchdogTrigger: () => void };
    watchdog.onWatchdogTrigger = () => {
      restart = true; // machine.reset(), or a watchdog nobody fed
    };

    request = null;
    reads.clear();
    mcu.adc.onADCRead = (channel) => {
      let result = 0;
      const finish = clock.createAlarm(() => mcu.adc.completeADCRead(result, false));
      finish.schedule(CONVERSION_NANOS);
      const pin = analogPins.get(channel);
      const asked = pin ?? analogPins.values().next().value;
      if (asked === undefined) return;
      request = {
        pin: asked,
        cycle: now(),
        take: ({ pin: volts, aref }) => {
          const inside = channel === TEMPERATURE_CHANNEL ? TEMPERATURE_VOLTS : 0;
          result = picoAdcValue(pin === undefined ? inside : volts, aref);
          if (pin !== undefined)
            reads.set(pin, { pin, value: result, volts, reference: aref, source: "supply" });
        },
      };
    };

    for (const pin of mcu.gpio) {
      pin.addListener(() => {
        dirty = true;
      });
    }
    mcu.gpio[VBUS_SENSE]!.setInputValue(true);
    inputs.fill(false);
    pins.forEach((pin, i) => {
      const mode = MODES[gpio(i).value];
      last.set(pin.id, mode);
      record(i, mode);
    });
    dirty = false;
    // The boot ROM's own part: it finds the program in the flash and starts its first 256 bytes
    // (which set up the flash chip and go on to the program at 0x100).
    mcu.core.PC = FLASH_START;
    mcu.core.LR = 0;
  };
  powerOn(0);

  /** The computer sends what was typed, as fast as the board takes it. */
  const feed = () => {
    if (!connected) return;
    while (input.length > 0 && !cdc.txFIFO.full) cdc.sendSerialByte(input.shift()!);
  };

  const collect = (changes: PinChange[]) => {
    dirty = false;
    pins.forEach((pin, i) => {
      const mode = MODES[gpio(i).value];
      if (last.get(pin.id) === mode) return;
      last.set(pin.id, mode);
      record(i, mode);
      changes.push({ pin: pin.id, mode, cycle: now() });
    });
  };
  const attention = () =>
    mcu.core.interruptsUpdated || clock.changed || dirty || request !== null || restart;

  return {
    clockHz: TICK_HZ,
    get cycles() {
      return now();
    },
    get time() {
      return now() / TICK_HZ;
    },
    pins,
    // Its I2C and SPI ports reach no virtual device yet (ADR 041 §6).
    bus: { sda: "", scl: "", sck: "", mosi: "" },
    modes: () => new Map(last),
    runTo(target, stopOnChange = false) {
      if (!Number.isFinite(target)) throw new RangeError("target cycle must be finite");
      const end = Math.min(target, now() + MAX_TICKS_PER_RUN);
      const changes: PinChange[] = [];
      if (request) this.sample({ pin: 0, supply: board.logicVolts, aref: 0 }); // nobody answered
      feed();
      // In whole cycles, so that a rounding error cannot leave the last one out for ever.
      while (mcu.core.cycles < clock.cycleAt(end - born)) {
        const { core } = mcu;
        clock.ring();
        while (core.interruptsUpdated) {
          if (core.checkForInterrupts()) core.waiting = false;
        }
        const until = Math.min(clock.cycleAt(end - born), clock.nextAlarm());
        clock.changed = false;
        if (core.waiting || fault !== null) core.cycles = Math.max(core.cycles, until);
        else if (!dirty && !request) {
          try {
            run(until, attention);
          } catch (error) {
            if (!(error instanceof LockupError)) throw error;
            fault = error.message;
          }
        }
        if (restart) {
          powerOn(now());
          collect(changes);
          // Every pin is an input again; the circuit must see it.
          dirty = false;
          changes.push(...pins.map(({ id }) => ({ pin: id, mode: last.get(id)!, cycle: now() })));
        }
        if (dirty) collect(changes);
        if (request || (stopOnChange && changes.length > 0)) break;
      }
      return { cycle: now(), changes };
    },
    setInput(id, high) {
      const i = byId.get(id);
      if (i === undefined) throw new ChipError(`no pin "${id}"`);
      inputs[i] = high;
      gpio(i).setInputValue(high);
      record(i, last.get(id));
    },
    pinInterrupts: () => pins.some((_, i) => gpio(i).irqEnableMask !== 0),
    sampling: () => (request ? { pin: request.pin, cycle: request.cycle } : null),
    sample(volts) {
      const waiting = request;
      request = null;
      waiting?.take(volts);
    },
    analogReads: () => [...reads.values()],
    // A pin made for the ADC has its digital input switched off (datasheet 4.9.1).
    analogOnly: () =>
      new Set(
        [...analogPins.values()].filter((id) => reads.has(id) || !gpio(byId.get(id)!).inputEnable),
      ),
    reset() {
      powerOn(now());
    },
    // USB has no baud rate: both ends always understand each other.
    serial: () => ({
      baud: connected ? 115_200 : null,
      transmitting: connected,
      receiving: connected,
      usb: true,
    }),
    takeSerial() {
      const taken = { bytes: output, dropped };
      output = [];
      dropped = 0;
      return taken;
    },
    takePins(): PinRecord {
      const taken = recorded;
      const start = levels.map((level) => (level ? "1" : "0")).join("");
      recorded = { pins: [], cycles: [], start, lostFrom: null };
      return taken;
    },
    writeSerial(bytes) {
      const n = Math.min(Math.max(0, MAX_SERIAL_INPUT - input.length), bytes.length);
      for (let i = 0; i < n; i++) input.push((bytes[i] ?? 0) & 0xff);
      return n;
    },
    connectI2c() {},
    i2c: () => null,
    connectSpi() {},
    spi: () => null,
    driven(id) {
      const mode = last.get(id);
      return mode === "output-high" ? true : mode === "output-low" ? false : null;
    },
    level: (id) => levels[byId.get(id) ?? -1] ?? false,
    timerOutputs: () => [],
    fault: () => fault,
  };
}
