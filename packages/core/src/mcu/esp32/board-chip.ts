/**
 * The virtual ESP32 as the chip of a board in a circuit (ADR 045): `Esp32Chip` behind the interface every
 * board's chip has (`McuChip`). Its time is exact to one branch of the sketch, so it is counted in ticks of
 * 25 ns. A pin that changes stops the sketch there until the circuit has followed.
 */
import type { BoardDefinition } from "../board";
import {
  ChipError,
  MAX_PIN_CHANGES,
  MAX_SERIAL_OUTPUT,
  type ChipPin,
  type McuChip,
  type PinChange,
  type SerialByte,
} from "../avr-chip";
import type { PinMode } from "../electrical";
import { BRANCH_US, Esp32Chip } from "./esp32-chip";

const TICKS_PER_US = 1 / BRANCH_US;
const TICK_HZ = TICKS_PER_US * 1e6;

/** Starts the board's chip with a compiled sketch (a WebAssembly module). Throws a `ChipError` if it is none. */
export function createEsp32BoardChip(board: BoardDefinition, program: Uint8Array): McuChip {
  if (board.mcu.emulator !== "esp32-wasm") {
    throw new ChipError(`${board.name} does not run on the virtual ESP32`);
  }
  const pins: ChipPin[] = board.pins.flatMap((pin) =>
    pin.kind === "io" && pin.port ? [{ id: pin.id, port: pin.port.name, bit: pin.port.bit }] : [],
  );
  const byId = new Map(pins.map((pin, i) => [pin.id, i]));
  const byBit = new Map(pins.map((pin, i) => [pin.bit, i]));
  const modes = new Map<string, PinMode>(pins.map(({ id }) => [id, "input"]));
  const inputs = pins.map(() => false);
  const levels = pins.map(() => false);

  let changes: PinChange[] = [];
  let stop = false;
  /** Why the sketch has ended, until the next reset. */
  let fault: string | null = null;
  /** Bytes the sketch has sent, each with the time at which it has left the port. */
  let output: SerialByte[] = [];
  let dropped = 0;
  const nothing = () => ({
    pins: [] as number[],
    cycles: [] as number[],
    start: levels.map((level) => (level ? "1" : "0")).join(""),
    lostFrom: null as number | null,
  });
  let recorded = nothing();

  const ticks = (us: number) => Math.round(us * TICKS_PER_US);
  const record = (i: number, cycle: number) => {
    const mode = modes.get(pins[i]!.id)!;
    const level = mode.startsWith("output") ? mode === "output-high" : inputs[i]!;
    if (levels[i] === level) return;
    levels[i] = level;
    if (recorded.pins.length >= MAX_PIN_CHANGES) {
      recorded.lostFrom ??= cycle;
      return;
    }
    recorded.pins.push(i);
    recorded.cycles.push(cycle);
  };

  const chip = new Esp32Chip(program, {
    onSerial(bytes, firstUs, byteUs) {
      bytes.forEach((byte, i) => output.push({ byte, cycle: ticks(firstUs + i * byteUs) }));
      if (output.length > MAX_SERIAL_OUTPUT) {
        dropped += output.length - MAX_SERIAL_OUTPUT;
        output = output.slice(-MAX_SERIAL_OUTPUT);
      }
    },
    onMode(bit, mode, timeUs) {
      const i = byBit.get(bit);
      if (i === undefined) return false; // a pin the board does not bring out
      const { id } = pins[i]!;
      const cycle = ticks(timeUs);
      modes.set(id, mode);
      changes.push({ pin: id, mode, cycle });
      record(i, cycle);
      return stop;
    },
  });
  // Until the circuit says otherwise every pin is LOW, as for the other chips.
  const hearInputs = () => pins.forEach(({ bit }, i) => chip.setInput(bit, inputs[i] ? 1 : 0));
  hearInputs();

  const now = () => ticks(chip.timeUs);

  return {
    clockHz: TICK_HZ,
    get cycles() {
      return now();
    },
    get time() {
      return chip.timeUs / 1e6;
    },
    pins,
    // Its I2C and SPI ports come later (docs/esp32-api.md).
    bus: { sda: "", scl: "", sck: "", mosi: "" },
    modes: () => modes,
    runTo(target, stopOnChange = false) {
      if (!Number.isFinite(target)) throw new RangeError("target cycle must be finite");
      const until = target / TICKS_PER_US;
      changes = [];
      stop = stopOnChange;
      if (fault === null) {
        try {
          chip.runUntil(until);
        } catch (error) {
          if (!(error instanceof ChipError)) throw error;
          fault = error.message;
        }
      }
      if (fault !== null) chip.idleUntil(until);
      return { cycle: now(), changes };
    },
    setInput(id, high) {
      const i = byId.get(id);
      if (i === undefined) throw new ChipError(`no pin "${id}"`);
      inputs[i] = high;
      chip.setInput(pins[i]!.bit, high ? 1 : 0);
      record(i, now());
    },
    pinInterrupts: () => false,
    sampling: () => null,
    sample() {},
    analogReads: () => [],
    // A pin the sketch has not set up belongs to nobody: no level on it is wrong.
    analogOnly: () => new Set(pins.filter(({ bit }) => !chip.inUse(bit)).map(({ id }) => id)),
    reset() {
      fault = null;
      inputs.fill(false);
      chip.restart();
      hearInputs();
    },
    serial: () => {
      const { baud } = chip;
      return { baud, transmitting: baud !== null, receiving: baud !== null };
    },
    takeSerial() {
      // What is still in the port's buffer has not been sent yet.
      const until = now();
      const waiting = output.findIndex(({ cycle }) => cycle > until);
      const bytes = waiting < 0 ? output : output.slice(0, waiting);
      output = waiting < 0 ? [] : output.slice(waiting);
      const lost = dropped;
      dropped = 0;
      return { bytes, dropped: lost };
    },
    takePins() {
      const taken = recorded;
      recorded = nothing();
      return taken;
    },
    writeSerial: (bytes) => chip.sendSerial(Uint8Array.from(bytes)),
    connectI2c() {},
    i2c: () => null,
    connectSpi() {},
    spi: () => null,
    driven(id) {
      const mode = modes.get(id);
      return mode === "output-high" ? true : mode === "output-low" ? false : null;
    },
    level: (id) => levels[byId.get(id) ?? -1] ?? false,
    words: { read: "analogRead", write: "PWM value" },
    timerOutputs: () =>
      chip.pwmOutputs().flatMap(({ pin, tone, ...wave }) => {
        const i = byBit.get(pin);
        if (i === undefined) return [];
        return [{ pin: pins[i]!.id, kind: tone ? ("toggle" as const) : ("pwm" as const), ...wave }];
      }),
    problems: () => chip.pwmProblems,
    refused: () =>
      new Map(
        pins.flatMap(({ id, bit }) => {
          const what = chip.refusedOf(bit);
          return what ? [[id, what] as const] : [];
        }),
      ),
    inUse: () => pins.filter(({ bit }) => chip.inUse(bit)).map(({ id }) => id),
    fault: () => fault,
  };
}
