/**
 * The virtual ESP32 (ADR 045): runs a sketch that was compiled to WebAssembly against our own core, in
 * simulated time and without promises, so that a circuit can follow it step by step.
 *
 * - Waiting (`delay`) is exact. Computing costs 25 ns at each branch of the sketch: an estimate, so the
 *   simulation is right about functions, not about cycles.
 * - The sketch gets a budget of branches. When it is used up, or when it waits, Asyncify saves its
 *   local variables and it returns to us; later it goes on at the same place.
 */
import { ChipError, MAX_SERIAL_INPUT } from "../avr-chip";
import type { PinMode } from "../electrical";
import { Ledc, type PwmOutput, type PwmProblem } from "./ledc";
import { loadEsp32Module, type HostFunction } from "./module";
import { wasm, type WasmGlobal, type WasmMemory, type WasmModule } from "./wasm";

/** About 6 cycles of 240 MHz. */
export const BRANCH_US = 0.025;
/** 2.5 ms of computing at most before the sketch gives control back. */
export const MAX_BUDGET = 100_000;
/** What the serial port takes before the sketch has to wait (the chip's own buffer). */
const SERIAL_BUFFER = 128;
const MIN_BAUD = 300;
const MAX_BAUD = 5_000_000;
/** What the chip keeps of the received bytes until the sketch reads them; more are lost, as on the real one. */
const RECEIVE_BUFFER = 256;
/** From the reset to setup(): about what the real boot program takes. */
const RESTART_US = 300_000;

export const ESP32_PINS = 40;
/** The bits of pinMode(): INPUT 1, OUTPUT 3, pull-up 4, pull-down 8, open drain 16. */
const MODE_INPUT = 1;
const MODE_OUTPUT = 2;
const MODE_PULL_UP = 4;
const MODE_PULL_DOWN = 8;
const MODE_OPEN_DRAIN = 16;
/** GPIO 34 to 39 have neither an output driver nor pull resistors. */
const FIRST_INPUT_ONLY = 34;
/** The serial port's own pins, which `Serial.begin` takes. */
const PIN_TX = 1;
const PIN_RX = 3;

/** The states of Asyncify. */
const NORMAL = 0;
const UNWINDING = 1;
const REWINDING = 2;

type Exports = {
  readonly memory: WasmMemory;
  readonly rs_budget: WasmGlobal;
  readonly rs_saved: WasmGlobal;
  rs_run(): void;
  rs_saved_size(): number;
  asyncify_start_unwind(at: number): void;
  asyncify_stop_unwind(): void;
  asyncify_start_rewind(at: number): void;
  asyncify_stop_rewind(): void;
  asyncify_get_state(): number;
};

export type Esp32Options = {
  /**
   * Text the sketch sends, as it enters the serial port. The bytes are the listener's own copy; the first has
   * left the port at `firstUs`, each other one `byteUs` later.
   */
  readonly onSerial?: (bytes: Uint8Array, firstUs: number, byteUs: number) => void;
  /** An output pin changed its level: 0, 1, or null when the pin drives nothing any more. */
  readonly onPin?: (pin: number, level: 0 | 1 | null, timeUs: number) => void;
  /**
   * A pin does something else to the circuit than before (its level, or its pull resistor). With `true` as the
   * answer the sketch stops right after it, so that the circuit can follow before the sketch goes on.
   */
  readonly onMode?: (pin: number, mode: PinMode, timeUs: number) => boolean;
};

type Pin = {
  mode: number;
  /** What digitalWrite() wrote last. */
  latch: 0 | 1;
  /** What the pin drives now. */
  driven: 0 | 1 | null;
  /** The level from outside; null when nothing is connected. */
  input: 0 | 1 | null;
  /** What the circuit sees of it. */
  seen: PinMode;
  /** A PWM channel has the pin: digitalWrite() does nothing to it. */
  pwm: boolean;
  /** What pinMode() asked of an input-only pin in vain. */
  refused: "output" | "pull" | null;
};

/** Thrown through the sketch to end it; the chip starts it anew. */
class Restart extends Error {}

