/**
 * UF2 files, the format a Pico takes when it is plugged in as a USB drive (Microsoft's UF2
 * specification): 512-byte blocks, each with the flash address of its data. Read as untrusted
 * input: every block is checked, and nothing lands outside the flash.
 */

const BLOCK = 512;
const MAGIC_START = 0x0a324655;
const MAGIC_SECOND = 0x9e5d5157;
const MAGIC_END = 0x0ab16f30;
const NOT_MAIN_FLASH = 0x1;
const HAS_FAMILY = 0x2000;
export const RP2040_FAMILY = 0xe48bff56;
const FLASH_START = 0x10000000;
const MAX_DATA = 476;
/** 2 MB of flash take 4 MB of file. */
export const MAX_UF2_BYTES = 4 * 1024 * 1024;

export type Uf2Result =
  | {
      readonly ok: true;
      /** Pieces of flash: offset from its start, and the bytes. */
      readonly pieces: readonly { readonly offset: number; readonly data: Uint8Array }[];
    }
  | { readonly ok: false; readonly message: string };

const fail = (message: string): Uf2Result => ({ ok: false, message });

export function parseUf2(file: Uint8Array, flashBytes: number): Uf2Result {
  if (file.length === 0 || file.length % BLOCK !== 0) return fail("not a UF2 file");
  if (file.length > MAX_UF2_BYTES) return fail("the UF2 file is too large");
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const pieces: { offset: number; data: Uint8Array }[] = [];
  for (let at = 0; at < file.length; at += BLOCK) {
    const field = (index: number) => view.getUint32(at + 4 * index, true);
    if (
      field(0) !== MAGIC_START ||
      field(1) !== MAGIC_SECOND ||
      view.getUint32(at + BLOCK - 4, true) !== MAGIC_END
    ) {
      return fail(`block ${at / BLOCK} is not a UF2 block`);
    }
    const flags = field(2);
    if (flags & NOT_MAIN_FLASH) continue;
    if (flags & HAS_FAMILY && field(7) !== RP2040_FAMILY) {
      return fail("this UF2 file is for another chip, not the RP2040");
    }
    const [address, length] = [field(3), field(4)];
    const offset = address - FLASH_START;
    if (length > MAX_DATA || offset < 0 || offset + length > flashBytes) {
      return fail(`block ${at / BLOCK} lies outside the flash`);
    }
    pieces.push({ offset, data: file.subarray(at + 32, at + 32 + length) });
  }
  return pieces.length > 0 ? { ok: true, pieces } : fail("the UF2 file holds no program");
}
