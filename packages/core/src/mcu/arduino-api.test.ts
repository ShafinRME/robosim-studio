import { describe, expect, it } from "vitest";
import { ARDUINO_WORDS, ARDUINO_WORD_NAMES, SERIAL_MEMBERS } from "./arduino-api";

describe("Arduino words", () => {
  it("names every word once, as a C identifier, with a one-sentence explanation", () => {
    expect(ARDUINO_WORD_NAMES.size).toBe(ARDUINO_WORDS.length);
    for (const word of [...ARDUINO_WORDS, ...SERIAL_MEMBERS]) {
      expect(word.name).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
      expect(word.doc).toMatch(/^[A-Z0-9(~].*[.)]$/);
      if (word.kind === "function") expect(word.signature).toMatch(/^\w+\(.*\)$/);
    }
  });

  it("covers the words of Blink and the analog lessons", () => {
    for (const name of [
      "pinMode",
      "digitalWrite",
      "delay",
      "HIGH",
      "LED_BUILTIN",
      "analogRead",
      "A0",
      "Serial",
    ]) {
      expect(ARDUINO_WORD_NAMES.has(name)).toBe(true);
    }
    expect(SERIAL_MEMBERS.map((m) => m.name)).toContain("println");
  });
});