export class Esp32Chip {
  private readonly module: WasmModule;
  private program!: Exports;
  private saved = 0;
  private budgetAt = 0;
  private readonly onSerial: NonNullable<Esp32Options["onSerial"]>;
  private readonly onPin: NonNullable<Esp32Options["onPin"]>;
  private readonly onMode: NonNullable<Esp32Options["onMode"]>;
  private readonly pins: Pin[] = Array.from({ length: ESP32_PINS }, () => ({
    mode: 0,
    latch: 0,
    driven: null,
    input: null,
    seen: "input",
    pwm: false,
    refused: null,
  }));
  private readonly pwm = new Ledc(
    (pin) => this.drive(pin),
    (pin) => this.letGo(pin),
  );
  /** Bytes on their way to the sketch, and when each has arrived. */
  private incoming: { readonly byte: number; readonly at: number }[] = [];
  private received: number[] = [];
  /** When this start of the program began: its millis() count from here. */
  private bootAt = 0;
  /** Simulated time at the last moment the sketch started or stopped, in µs. */
  private now = 0;
  private granted = 0;
  private running = false;
  /** Whoever listens to the pins wants to look first. */
  private halted = false;
  private started = false;
  /** When the sketch goes on. */
  private wakeAt = 0;
  private waitFor = 0;
  private byteUs = 0;
  /** When the last byte has left the serial port. */
  private serialFreeAt = 0;
  private failure: ChipError | null = null;

  constructor(bytes: Uint8Array, options: Esp32Options = {}) {
    this.onSerial = options.onSerial ?? (() => {});
    this.onPin = options.onPin ?? (() => {});
    this.onMode = options.onMode ?? (() => false);
    this.module = loadEsp32Module(bytes);
    this.boot();
  }

  /** Loads the program into fresh memory, as after a reset. */
  private boot(): void {
    const host: Record<HostFunction, (...args: number[]) => unknown> = {
      wait: (us = 0) => this.wait(us),
      micros: () => this.timeUs - this.bootAt,
      restart: () => {
        throw new Restart();
      },
      stack_overflow: () => {
        throw new ChipError(
          "The sketch crashed: its stack is full (a function that calls itself without end, or a very large local array). A real ESP32 would restart.",
        );
      },
      serial_begin: (baud = 0) => this.serialBegin(baud),
      serial_write: (at = 0, length = 0) => this.serialWrite(at, length),
      serial_unsent: () => Math.max(0, this.serialFreeAt - this.timeUs),
      serial_available: () => this.receive().length,
      serial_read: (take = 0) => (take ? this.receive().shift() : this.receive()[0]) ?? -1,
      pin_mode: (pin = 0, mode = 0) => this.pinMode(pin, mode),
      pin_write: (pin = 0, level = 0) => this.pinWrite(pin, level),
      pin_read: (pin = 0) => this.pinRead(pin),
      ledc_attach: (pin = 0, frequency = 0, bits = 0, channel = -1) =>
        this.pwmAttach(pin >>> 0, frequency >>> 0, bits >>> 0, channel < 0 ? null : channel),
      ledc_detach: (pin = 0) => this.pwm.detach(pin),
      ledc_write: (pin = 0, duty = 0) =>
        this.soon(this.pwm.write(pin >>> 0, duty >>> 0, this.timeUs)),
      ledc_write_channel: (channel = 0, duty = 0) =>
        this.soon(this.pwm.writeChannel(channel, duty >>> 0, this.timeUs)),
      ledc_read: (pin = 0) => this.pwm.read(pin),
      ledc_frequency: (pin = 0) => this.pwm.frequency(pin),
      ledc_bits: (pin = 0) => this.pwm.bits(pin),
      ledc_change: (pin = 0, frequency = 0, bits = 0) =>
        this.soon(this.pwm.change(pin, frequency >>> 0, bits >>> 0, this.timeUs)),
      ledc_invert: (pin = 0, on = 0) => this.pwm.invert(pin, on !== 0),
      ledc_fade: (pin = 0, from = 0, to = 0, ms = 0) =>
        this.soon(this.pwm.fade(pin, from >>> 0, to >>> 0, ms >>> 0, this.timeUs)),
      tone: (pin = 0, frequency = 0, ms = 0) => this.tone(pin >>> 0, frequency >>> 0, ms >>> 0),
      no_tone: (pin = 0) => this.pwm.noTone(pin),
    };
    const { exports } = new (wasm().Instance)(this.module, { robosim: host });
    this.program = exports as unknown as Exports;
    const saved = Number(this.program.rs_saved.value);
    const size = this.program.rs_saved_size();
    this.saved = saved;
    this.budgetAt = Number(this.program.rs_budget.value);
    this.bytes(this.budgetAt, 4);
    this.bytes(saved, size);
    if (size < 1024 || saved % 4 !== 0 || this.budgetAt % 4 !== 0) {
      throw new ChipError("The compiled ESP32 program is damaged. Compile it again.");
    }
    // Asyncify's own record: where it writes next, and where its room ends.
    new Uint32Array(this.program.memory.buffer, saved, 2).set([saved + 8, saved + size]);
  }

