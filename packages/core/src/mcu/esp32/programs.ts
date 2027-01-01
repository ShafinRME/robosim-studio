/** The ESP32's programs as text: its WebAssembly module in base64, as the compile service sends it. */
import { fromBase64 } from "../../base64";
import { ChipError } from "../avr-chip";
import { ESP32_BUILT_IN } from "./built-in";

/** A built-in program by its id on the board part ("esp-blink"). */
export function esp32Program(id: string): string | undefined {
  const name = id.replace(/^esp-/, "");
  return Object.hasOwn(ESP32_BUILT_IN, name)
    ? ESP32_BUILT_IN[name as keyof typeof ESP32_BUILT_IN].wasm
    : undefined;
}

/** The module's bytes. Throws a `ChipError` when the text is not base64. */
export function readEsp32Program(text: string): Uint8Array {
  const bytes = fromBase64(text);
  if (!bytes) throw new ChipError("The compiled ESP32 program is damaged. Compile it again.");
  return bytes;
}
