/**
 * Writes the file system a MicroPython board keeps in its flash (ADR 041 §4): littlefs v2, from its
 * published specification (SPEC.md, disk version 2.0). The board then finds `main.py` when it starts, as
 * if Thonny had saved it there, and MicroPython itself reads, changes and deletes the files.
 *
 * Only what a fresh disk needs: one directory whose entries fit its first block, small files inside
 * the directory, longer ones as a chain of blocks (a "CTZ skip-list").
 */

export const LFS_BLOCK = 4096;
/** MicroPython writes the RP2040's flash in pages of this size. */
const PAGE = 256;
/** Files up to this size live in the directory itself. */
const INLINE_MAX = 64;
/** The first two blocks hold the directory (written in turn). */
const FIRST_DATA_BLOCK = 2;
const NAME_MAX = 255;

const TYPE = {
  regular: 0x001,
  superblock: 0x0ff,
  inline: 0x201,
  ctz: 0x202,
  create: 0x401,
  crc: 0x500,
} as const;
const NO_ID = 0x3ff;

export class DiskFullError extends Error {
  override name = "DiskFullError";
}

/** CRC-32 as littlefs uses it: no final inversion. */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return crc >>> 0;
}

/** The trailing zeros of `x` (> 0). */
const ctz = (x: number) => 31 - Math.clz32(x & -x);

const words = (...values: number[]) => {
  const out = new Uint8Array(4 * values.length);
  const view = new DataView(out.buffer);
  values.forEach((value, i) => view.setUint32(4 * i, value, true));
  return out;
};

/** File names here are plain ASCII. */
const ascii = (text: string) => {
  if (!/^[\x20-\x7e]*$/.test(text)) throw new RangeError("file names must be ASCII");
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
};

export type DiskFile = { readonly name: string; readonly content: Uint8Array };

/** A disk of `blocks` blocks with `files` in its root folder. */
export function littlefsImage(files: readonly DiskFile[], blocks: number): Uint8Array {
  const disk = new Uint8Array(blocks * LFS_BLOCK).fill(0xff);
  const entries = files
    .map((file) => ({ name: ascii(file.name), content: file.content }))
    // A directory's entries are in the order of their names' bytes.
    .sort((a, b) => {
      for (let i = 0; i < Math.min(a.name.length, b.name.length); i++) {
        if (a.name[i] !== b.name[i]) return a.name[i]! - b.name[i]!;
      }
      return a.name.length - b.name.length;
    });

  // ─── The files' own blocks ─────────────────────────────────────────────────────────────────────
  let free = FIRST_DATA_BLOCK;
  /** Stores a file in blocks; returns its last block, where reading starts. */
  const store = (content: Uint8Array): number => {
    const chain: number[] = [];
    let done = 0;
    while (done < content.length) {
      if (free >= blocks) throw new DiskFullError("the files do not fit on the board");
      const start = free * LFS_BLOCK;
      const index = chain.length;
      // Block n begins with pointers to blocks n − 1, n − 2, n − 4…: one more than n's trailing zeros.
      const pointers =
        index === 0 ? [] : Array.from({ length: ctz(index) + 1 }, (_, i) => chain[index - 2 ** i]!);
      disk.set(words(...pointers), start);
      const room = LFS_BLOCK - 4 * pointers.length;
      const part = content.subarray(done, done + room);
      disk.set(part, start + 4 * pointers.length);
      done += part.length;
      chain.push(free++);
    }
    return chain.at(-1)!;
  };

  // ─── The directory: a log of tagged entries, closed by a checksum ──────────────────────────────
  const log: number[] = [...words(1)]; // its revision
  let previous = 0xffffffff;
  const tag = (type: number, id: number, length: number) => {
    const value = ((type << 20) | (id << 10) | length) >>> 0;
    const linked = (value ^ previous) >>> 0;
    previous = value;
    log.push(linked >>> 24, (linked >>> 16) & 255, (linked >>> 8) & 255, linked & 255);
  };
  const entry = (type: number, id: number, data: Uint8Array) => {
    tag(type, id, data.length);
    log.push(...data);
  };
  tag(TYPE.create, 0, 0);
  entry(TYPE.superblock, 0, ascii("littlefs"));
  entry(TYPE.inline, 0, words(0x00020000, LFS_BLOCK, blocks, NAME_MAX, 0x7fffffff, 1022));
  entries.forEach(({ name, content }, i) => {
    if (name.length === 0 || name.length > NAME_MAX) throw new RangeError("file name length");
    const id = i + 1;
    tag(TYPE.create, id, 0);
    entry(TYPE.regular, id, name);
    if (content.length <= INLINE_MAX) entry(TYPE.inline, id, content);
    else entry(TYPE.ctz, id, words(store(content), content.length));
  });
  // The checksum's entry fills the page it ends in.
  const end = Math.ceil((log.length + 8) / PAGE) * PAGE;
  if (end > LFS_BLOCK) throw new DiskFullError("too many files for the board");
  tag(TYPE.crc, NO_ID, end - log.length - 4);
  log.push(...words(crc32(Uint8Array.from(log))));
  disk.set(log, 0);
  return disk;
}
