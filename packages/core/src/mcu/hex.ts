/**
 * Intel HEX loader (ADR 029): turns the text a compiler writes (`blink.ino.hex`) into the bytes of
 * a chip's flash. The file is untrusted input (a person picks it, a share link may carry it), so it
 * is read strictly: size limits first, every line checked (start code, hex digits, length, checksum),
 * only the record types an AVR or RP2040 toolchain writes, every byte inside the flash, nothing
 * written twice, exactly one end-of-file record. Any fault is a plain-word message with its line.
 */

/** Largest file accepted (bytes of text): a full 256 KiB flash as HEX is ≈ 720 KB. */
export const MAX_HEX_TEXT = 1_048_576;
const MAX_LINES = 65_536;

export type HexImage = {
  /** The flash, `0xff` where the file wrote nothing (erased flash, as on the real chip). */
  readonly flash: Uint8Array;
  /** Bytes the file wrote. */
  readonly used: number;
  /** One past the highest byte written (the program's size as the IDE reports it). */
  readonly end: number;
};

export type HexResult = { ok: true; image: HexImage } | { ok: false; message: string };

const HEX_LINE = /^:([0-9A-Fa-f]{2})+$/;

/**
 * Reads Intel HEX text into a flash of `flashSize` bytes. `flashStart` is the address the chip has its
 * flash at: 0 on an AVR, 0x10000000 on a Pico; the image begins there.
 */
export function parseIntelHex(text: unknown, flashSize: number, flashStart = 0): HexResult {
  const fail = (message: string): HexResult => ({ ok: false, message });
  if (!Number.isInteger(flashSize) || flashSize <= 0 || flashSize > 16 * 1024 * 1024) {
    throw new RangeError("flash size must be a positive whole number of bytes");
  }
  if (typeof text !== "string") return fail("The program file is not text.");
  if (text.length > MAX_HEX_TEXT) return fail("The program file is too large (over 1 MB).");
  const lines = text.split(/\r?\n/);
  if (lines.length > MAX_LINES) return fail("The program file has too many lines.");

  const flash = new Uint8Array(flashSize).fill(0xff);
  const written = new Uint8Array(flashSize);
  let base = 0;
  let used = 0;
  let end = 0;
  let ended = false;

  for (let index = 0; index < lines.length; index++) {
    const line = (lines[index] ?? "").trim();
    const where = `line ${index + 1}`;
    if (line === "") continue;
    if (ended) return fail(`The program file goes on after its end record (${where}).`);
    if (!HEX_LINE.test(line)) {
      return fail(`This is not an Intel HEX program file (${where} is not a HEX record).`);
    }
    const bytes = new Uint8Array((line.length - 1) / 2);
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Number.parseInt(line.slice(1 + 2 * i, 3 + 2 * i), 16);
    }
    const count = bytes[0] ?? 0;
    if (bytes.length !== count + 5) return fail(`Wrong record length in ${where}.`);
    let sum = 0;
    for (const byte of bytes) sum += byte;
    if ((sum & 0xff) !== 0) return fail(`Checksum error in ${where}: the file is damaged.`);
    const offset = ((bytes[1] ?? 0) << 8) | (bytes[2] ?? 0);
    const type = bytes[3];
    const data = bytes.subarray(4, 4 + count);
    switch (type) {
      case 0x00: {
        // Data. The address is base + offset; the 16-bit offset never wraps into the next segment.
        const start = base + offset - flashStart;
        if (start < 0) return fail(`This program is for another kind of chip (${where}).`);
        if (start + count > flashSize) {
          return fail(
            `The program does not fit in the chip's ${flashSize / 1024} KB flash (${where}).`,
          );
        }
        for (let i = 0; i < count; i++) {
          const at = start + i;
          if (written[at]) return fail(`The program writes address 0x${hex(at)} twice (${where}).`);
          written[at] = 1;
          flash[at] = data[i] ?? 0xff;
        }
        used += count;
        end = Math.max(end, start + count);
        break;
      }
      case 0x01:
        if (count !== 0) return fail(`Wrong end record in ${where}.`);
        ended = true;
        break;
      case 0x02: // Extended segment address: base = value × 16.
      case 0x04: // Extended linear address: base = value × 65 536.
        if (count !== 2 || offset !== 0) return fail(`Wrong address record in ${where}.`);
        base = (((data[0] ?? 0) << 8) | (data[1] ?? 0)) * (type === 0x02 ? 16 : 65_536);
        break;
      case 0x03: // Start segment / start linear address: the entry point, not used by the chip.
      case 0x05:
        if (count !== 4) return fail(`Wrong start-address record in ${where}.`);
        break;
      default:
        return fail(`Unknown record type ${type ?? "?"} in ${where}.`);
    }
  }
  if (!ended) return fail("The program file is cut short (it has no end record).");
  if (used === 0) return fail("The program file holds no program.");
  return { ok: true, image: { flash, used, end } };
}

/** Writes bytes as Intel HEX (16 data bytes per line, like avr-objcopy). For tests and built-in programs. */
export function toIntelHex(bytes: Uint8Array, start = 0): string {
  if (start + bytes.length > 0x10000) throw new RangeError("only the first 64 KiB are written");
  const lines: string[] = [];
  for (let at = 0; at < bytes.length; at += 16) {
    const chunk = bytes.subarray(at, Math.min(at + 16, bytes.length));
    const address = start + at;
    lines.push(record(0x00, address, chunk));
  }
  lines.push(record(0x01, 0, new Uint8Array(0)));
  return lines.join("\n") + "\n";
}

function record(type: number, address: number, data: Uint8Array): string {
  const bytes = [data.length, (address >> 8) & 0xff, address & 0xff, type, ...data];
  const sum = bytes.reduce((a, b) => a + b, 0);
  bytes.push((0x100 - (sum & 0xff)) & 0xff);
  return ":" + bytes.map((b) => hex(b, 2)).join("");
}

function hex(value: number, digits = 4): string {
  return value.toString(16).toUpperCase().padStart(digits, "0");
}
