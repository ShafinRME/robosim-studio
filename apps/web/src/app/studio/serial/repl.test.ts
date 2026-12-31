import { describe, expect, it } from "vitest";
import { replKeys } from "./repl";
import { SerialLog } from "./serial-log";

describe("typing at the Python prompt", () => {
  it("sends a line as it is at >>> and to input()", () => {
    expect(replKeys(">>> ", "led.on()")).toBe("led.on()\r");
    expect(replKeys("Name? ", "Robo")).toBe("Robo\r");
    expect(replKeys(">>> ", "")).toBe("\r");
  });

  it("fits a block's lines to the indentation already there", () => {
    expect(replKeys("...     ", "print(i)")).toBe("print(i)\r");
    expect(replKeys("...     ", "    print(i)")).toBe("\b    print(i)\r");
    expect(replKeys("...         ", "else:")).toBe("\belse:\r");
    expect(replKeys("...         ", "")).toBe("\b\b\r");
    expect(replKeys("...     ", "elsewhere = 1")).toBe("elsewhere = 1\r");
  });
});

describe("the log as a terminal (MicroPython's line editor)", () => {
  const show = (...pieces: string[]) => {
    const log = new SerialLog();
    log.terminal = true;
    for (const text of pieces) {
      const bytes = [...new TextEncoder().encode(text)];
      log.append(
        bytes,
        bytes.map(() => 1),
        9600,
        null,
      );
    }
    return [...log.lines.map((line) => line.text), log.partial];
  };

  it("rubs out what backspace took back", () => {
    expect(show(">>> abc\b\u001b[K\b\u001b[KZ=3\r\n>>> ")).toEqual([">>> aZ=3", ">>> "]);
    expect(show("...     \b\b\b\b\u001b[K\r\n0\r\n")).toEqual(["... ", "0", ""]);
  });

  it("follows the cursor when it is moved, also over two pieces", () => {
    expect(show(">>> xy\u001b[", "2DAB")).toEqual([">>> AB"]);
  });

  it("shows what it does not know as pictures, never as commands", () => {
    expect(show("a\u0007b\u001b[31mc")).toEqual(["a␇bc"]);
  });
});
