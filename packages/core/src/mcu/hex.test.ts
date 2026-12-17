import { describe, expect, it } from "vitest";
import { MAX_HEX_TEXT, parseIntelHex, toIntelHex } from "./hex";

const FLASH = 32_768;

/** One record with its checksum. */
function rec(type: number, address: number, data: number[]): string {
  const bytes = [data.length, (address >> 8) & 0xff, address & 0xff, type, ...data];
  const sum = bytes.reduce((a, b) => a + b, 0);
  bytes.push((0x100 - (sum & 0xff)) & 0xff);
  return ":" + bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join("");
}
const EOF = ":00000001FF";

describe("parseIntelHex", () => {
  it("reads a file as avr-objcopy writes it (and toIntelHex round-trips)", () => {
    const program = Uint8Array.from({ length: 40 }, (_, i) => (i * 7) & 0xff);
    const result = parseIntelHex(toIntelHex(program), FLASH);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([...result.image.flash.subarray(0, 40)]).toEqual([...program]);
    expect(result.image.flash[40]).toBe(0xff); // erased flash
    expect(result.image.used).toBe(40);
    expect(result.image.end).toBe(40);
  });

  it("accepts Windows line ends, blank lines and lower-case digits", () => {
    const text = `${rec(0, 0, [0x0c, 0x94])}\r\n\r\n${rec(0, 2, [0x5c, 0x00]).toLowerCase()}\r\n${EOF}\r\n`;
    const result = parseIntelHex(text, FLASH);
    expect(result.ok && [...result.image.flash.subarray(0, 4)]).toEqual([0x0c, 0x94, 0x5c, 0x00]);
  });

  it("follows extended address records", () => {
    // Linear base 0x0001 0000 → beyond a 64 KiB flash, inside a 128 KiB one.
    const text = [rec(4, 0, [0x00, 0x01]), rec(0, 0x10, [0xaa]), EOF].join("\n");
    expect(parseIntelHex(text, 65_536)).toMatchObject({ ok: false });
    const big = parseIntelHex(text, 131_072);
    expect(big.ok && big.image.flash[0x10010]).toBe(0xaa);
    // Segment base 0x1000 × 16.
    const seg = parseIntelHex([rec(2, 0, [0x01, 0x00]), rec(0, 0, [0x55]), EOF].join("\n"), FLASH);
    expect(seg.ok && seg.image.flash[0x1000]).toBe(0x55);
  });

  it.each([
    ["not text", 42, /not text/],
    ["no records", "hello world", /not an Intel HEX/],
    [
      "a damaged byte",
      `${rec(0, 0, [1, 2, 3]).slice(0, -2)}00\n${EOF}`,
      /Checksum error in line 1/,
    ],
    ["a wrong length", `:0400000001FB\n${EOF}`, /record length/],
    ["no end record", rec(0, 0, [1]), /no end record/],
    ["data after the end", `${rec(0, 0, [1])}\n${EOF}\n${rec(0, 1, [2])}`, /after its end/],
    ["only an end record", EOF, /holds no program/],
    [
      "too big for the flash",
      `${rec(0, FLASH - 1, [1, 2])}\n${EOF}`,
      /does not fit in the chip's 32 KB/,
    ],
    ["an address written twice", `${rec(0, 0, [1, 2])}\n${rec(0, 1, [3])}\n${EOF}`, /0x0001 twice/],
    ["an unknown record type", `${rec(7, 0, [])}\n${EOF}`, /Unknown record type 7/],
    ["a bad address record", `${rec(4, 0, [1])}\n${EOF}`, /address record/],
  ])("refuses %s", (_name, text, message) => {
    const result = parseIntelHex(text, FLASH);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(message);
  });

  it("refuses an oversized file before reading it", () => {
    const result = parseIntelHex(":".padEnd(MAX_HEX_TEXT + 1, "0"), FLASH);
    expect(result).toEqual({ ok: false, message: "The program file is too large (over 1 MB)." });
  });
});
