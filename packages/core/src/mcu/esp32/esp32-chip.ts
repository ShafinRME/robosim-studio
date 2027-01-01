/**
 * The virtual ESP32 (ADR 045): runs a sketch that was compiled to WebAssembly against our own core, in
 * simulated time and without promises, so that a circuit can follow it step by step.
 *
 * - Waiting (`delay`) is exact. Computing costs 25 ns at each branch of the sketch: an estimate, so the
 *   simulation is right about functions, not about cycles.
 * - The sketch gets a budget of branches. When it is used up, or when it waits, Asyncify saves its
 *   local variables and it returns to us; later it goes on at the same place.
 */
import { ChipError } from "../avr-chip";
import { loadEsp32Module, STUB_FUNCTIONS } from "./module";
import { wasm, type WasmGlobal, type WasmMemory } from "./wasm";

/** About 6 cycles of 240 MHz. */
export const BRANCH_US = 0.025;
/** 2.5 ms of computing at most before the sketch gives control back. */
export const MAX_BUDGET = 100_000;
/** What the serial port takes before the sketch has to wait (the chip's own buffer). */
const SERIAL_BUFFER = 128;
const MIN_BAUD = 300;
const MAX_BAUD = 5_000_000;
/** "Not supported", the answer of every C library stub. */
const NOT_SUPPORTED = 58;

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
  /** Text the sketch sends, as it enters the serial port. The bytes are the listener's own copy. */
  readonly onSerial?: (bytes: Uint8Array) => void;
};

export class Esp32Chip {
  private readonly program: Exports;
  private readonly saved: number;
  private readonly budgetAt: number;
  private readonly onSerial: (bytes: Uint8Array) => void;
  /** Simulated time at the last moment the sketch started or stopped, in µs. */
  private now = 0;
  private granted = 0;
  private running = false;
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
    const program = loadEsp32Module(bytes);
    const stub = () => NOT_SUPPORTED;
    const { exports } = new (wasm().Instance)(program, {
      robosim: {
        wait: (us: number) => this.wait(us),
        micros: () => this.timeUs,
        serial_begin: (baud: number) => this.serialBegin(baud),
        serial_write: (at: number, length: number) => this.serialWrite(at, length),
        stack_overflow: () => {
          throw new ChipError(
            "The sketch crashed: its stack is full (a function that calls itself without end, or a very large local array). A real ESP32 would restart.",
          );
        },
      },
      wasi_snapshot_preview1: Object.fromEntries(STUB_FUNCTIONS.map((name) => [name, stub])),
    });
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

  /** Microseconds since the start, also while the sketch computes. */
  get timeUs(): number {
    return this.running ? this.now + this.usedUs() : this.now;
  }

  /**
   * Runs the sketch until this time. Overshoots by one branch at most; a waiting sketch costs nothing.
   * Throws a `ChipError` when the sketch crashes, and again at every later call.
   */
  runUntil(us: number): void {
    if (this.failure) throw this.failure;
    while (this.now < us) {
      if (this.wakeAt >= us) {
        this.now = us;
        return;
      }
      this.now = Math.max(this.now, this.wakeAt);
      this.resume(us - this.now);
    }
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
    const rate = Math.min(MAX_BAUD, Math.max(MIN_BAUD, baud >>> 0));
    this.byteUs = 1e7 / rate; // a start bit, 8 bits, a stop bit
  }

  /** Takes the bytes; the answer is how long the sketch has to wait until they fit into the buffer. */
  private serialWrite(at: number, length: number): number {
    if (length >>> 0 > SERIAL_BUFFER) {
      throw new ChipError("The compiled ESP32 program is damaged. Compile it again."); // our core sends less
    }
    const bytes = this.bytes(at >>> 0, length >>> 0);
    if (this.byteUs === 0) return 0; // before begin() the real port is silent, too
    this.onSerial(bytes.slice());
    const now = this.timeUs;
    this.serialFreeAt = Math.max(this.serialFreeAt, now) + length * this.byteUs;
    return Math.max(0, this.serialFreeAt - now - SERIAL_BUFFER * this.byteUs);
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
