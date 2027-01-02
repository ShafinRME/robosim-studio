/**
 * The check of a compiled ESP32 sketch before it may run (ADR 045 §5). A WebAssembly module can only
 * reach what it imports, so the list of its imports is the list of everything it could ever do: any
 * name that is not ours is refused. Its memory must have an upper limit.
 */
import { ChipError } from "../avr-chip";
import { wasm, type WasmModule } from "./wasm";

/** Our own core and a C library need 30 KB; the largest sketches stay far below this. */
export const MAX_MODULE_BYTES = 4 * 1024 * 1024;
const PAGE = 65536;
/** 1 MiB: the ESP32's memory (520 KB) and what the virtual core itself needs. */
export const MAX_MEMORY_PAGES = 16;

/** What the simulated ESP32 does for a sketch (apps/compile/esp32/platform/cores/esp32/host.h). */
export const HOST_FUNCTIONS = [
  "wait",
  "micros",
  "restart",
  "stack_overflow",
  "serial_begin",
  "serial_write",
  "serial_unsent",
  "serial_available",
  "serial_read",
  "pin_mode",
  "pin_write",
  "pin_read",
  "ledc_attach",
  "ledc_detach",
  "ledc_write",
  "ledc_write_channel",
  "ledc_read",
  "ledc_frequency",
  "ledc_bits",
  "ledc_change",
  "ledc_invert",
  "ledc_fade",
  "tone",
  "no_tone",
] as const;
export type HostFunction = (typeof HOST_FUNCTIONS)[number];

const EXPORTS: Readonly<Record<string, string>> = {
  memory: "memory",
  rs_run: "function",
  rs_budget: "global",
  rs_saved: "global",
  rs_saved_size: "function",
  asyncify_start_unwind: "function",
  asyncify_stop_unwind: "function",
  asyncify_start_rewind: "function",
  asyncify_stop_rewind: "function",
  asyncify_get_state: "function",
};

const damaged = () => new ChipError("The compiled ESP32 program is damaged. Compile it again.");

/** The upper limit of the module's memory, in pages; null when it has none. Browsers do not tell it. */
export function memoryLimit(bytes: Uint8Array): number | null {
  let at = 8; // after the magic number and the version
  const number = (): number => {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = bytes[at++];
      if (byte === undefined) throw damaged();
      value += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) return value;
    }
    throw damaged();
  };
  while (at < bytes.length) {
    const section = bytes[at++];
    const size = number();
    if (section === 5) {
      if (number() !== 1) return null;
      const flags = number();
      number(); // at the start
      return flags === 1 ? number() : null;
    }
    at += size;
  }
  return null;
}

/** Checks and prepares a compiled sketch; a `ChipError` says what is wrong. */
export function loadEsp32Module(bytes: Uint8Array): WasmModule {
  if (bytes.length > MAX_MODULE_BYTES) {
    throw new ChipError("The compiled ESP32 program is larger than 4 MB.");
  }
  const { Module } = wasm();
  let program: WasmModule;
  try {
    program = new Module(bytes);
  } catch {
    throw damaged();
  }
  const allowed = new Set(HOST_FUNCTIONS.map((name) => `robosim.${name}`));
  for (const { module: from, name, kind } of Module.imports(program)) {
    if (kind !== "function" || !allowed.has(`${from}.${name}`)) {
      const shown = `${from}.${name}`.replace(/[^\w.-]/g, "?").slice(0, 80);
      throw new ChipError(
        `The program asks for "${shown}", which the virtual ESP32 does not have. It was not started.`,
      );
    }
  }
  const exported = new Map(Module.exports(program).map(({ name, kind }) => [name, kind]));
  for (const [name, kind] of Object.entries(EXPORTS)) {
    if (exported.get(name) !== kind) throw damaged();
  }
  const limit = memoryLimit(bytes);
  if (limit === null || limit > MAX_MEMORY_PAGES) {
    throw new ChipError(
      `The program may use more than ${(MAX_MEMORY_PAGES * PAGE) / 1024} KB of memory. It was not started.`,
    );
  }
  return program;
}
