/**
 * The RP2040 of a Raspberry Pi Pico, running a program from its flash (ADR 041, 042): rp2040js's chip with our
 * own boot ROM (`bootrom.ts`), clock (`clock.ts`) and instruction fast path (`thumb.ts`), behind the
 * interface every board's chip has (`McuChip`). Time is counted in ticks of 125 MHz.
 *
 * Its serial port is the USB one: the studio is the computer at the other end of the cable, plugged
 * in all the time. MicroPython's prompt is on it, and an Arduino sketch's `Serial`.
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
  type TimerOutput,
} from "../avr-chip";
import type { PinMode } from "../electrical";
import { LockupError, installBootRom } from "./bootrom";
import { CycleClock, TICK_HZ } from "./clock";
import { runPioInChipTime } from "./pio";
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
/** A pin's PWM function, and the bits of a slice's control register (datasheet 4.5.3). */
const FUNCTION_PWM = 4;
/** After a reset a pin is connected to nothing (datasheet 2.19.2). */
const FUNCTION_NONE = 31;
const PWM_ENABLED = 1 << 0;
const PWM_PHASE_CORRECT = 1 << 1;
const PWM_INVERT_A = 1 << 2;
const PWM_INVERT_B = 1 << 3;
const WATCHDOG = 0x40058;
/** The chip's name and revision (datasheet 2.19.6.1). rp2040js is a B1; Picos have had the B2 since 2021. */
const SYSTEM_INFO = 0x40000;
const CHIP_ID = 0x0;
const CHIP_B2 = 0x20002927;
/** The USB port's frame register, and the interrupt a new frame raises (datasheet 4.1.4). */
const SOF_RD = 0x48;
const DEV_SOF = 1 << 17;
const FRAME_NANOS = 1e6;
/** A real computer resets a new device for 10 ms; ours is ready before the program prints. */
const USB_RESET_NANOS = 20_000;
/** The mailbox between the two cores: status and what the other core sent (datasheet 2.3.1.4). */
const FIFO_STATUS = 0x50;
const FIFO_WRITE = 0x54;
const FIFO_READ = 0x58;
const FIFO_VALID = 1 << 0;
const FIFO_READY = 1 << 1;
/** The power-on state machine: its bit that holds the second core in reset (datasheet 2.13). */
const POWER_ON_STATES = 0x40010;
const FORCE_OFF = 0x4;
const CORE_1 = 1 << 16;
/** A pin's raw interrupt state while its level is low (datasheet 2.19.6.1, INTR0). */
const PIN_LOW = 1 << 0;

/** What rp2040js keeps to itself of the USB port, and `usbHeartbeat` needs. */
type UsbPort = {
  intRaw: number;
  readonly intEnable: number;
  readonly resetAlarm: { schedule(nanos: number): void };
  checkInterrupts(): void;
  readUint32(offset: number): number;
  onUSBEnabled?: () => void;
};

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

/**
 * 12-bit result of `volts` against `reference`. The 0.05 steps (40 µV; the real converter is good to
 * several steps) make up for the model's own 1 GΩ leaks, as for the Uno (`adcValue`): a divider at exactly
 * half reads 2048 also with a meter on it.
 */
export function picoAdcValue(volts: number, reference: number): number {
  if (!(reference > 0)) return volts > 0 ? 4095 : 0;
  return Math.min(4095, Math.max(0, Math.floor((volts / reference) * 4096 + 0.05)));
}

/**
 * The beat a computer sends on USB, once a millisecond: MicroPython counts 16 of them after the
 * terminal opened, then sends what it has printed until then. rp2040js sends none to a device.
 */
function usbHeartbeat(mcu: RP2040, clock: CycleClock): void {
  const usb = mcu.usbCtrl as unknown as UsbPort;
  const read = usb.readUint32.bind(usb);
  usb.readUint32 = (offset) => {
    const value = read(offset);
    if (offset === SOF_RD) {
      usb.intRaw &= ~DEV_SOF; // reading the frame's number is the answer to it
      usb.checkInterrupts();
    }
    return value;
  };
  const beat = clock.createAlarm(() => {
    if (usb.intEnable & DEV_SOF) {
      usb.intRaw |= DEV_SOF;
      usb.checkInterrupts();
    }
    beat.schedule(FRAME_NANOS);
  });
  beat.schedule(FRAME_NANOS);
}

/**
 * The second core never runs a program here (rp2040js has one core), but MicroPython resets it at every
 * soft reboot and waits for the 0 its boot ROM sends when it is back (datasheet 2.8.2).
 */
function idleSecondCore(mcu: RP2040): void {
  let hello = false;
  const read = mcu.sio.readUint32.bind(mcu.sio);
  mcu.sio.readUint32 = (offset) => {
    if (offset === FIFO_STATUS) return FIFO_READY | (hello ? FIFO_VALID : 0);
    if (offset !== FIFO_READ) return read(offset);
    hello = false;
    return 0;
  };
  const send = mcu.sio.writeUint32.bind(mcu.sio);
  mcu.sio.writeUint32 = (offset, value) => {
    // Nobody is there to read the mailbox, and nothing in it can overflow.
    if (offset !== FIFO_STATUS && offset !== FIFO_WRITE) send(offset, value);
  };
  const power = mcu.peripherals[POWER_ON_STATES]!;
  const write = power.writeUint32.bind(power);
  power.writeUint32 = (offset, value) => {
    const off = () => (power.readUint32(FORCE_OFF) & CORE_1) !== 0;
    const was = off();
    write(offset, value);
    if (was && !off()) hello = true;
  };
}

