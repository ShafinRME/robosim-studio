import { describe, expect, it } from "vitest";
import { TracebackReader, placeOf } from "./traceback";

const read = (text: string) => {
  const reader = new TracebackReader();
  return text
    .split("\n")
    .map((line) => reader.read(line))
    .filter((error) => error !== null);
};

describe("Python's error reports in the output", () => {
  it("finds the message and the way to it", () => {
    const [error] = read(
      `hello
Traceback (most recent call last):
  File "main.py", line 12, in <module>
  File "motor.py", line 4, in start
NameError: name 'speeed' isn't defined
MicroPython v1.29.0`,
    );
    expect(error).toEqual({
      frames: [
        { file: "main.py", line: 12, where: "<module>" },
        { file: "motor.py", line: 4, where: "start" },
      ],
      message: "NameError: name 'speeed' isn't defined",
    });
    expect(placeOf(error!, ["main.py", "motor.py"])).toMatchObject({ file: "motor.py", line: 4 });
    // An error inside a library: the person's own line that led there.
    expect(placeOf(error!, ["main.py"])).toMatchObject({ file: "main.py", line: 12 });
    expect(placeOf(error!, [])).toBeNull();
  });

  it("reads a syntax error, which names no function", () => {
    const [error] = read(
      'Traceback (most recent call last):\n  File "main.py", line 3\nSyntaxError: invalid syntax',
    );
    expect(error?.frames).toEqual([{ file: "main.py", line: 3, where: null }]);
  });

  it("does not take Ctrl+C, or a program's own text, for an error", () => {
    expect(
      read(
        'Traceback (most recent call last):\n  File "main.py", line 5, in <module>\nKeyboardInterrupt: ',
      ),
    ).toEqual([]);
    expect(read('  File "main.py", line 5, in <module>\nNameError: x')).toEqual([]);
  });
});