  /** The reset button (EN), or ESP.restart(): every pin lets go, and the program starts after the boot program. */
  restart(): void {
    this.failure = null;
    this.started = false;
    this.byteUs = 0;
    this.incoming = [];
    this.received = [];
    this.pwm.reset();
    this.pins.forEach((pin, number) => {
      pin.pwm = false;
      pin.mode = 0;
      pin.latch = 0;
      pin.refused = null;
      this.drive(number);
    });
    this.boot();
    this.bootAt = this.now + RESTART_US;
    this.wakeAt = this.bootAt;
  }

  /** Sends bytes to the sketch's Serial; they arrive one after the other at its baud rate. Gives how many it took. */
  sendSerial(bytes: Uint8Array): number {
    if (this.byteUs === 0) return 0; // nobody listens before begin()
    let at = Math.max(this.now, this.incoming.at(-1)?.at ?? 0);
    const taken = bytes.subarray(0, Math.max(0, MAX_SERIAL_INPUT - this.incoming.length));
    for (const byte of taken) {
      at += this.byteUs;
      this.incoming.push({ byte, at });
    }
    return taken.length;
  }

  /** Connects a pin to a level from outside, or to nothing (null). */
  setInput(pin: number, level: 0 | 1 | null): void {
    const state = this.pins[pin];
    if (state) state.input = level;
  }

  /** What the pin does to the circuit now. */
  modeOf(pin: number): PinMode {
    return this.pins[pin]?.seen ?? "input";
  }

  /** The sketch has set the pin up (pinMode): before, its level means nothing to anybody. */
  inUse(pin: number): boolean {
    return (this.pins[pin]?.mode ?? 0) !== 0;
  }

  /** What pinMode() asked of a pin that only reads (GPIO 34 to 39): an output driver, or a pull resistor. */
  refusedOf(pin: number): "output" | "pull" | null {
    return this.pins[pin]?.refused ?? null;
  }

  /** What the PWM channels drive now, and what the sketch asked of them in vain. */
  pwmOutputs(): readonly PwmOutput[] {
    return this.pwm.outputs();
  }
  get pwmProblems(): readonly PwmProblem[] {
    return this.pwm.problems;
  }

  /** The serial port's speed; null while it is off. */
  get baud(): number | null {
    return this.byteUs === 0 ? null : Math.round(1e7 / this.byteUs);
  }

  /** Microseconds since the start, also while the sketch computes. */
  get timeUs(): number {
    return this.running ? this.now + this.usedUs() : this.now;
  }

  /**
   * Runs the sketch until this time, or until `onMode` asks to stop. Overshoots by one branch at most; a waiting sketch costs nothing.
   * Throws a `ChipError` when the sketch crashes, and again at every later call.
   */
  runUntil(us: number): void {
    if (this.failure) throw this.failure;
    this.halted = false;
    while (this.now < us) {
      // The sketch runs, or waits, up to the next edge of a PWM channel.
      const until = Math.min(us, Math.max(this.now, this.pwm.next));
      if (this.wakeAt >= until) this.now = until;
      else {
        this.now = Math.max(this.now, this.wakeAt);
        this.resume(until - this.now);
      }
      this.pwm.advance(this.now);
      if (this.halted) {
        this.halted = false;
        return;
      }
    }
  }

  /** Time goes on, and the sketch does nothing: it has crashed. */
  idleUntil(us: number): void {
    this.now = Math.max(this.now, us);
  }