/** Without this a program works round a USB fault of the old revision, by way of GP15. */
function presentRevision(mcu: RP2040): void {
  const info = mcu.peripherals[SYSTEM_INFO]!;
  const read = info.readUint32.bind(info);
  info.readUint32 = (offset) => (offset === CHIP_ID ? CHIP_B2 : read(offset));
}

/**
 * A pin's interrupt sees an edge only where its level changes (datasheet 2.19.3). rp2040js notes one each
 * time the level is written, the same or not: `attachInterrupt` counted a press nobody made.
 */
function realEdges(mcu: RP2040): void {
  for (const pin of mcu.gpio) {
    let level = false;
    pin.irqStatus = PIN_LOW;
    const set = pin.setInputValue.bind(pin);
    pin.setInputValue = (value) => {
      const next = value && pin.inputEnable;
      if (next === level) (pin as unknown as { rawInputValue: boolean }).rawInputValue = value;
      else {
        level = next;
        set(value);
      }
    };
  }
}

/** How each language says a pin's numbers: `read_u16` stretches the 12 bits over 16, `analogRead` gives 10. */
const LANGUAGES = {
  python: {
    words: { read: "read_u16", write: "duty_u16", writeTop: 65_535 },
    read: (value: number) => (value << 4) | (value >> 8),
  },
  arduino: {
    words: { read: "analogRead", write: "analogWrite", writeTop: 255 },
    read: (value: number) => value >> 2,
  },
} as const;

/** Starts a Pico with `pieces` in its flash (the rest is erased): a program written in `language`. */
export function createPicoChip(
  board: BoardDefinition,
  pieces: readonly { readonly offset: number; readonly data: Uint8Array }[],
  language: keyof typeof LANGUAGES = "python",
): McuChip {
  const { words, read: asRead } = LANGUAGES[language];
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

  /**
   * The computer's end of the USB cable. MicroPython drops off the bus at every soft reboot and comes
   * back as a new device, so each time the port is switched on it is greeted from the beginning.
   */
  const plugIn = () => {
    connected = false;
    cdc = new USBCDC(mcu.usbCtrl);
    const usb = mcu.usbCtrl as unknown as UsbPort;
    usb.onUSBEnabled = () => {
      plugIn();
      usb.resetAlarm.schedule(USB_RESET_NANOS);
    };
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
    runPioInChipTime(mcu, clock);
    run = createThumbRunner(mcu);

    presentRevision(mcu);
    realEdges(mcu);
    usbHeartbeat(mcu, clock);
    idleSecondCore(mcu);
    plugIn();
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
            reads.set(pin, {
              pin,
              value: asRead(result),
              volts,
              reference: aref,
              source: "supply",
            });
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

  /**
   * The input side of a pin sees its own output too (datasheet 2.19.1): `led.value()` gives what the
   * program set. Back as an input, it reads what the circuit gave last.
   */
  const hearOutput = (i: number, mode: PinMode) =>
    gpio(i).setInputValue(mode.startsWith("output") ? mode === "output-high" : inputs[i]!);

  const collect = (changes: PinChange[]) => {
    dirty = false;
    pins.forEach((pin, i) => {
      const mode = MODES[gpio(i).value];
      if (last.get(pin.id) === mode) return;
      last.set(pin.id, mode);
      hearOutput(i, mode);
      record(i, mode);
      changes.push({ pin: pin.id, mode, cycle: now() });
    });
  };
  /** The pins the PWM slices drive now, from their registers (datasheet 4.5.2). */
  const pwmOutputs = (): TimerOutput[] =>
    pins.flatMap(({ id, bit }, i) => {
      const slice = mcu.pwm.channels[(bit >> 1) & 7]!;
      if (gpio(i).functionSelect !== FUNCTION_PWM || !(slice.csr & PWM_ENABLED)) return [];
      if (!last.get(id)?.startsWith("output")) return [];
      const second = (bit & 1) !== 0;
      const divider = ((slice.div >> 4) & 0xff || 256) + (slice.div & 15) / 16;
      const steps = slice.top + 1;
      const compare = second ? slice.cc >>> 16 : slice.cc & 0xffff;
      const share = Math.min(1, compare / steps);
      const inverted = (slice.csr & (second ? PWM_INVERT_B : PWM_INVERT_A)) !== 0;
      const duty = inverted ? 1 - share : share;
      return [
        {
          pin: id,
          kind: "pwm" as const,
          frequency: mcu.clkSys / divider / steps / (slice.csr & PWM_PHASE_CORRECT ? 2 : 1),
          duty,
          value: Math.round(duty * words.writeTop),
          top: words.writeTop,
        },
      ];
    });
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
    // Its I2C and SPI ports reach no virtual device yet (ADR 041 §9).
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
        // A pin that an alarm changed (PWM) is noted now, before a sleeping chip jumps to the next one.
        if (dirty) collect(changes);
        if (request || (stopOnChange && changes.length > 0)) break;
        while (core.interruptsUpdated) {
          if (core.checkForInterrupts()) core.waiting = false;
        }
        const until = Math.min(clock.cycleAt(end - born), clock.nextAlarm());
        clock.changed = false;
        if (core.waiting || fault !== null) core.cycles = Math.max(core.cycles, until);
        else {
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
      if (!last.get(id)?.startsWith("output")) gpio(i).setInputValue(high);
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
    // A pin made for the ADC has its digital input switched off (datasheet 4.9.1), and one the
    // program has not set up yet belongs to nobody.
    analogOnly: () =>
      new Set(
        [...analogPins.values()].filter((id) => {
          const pin = gpio(byId.get(id)!);
          return reads.has(id) || !pin.inputEnable || pin.functionSelect === FUNCTION_NONE;
        }),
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
    timerOutputs: pwmOutputs,
    words,
    fault: () => fault,
  };
}
