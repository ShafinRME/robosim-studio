/**
 * MicroPython for the Pico (ADR 041 §1): the official release file, unchanged, as Raspberry Pi's
 * users copy it onto their own boards, and the user's Python files on the board's disk beside it.
 * The studio serves the file itself; nothing is asked of any other server.
 */
import { DiskFullError, LFS_BLOCK, littlefsImage } from "./littlefs";
import { parseUf2 } from "./uf2";

export const MICROPYTHON = {
  version: "1.29.0",
  /** The file under the studio's `/firmware/`. */
  file: "RPI_PICO-20260824-v1.29.0.uf2",
  bytes: 680_960,
  sha256: "e1160e602e277d85920adb5fe741435edccba9ba6ecadc85fdab75252eeff4e9",
} as const;

export const PICO_FLASH_BYTES = 2 * 1024 * 1024;
/** The disk is the last 1408 KB of the flash (MicroPython's RPI_PICO board files). */
const DISK_BYTES = 1408 * 1024;

export type FlashPiece = { readonly offset: number; readonly data: Uint8Array };
export type PicoFlashResult =
  | { readonly ok: true; readonly pieces: readonly FlashPiece[] }
  | { readonly ok: false; readonly message: string };

/** UTF-8 (this package runs without a browser's TextEncoder types). */
export function utf8(text: string): Uint8Array {
  const out: number[] = [];
  for (const character of text) {
    let c = character.codePointAt(0)!;
    if (c >= 0xd800 && c < 0xe000) c = 0xfffd; // half a surrogate pair
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else {
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return Uint8Array.from(out);
}

/** The flash of a Pico with MicroPython (`firmware`, the UF2 file) and `files` on its disk. */
export function picoFlash(
  firmware: Uint8Array,
  files: readonly { readonly name: string; readonly content: string }[],
): PicoFlashResult {
  const parsed = parseUf2(firmware, PICO_FLASH_BYTES);
  if (!parsed.ok) return parsed;
  try {
    const disk = littlefsImage(
      files.map(({ name, content }) => ({ name, content: utf8(content) })),
      DISK_BYTES / LFS_BLOCK,
    );
    return {
      ok: true,
      pieces: [...parsed.pieces, { offset: PICO_FLASH_BYTES - DISK_BYTES, data: disk }],
    };
  } catch (error) {
    if (error instanceof DiskFullError) return { ok: false, message: error.message };
    throw error;
  }
}