  private resume(us: number): void {
    const { program } = this;
    this.granted = Math.min(MAX_BUDGET, Math.max(1, Math.ceil(us / BRANCH_US)));
    this.budget = this.granted;
    this.waitFor = 0;
    this.running = true;
    try {
      if (this.started) program.asyncify_start_rewind(this.saved);
      this.started = true;
      program.rs_run();
      if (program.asyncify_get_state() !== UNWINDING) {
        throw new ChipError("The sketch ended by itself, which an ESP32 program never does.");
      }
      program.asyncify_stop_unwind();
      this.now = this.timeUs;
      this.wakeAt = this.now + this.waitFor;
    } catch (error) {
      this.now = this.timeUs;
      this.running = false;
      if (error instanceof Restart) {
        this.restart();
        return;
      }
      this.failure = crash(error);
      throw this.failure;
    } finally {
      this.running = false;
    }
  }

  private get budget(): number {
    return new DataView(this.program.memory.buffer).getInt32(this.budgetAt, true);
  }

  private set budget(value: number) {
    new DataView(this.program.memory.buffer).setInt32(this.budgetAt, value, true);
  }

  /** The sketch could write a wrong number into its own budget: time must never run backwards. */
  private usedUs(): number {
    const used = this.granted - this.budget;
    return Math.min(2 * MAX_BUDGET, Math.max(0, used)) * BRANCH_US;
  }

  private wait(us: number): void {
    const { program } = this;
    if (program.asyncify_get_state() === REWINDING) {
      program.asyncify_stop_rewind(); // back at the place where it waited
      return;
    }
    if (program.asyncify_get_state() !== NORMAL) return;
    this.waitFor = us > 0 ? Math.min(us, 2 ** 32 * 1000) : 0;
    program.asyncify_start_unwind(this.saved);
  }

  private serialBegin(baud: number): void {
    if (baud === 0) {
      this.byteUs = 0;
      this.incoming = [];
      this.received = [];
      return;
    }
    const rate = Math.min(MAX_BAUD, Math.max(MIN_BAUD, baud >>> 0));
    this.byteUs = 1e7 / rate; // a start bit, 8 bits, a stop bit
    this.pins[PIN_TX]!.latch = 1; // the line rests HIGH
    this.pinMode(PIN_TX, MODE_INPUT | MODE_OUTPUT);
    this.pinMode(PIN_RX, MODE_INPUT | MODE_PULL_UP);
  }

  /** Takes the bytes; the answer is how long the sketch has to wait until they fit into the buffer. */
  private serialWrite(at: number, length: number): number {
    if (length >>> 0 > SERIAL_BUFFER) {
      throw new ChipError("The compiled ESP32 program is damaged. Compile it again."); // our core sends less
    }
    const bytes = this.bytes(at >>> 0, length >>> 0);
    if (this.byteUs === 0) return 0; // before begin() the real port is silent, too
    const now = this.timeUs;
    const begin = Math.max(this.serialFreeAt, now);
    this.onSerial(bytes.slice(), begin + this.byteUs, this.byteUs);
    this.serialFreeAt = begin + length * this.byteUs;
    return Math.max(0, this.serialFreeAt - now - SERIAL_BUFFER * this.byteUs);
  }

  /** The bytes that have arrived and were not read yet. */
  private receive(): number[] {
    const now = this.timeUs;
    let count = 0;
    while (count < this.incoming.length && this.incoming[count]!.at <= now) count++;
    for (const { byte } of this.incoming.splice(0, count)) {
      if (this.received.length < RECEIVE_BUFFER) this.received.push(byte);
    }
    return this.received;
  }

  /** A PWM channel has changed its plans: the sketch gives control back, or it would run past the next edge. */
  private soon<T>(answer: T): T {
    if (this.running) {
      this.granted -= this.budget;
      this.budget = 0;
    }
    return answer;
  }

  private pwmAttach(pin: number, frequency: number, bits: number, channel: number | null): boolean {
    if (!this.canDrive(pin) || !this.pwm.attach(pin, frequency, bits, channel, this.timeUs)) {
      return false;
    }
    this.takeForPwm(pin);
    return this.soon(true);
  }

  private tone(pin: number, frequency: number, ms: number): void {
    if (!this.canDrive(pin)) return;
    this.pwm.tone(pin, frequency, ms, this.timeUs);
    if (this.pwm.level(pin) !== null) this.takeForPwm(pin);
    this.soon(null);
  }

  private canDrive(pin: number): boolean {
    if (pin < FIRST_INPUT_ONLY) return true;
    if (pin >= ESP32_PINS) return false;
    return this.pwm.refuse(
      `input-only:${pin}`,
      `GPIO ${pin} can only read: GPIO 34 to 39 have no output, so PWM and tone() do nothing there. Use another pin, for example GPIO 4, 13, 18 or 23.`,
    );
  }

