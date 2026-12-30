/**
 * A board's serial output as lines (ADR 033 §2): bytes in, text out, the way the Arduino IDE's
 * Serial Monitor shows it. Pure logic (no React): the store feeds it and tests drive it directly.
 *
 * - UTF-8 is decoded across chunks (a character split between two snapshots stays whole).
 * - "\n" ends a line; "\r" is dropped (Serial.println sends "\r\n").
 * - Other control characters are shown as their Unicode pictures (␀ ␇ …), never interpreted.
 * - A monitor listening at another baud rate than the sketch sends at reads garbage, as a real one
 *   does: the bytes are scrambled (deterministically) and the panel says why.
 * - Bounded: at most MAX_LINES lines of at most MAX_LINE_CHARS characters (a longer one is cut
 *   into several), the oldest dropped first.
 */

import type { SerialPort } from "@robosim/core";

export const MAX_LINES = 2_000;
export const MAX_LINE_CHARS = 2_000;
/** Baud rates closer than this (relative) read each other fine: 9600 vs 9615 is 0.16 %. */
export const BAUD_TOLERANCE = 0.03;

export type SerialLine = {
  readonly text: string;
  /** Chip time (s) of the line's first byte. */
  readonly time: number;
};

export function baudMatches(monitor: number, sketch: number): boolean {
  return Math.abs(monitor - sketch) / sketch <= BAUD_TOLERANCE;
}

/** The baud rate a board sends at, when the monitor could have it wrong; null for a port over USB. */
export const wireBaud = (port: Pick<SerialPort, "baud" | "usb"> | null | undefined) =>
  port && !port.usb ? port.baud : null;

/** What a receiver at the wrong baud rate reads instead of `byte` (a framing-error look). */
export function garble(byte: number, monitor: number, sketch: number): number {
  const ratio = Math.round((monitor / sketch) * 97);
  return (((byte * 131 + ratio * 17) ^ (ratio << 3)) & 0x7f) | 0x80;
}

/** Bytes a code point takes in UTF-8. */
const utf8Length = (cp: number) => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4);

/** "\u0007" → "␇"; tab and printable text unchanged. */
function visible(text: string): string {
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, (c) =>
    c === "\u007f" ? "␡" : String.fromCharCode(0x2400 + c.charCodeAt(0)),
  );
}

export class SerialLog {
  readonly lines: SerialLine[] = [];
  /** The line being received (no "\n" yet). */
  partial = "";
  partialTime = 0;
  /** Bytes lost on the way (the sketch sent faster than they could be taken). */
  lost = 0;
  /** Lines dropped from the start to stay within MAX_LINES. */
  trimmed = 0;
  /** Bumped on every change, so views can tell. */
  version = 0;
  /** Lines ever added (a view appends the newest `added - shown` of `lines`). */
  added = 0;
  /** Bumped by clear(), so a view starts over. */
  clears = 0;
  /** Called with each finished line of the sketch's text (the plotter reads its numbers). */
  onLine: ((text: string, time: number) => void) | null = null;
  /**
   * The other end edits its line as on a terminal (MicroPython's prompt): backspace, and the few escape
   * sequences it moves the cursor and rubs out with.
   */
  terminal = false;
  /** Where the next character goes in `partial` (terminal only), and an escape sequence begun. */
  private cursor = 0;
  private escape = "";
  private decoder = new TextDecoder("utf-8", { fatal: false });

  /** Appends bytes sent at `times`; `monitorBaud` / `sketchBaud` decide whether they read right. */
  append(
    bytes: readonly number[],
    times: readonly number[],
    monitorBaud: number,
    sketchBaud: number | null,
  ): void {
    if (bytes.length === 0) return;
    const wrong = sketchBaud !== null && !baudMatches(monitorBaud, sketchBaud);
    const raw = Uint8Array.from(bytes, (b) =>
      wrong && sketchBaud !== null ? garble(b, monitorBaud, sketchBaud) : b,
    );
    const text = this.decoder.decode(raw, { stream: true });
    // Times per character: close enough to give each line the time of its first byte.
    let byteIndex = 0;
    for (const ch of text) {
      const time = times[Math.min(byteIndex, times.length - 1)] ?? 0;
      byteIndex += utf8Length(ch.codePointAt(0) ?? 0);
      if (ch === "\r") continue;
      if (ch === "\n") {
        this.endLine(time);
        continue;
      }
      if (this.partial.length === 0) this.partialTime = time;
      if (this.terminal) this.type(ch);
      else this.partial += visible(ch);
      if (this.partial.length >= MAX_LINE_CHARS) this.endLine(time);
    }
    this.version++;
  }

  /** One character on the terminal's present line. */
  private type(ch: string): void {
    if (this.escape || ch === "\u001b") {
      this.escape += ch;
      const done = /^\u001b\[(\d*)([A-Za-z])$/.exec(this.escape);
      if (done) {
        const steps = Number(done[1] || 1);
        if (done[2] === "K") this.partial = this.partial.slice(0, this.cursor);
        else if (done[2] === "D") this.cursor = Math.max(0, this.cursor - steps);
        else if (done[2] === "C") this.cursor = Math.min(this.partial.length, this.cursor + steps);
        this.escape = "";
      } else if (!/^\u001b(?:\[[\d;]{0,8})?$/.test(this.escape)) {
        this.escape = ""; // colours and the like: nothing to show
      }
      return;
    }
    if (ch === "\b") {
      this.cursor = Math.max(0, this.cursor - 1);
      return;
    }
    const shown = visible(ch);
    this.partial =
      this.partial.slice(0, this.cursor) + shown + this.partial.slice(this.cursor + shown.length);
    this.cursor += shown.length;
  }

  /** Bytes the worker could not keep: said in the log, as a line of its own. */
  noteLost(count: number, time: number): void {
    if (count <= 0) return;
    this.lost += count;
    if (this.partial) this.endLine(time);
    this.push({
      text: `[${count} bytes lost: the sketch sends faster than they can be shown]`,
      time,
    });
    this.version++;
  }

  /**
   * The monitor's baud rate changed: what came before (often garbage whose "\n" was garbled too)
   * stays a line of its own instead of running into the readable text that follows.
   */
  breakLine(time: number): void {
    if (this.partial) this.endLine(time);
    this.decoder = new TextDecoder("utf-8", { fatal: false });
    this.version++;
  }

  clear(): void {
    this.clears++;
    this.lines.length = 0;
    this.partial = "";
    this.partialTime = 0;
    this.cursor = 0;
    this.escape = "";
    this.lost = 0;
    this.trimmed = 0;
    this.decoder = new TextDecoder("utf-8", { fatal: false });
    this.version++;
  }

  private endLine(time: number) {
    const line = { text: this.partial, time: this.partial ? this.partialTime : time };
    this.push(line);
    this.onLine?.(line.text, line.time);
    this.partial = "";
    this.cursor = 0;
    this.escape = "";
  }

  private push(line: SerialLine) {
    this.added++;
    this.lines.push(line);
    if (this.lines.length > MAX_LINES) {
      const extra = this.lines.length - MAX_LINES;
      this.lines.splice(0, extra);
      this.trimmed += extra;
    }
  }
}
