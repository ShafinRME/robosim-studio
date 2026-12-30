/**
 * Reads Python's error reports out of a board's output (ADR 041 §7), line by line:
 *
 *     Traceback (most recent call last):
 *       File "main.py", line 12, in <module>
 *       File "motor.py", line 4, in start
 *     NameError: name 'speeed' isn't defined
 */
export type PythonFrame = {
  readonly file: string;
  readonly line: number;
  /** The function, or null (a syntax error names none). */
  readonly where: string | null;
};
export type PythonError = {
  /** From the program's beginning to where it went wrong. */
  readonly frames: readonly PythonFrame[];
  /** "NameError: name 'speeed' isn't defined". */
  readonly message: string;
};

const HEAD = "Traceback (most recent call last):";
const FRAME = /^ {2}File "([^"]{1,128})", line (\d{1,7})(?:, in (.{1,128}))?$/;
/** Deeper reports are cut by MicroPython itself; this only bounds what is kept. */
const MAX_FRAMES = 64;

export class TracebackReader {
  private frames: PythonFrame[] | null = null;

  /** Takes the next finished line; returns the error it completes, if any. */
  read(line: string): PythonError | null {
    if (line.endsWith(HEAD)) {
      this.frames = [];
      return null;
    }
    const { frames } = this;
    if (!frames) return null;
    const frame = FRAME.exec(line);
    if (frame) {
      if (frames.length < MAX_FRAMES)
        frames.push({ file: frame[1]!, line: Number(frame[2]), where: frame[3] ?? null });
      return null;
    }
    this.frames = null;
    // Ctrl+C is the person's own doing.
    if (frames.length === 0 || line.startsWith("KeyboardInterrupt")) return null;
    return { frames, message: line.trim() };
  }
}

/** Where to look: the innermost place in one of the person's own files. */
export function placeOf(error: PythonError, files: readonly string[]): PythonFrame | null {
  return error.frames.findLast((frame) => files.includes(frame.file)) ?? null;
}
