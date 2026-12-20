import { describe, expect, it } from "vitest";
import { MAX_LINES, MAX_LINE_CHARS, SerialLog, baudMatches } from "./serial-log";

const bytes = (text: string) => [...new TextEncoder().encode(text)];
const times = (n: number, start = 0) => Array.from({ length: n }, (_, i) => start + i * 0.001);
const feed = (log: SerialLog, text: string, monitor = 9600, sketch: number | null = 9615) => {
  const b = bytes(text);
  log.append(b, times(b.length), monitor, sketch);
};

describe("serial log", () => {
  it("makes lines of Serial.println output (\\r\\n), keeping the partial one", () => {
    const log = new SerialLog();
    feed(log, "Hello\r\nCount: 1\r\nCount: 2");
    expect(log.lines.map((l) => l.text)).toEqual(["Hello", "Count: 1"]);
    expect(log.partial).toBe("Count: 2");
    feed(log, "\r\n");
    expect(log.lines.at(-1)?.text).toBe("Count: 2");
    expect(log.partial).toBe("");
  });

  it("gives each line the time of its first byte", () => {
    const log = new SerialLog();
    log.append(bytes("ab\ncd\n"), [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], 9600, 9615);
    expect(log.lines).toEqual([
      { text: "ab", time: 0.1 },
      { text: "cd", time: 0.4 },
    ]);
  });

  it("decodes UTF-8 split between two chunks, and shows control characters as pictures", () => {
    const log = new SerialLog();
    const degree = bytes("21.5 °C\n"); // "°" is two bytes
    const cut = degree.indexOf(0xb0);
    log.append(degree.slice(0, cut), times(cut), 9600, 9615);
    log.append(degree.slice(cut), times(degree.length - cut), 9600, 9615);
    expect(log.lines.at(-1)?.text).toBe("21.5 °C");
    feed(log, "a\u0007b\tc\u0000\n");
    expect(log.lines.at(-1)?.text).toBe("a␇b\tc␀");
  });

  it("reads garbage at the wrong baud rate, as a real monitor does", () => {
    expect(baudMatches(9600, 9615)).toBe(true);
    expect(baudMatches(115200, 9615)).toBe(false);
    const log = new SerialLog();
    feed(log, "Hello\n", 115200, 9615);
    expect(log.partial + log.lines.map((l) => l.text).join("")).not.toContain("Hello");
    const again = new SerialLog();
    feed(again, "Hello\n", 115200, 9615);
    expect(again.partial).toBe(log.partial); // the same garbage every time
  });

  it("starts a fresh line when the monitor's baud rate changes", () => {
    const log = new SerialLog();
    feed(log, "abc\n", 115200, 9615); // garbled, its "\n" too: no line ends
    expect(log.lines).toHaveLength(0);
    log.breakLine(0.5);
    feed(log, "abc\n", 9600, 9615);
    expect(log.lines).toHaveLength(2);
    expect(log.lines[1]?.text).toBe("abc");
    expect(log.lines[0]?.text).not.toContain("abc");
  });

  it("stays bounded: long lines are cut, the oldest lines dropped and counted", () => {
    const log = new SerialLog();
    feed(log, "x".repeat(MAX_LINE_CHARS + 5));
    expect(log.lines[0]?.text).toHaveLength(MAX_LINE_CHARS);
    expect(log.partial).toBe("xxxxx");
    const many = new SerialLog();
    feed(many, "n\n".repeat(MAX_LINES + 10));
    expect(many.lines).toHaveLength(MAX_LINES);
    expect(many.trimmed).toBe(10);
  });

  it("says when bytes were lost, and clears", () => {
    const log = new SerialLog();
    feed(log, "half");
    log.noteLost(300, 1.5);
    expect(log.lines.map((l) => l.text)).toEqual([
      "half",
      "[300 bytes lost: the sketch sends faster than they can be shown]",
    ]);
    const before = log.version;
    log.clear();
    expect(log.lines).toEqual([]);
    expect(log.partial).toBe("");
    expect(log.version).toBeGreaterThan(before);
  });
});