  private takeForPwm(pin: number): void {
    const state = this.pins[pin]!;
    state.pwm = true;
    state.mode = MODE_INPUT | MODE_OUTPUT;
    this.drive(pin);
  }

  /** The pin has lost its PWM channel, and nobody has set it up since. */
  private letGo(pin: number): void {
    const state = this.pins[pin];
    if (!state) return;
    state.pwm = false;
    state.mode = 0;
    state.latch = 0;
    this.drive(pin);
  }

  private pinMode(pin: number, mode: number): void {
    const state = this.pins[pin >>> 0];
    if (!state) return; // the real core writes an error to its log and does nothing
    if (pin >= FIRST_INPUT_ONLY) {
      if (mode & MODE_OUTPUT) {
        state.refused = "output";
        return; // the same
      }
      if (mode & (MODE_PULL_UP | MODE_PULL_DOWN)) state.refused = "pull";
      mode &= MODE_INPUT;
    }
    if (state.pwm) this.pwm.detach(pin);
    state.mode = mode;
    this.drive(pin);
  }

  private pinWrite(pin: number, level: number): void {
    const state = this.pins[pin >>> 0];
    if (!state || state.mode === 0) return; // without pinMode() the real core does nothing either
    if (state.pwm) {
      this.pwm.refuse(
        `digital:${pin}`,
        `digitalWrite(${pin}, …) does nothing: GPIO ${pin} has PWM (from analogWrite, ledcAttach or tone). Write analogWrite(${pin}, 0) or analogWrite(${pin}, 255), or call pinMode(${pin}, OUTPUT) first.`,
      );
      return;
    }
    state.latch = level ? 1 : 0;
    this.drive(pin);
  }

  private pinRead(pin: number): 0 | 1 {
    const state = this.pins[pin >>> 0];
    if (!state || (state.mode & MODE_INPUT) === 0 || state.pwm) return 0;
    if (state.driven !== null) return state.driven;
    return state.input ?? (state.mode & MODE_PULL_UP && !(state.mode & MODE_PULL_DOWN) ? 1 : 0);
  }

  private drive(pin: number): void {
    const state = this.pins[pin]!;
    const released = (state.mode & MODE_OPEN_DRAIN) !== 0 && state.latch === 1;
    const driven = state.pwm
      ? this.pwm.level(pin)
      : (state.mode & MODE_OUTPUT) !== 0 && !released
        ? state.latch
        : null;
    if (driven !== state.driven) {
      state.driven = driven;
      this.onPin(pin, driven, this.timeUs);
    }
    const seen = seenAs(driven, state.mode);
    if (seen === state.seen) return;
    state.seen = seen;
    if (this.onMode(pin, seen, this.timeUs)) {
      // Nothing is left of its time: it gives control back at its next branch.
      this.soon(null);
      this.halted = true;
    }
  }

  /** A part of the sketch's memory; every address it gives us goes through here. */
  private bytes(at: number, length: number): Uint8Array {
    const { buffer } = this.program.memory;
    if (!(at >= 0 && length >= 0 && at + length <= buffer.byteLength)) {
      throw new ChipError("The sketch used an address outside its memory.");
    }
    return new Uint8Array(buffer, at, length);
  }
}

function seenAs(driven: 0 | 1 | null, mode: number): PinMode {
  if (driven !== null) return driven ? "output-high" : "output-low";
  if (mode & MODE_PULL_UP) return "input-pullup";
  return mode & MODE_PULL_DOWN ? "input-pulldown" : "input";
}

function crash(error: unknown): ChipError {
  if (error instanceof ChipError) return error;
  const text = error instanceof Error ? error.message : "";
  // The browsers use different words for the same faults.
  const why = /stack|recursion/i.test(text)
    ? "it ran out of stack (a function that calls itself without end, or a very large local array)"
    : /out of bounds|out-of-bounds/i.test(text)
      ? "it used an address outside its memory (a wrong pointer or index)"
      : /divi|remainder/i.test(text)
        ? "it divided a whole number by zero"
        : "it reached a place it must not reach (abort, or too many nested calls while waiting)";
  return new ChipError(`The sketch crashed: ${why}. A real ESP32 would restart.`);
}
