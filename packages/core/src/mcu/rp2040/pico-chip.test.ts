import { beforeAll, describe, expect, it } from "vitest";
import type { McuChip } from "../avr-chip";
import { boardById } from "../boards";
import { LFS_BLOCK, littlefsImage } from "./littlefs";
import { createPicoChip } from "./pico-chip";
import { MICROPYTHON, picoFlash } from "./micropython";
import { firmwareForTests } from "./testing";

const PICO = boardById("raspberry-pi-pico")!;
const HZ = 125e6;

let firmware: Uint8Array;
beforeAll(async () => {
  firmware = await firmwareForTests();
});

/** A Pico with MicroPython and `script` as its main.py. */
function pico(script?: string): McuChip {
  const flash = picoFlash(
    firmware,
    script === undefined ? [] : [{ name: "main.py", content: script }],
  );
  if (!flash.ok) throw new Error(flash.message);
  return createPicoChip(PICO, flash.pieces);
}

const text = (chip: McuChip) => String.fromCharCode(...chip.takeSerial().bytes.map((b) => b.byte));
/** Runs for `seconds` more; analog inputs see `volts`. */
function forSeconds(chip: McuChip, seconds: number, volts = 0) {
  const end = chip.cycles + seconds * HZ;
  while (chip.cycles < end) {
    chip.runTo(end);
    if (chip.sampling()) chip.sample({ pin: volts, supply: 3.3, aref: 3.3 });
  }
}
const type = (chip: McuChip, line: string) =>
  chip.writeSerial([...`${line}\r\n`].map((c) => c.charCodeAt(0)));

describe("the Pico with MicroPython (ADR 041)", () => {
  it("starts to the prompt, on our own boot ROM", () => {
    const chip = pico();
    forSeconds(chip, 1.5);
    type(chip, "");
    forSeconds(chip, 0.05);
    const out = text(chip);
    expect(out).toContain(`MicroPython v${MICROPYTHON.version}`);
    expect(out).toContain("Raspberry Pi Pico with RP2040");
    expect(out.trimEnd().endsWith(">>>")).toBe(true);
  });

  it("answers at the prompt: numbers of every kind", () => {
    const chip = pico();
    forSeconds(chip, 1.5);
    type(chip, "");
    forSeconds(chip, 0.05);
    text(chip);
    const ask = (line: string) => {
      type(chip, line);
      forSeconds(chip, 0.1);
      return text(chip).split("\r\n")[1];
    };
    expect(ask("1.5*2.25, 1/3, 7//2, 2**70")).toBe(
      "(3.375, 0.33333334, 3, 1180591620717411303424)",
    );
    expect(ask("int(3.99), int(-3.99), round(2.5), -7//2, -7.5//2")).toBe("(3, -3, 2, -4, -4.0)");
    expect(ask("float('nan')==1, 1e39, -1e39, 1.0<2.0, 2.0<=1.0, 3.0==3.0")).toBe(
      "(False, inf, -inf, True, False, True)",
    );
    const answer = ask("import math; math.sin(1), math.sqrt(2), math.exp(1), math.atan2(1,-1)");
    const wanted = [Math.sin(1), Math.SQRT2, Math.E, (3 * Math.PI) / 4];
    answer!
      .slice(1, -1)
      .split(", ")
      .forEach((x, i) => expect(Number(x)).toBeCloseTo(wanted[i]!, 6));
    expect(ask("machine.freq() if 'machine' in globals() else __import__('machine').freq()")).toBe(
      "125000000",
    );
  }, 20_000);

  it("runs main.py from the board's own file system: the LED blinks to time", () => {
    const chip = pico(
      [
        "from machine import Pin",
        "from time import sleep",
        'led = Pin("LED", Pin.OUT)',
        "while True:",
        "    led.toggle()",
        "    sleep(0.5)",
      ].join("\n"),
    );
    const edges: [string, number][] = [];
    while (chip.time < 3.2) {
      for (const change of chip.runTo(3.2 * HZ, true).changes)
        if (change.pin === "GP25") edges.push([change.mode, change.cycle / HZ]);
    }
    const toggles = edges.filter(([mode]) => mode.startsWith("output")).slice(-5);
    expect(toggles).toHaveLength(5);
    for (let i = 1; i < toggles.length; i++) {
      expect(toggles[i]![0]).not.toBe(toggles[i - 1]![0]);
      // sleep(0.5) and a few lines of Python: within 0.2 ms.
      expect(toggles[i]![1] - toggles[i - 1]![1]).toBeGreaterThan(0.5);
      expect(toggles[i]![1] - toggles[i - 1]![1]).toBeLessThan(0.5002);
    }
    // The first change comes soon after power-on.
    expect(edges[0]![1]).toBeLessThan(0.5);
  });

  it("reads its pins with their pulls and keeps files over a reset", () => {
    const chip = pico(
      [
        "from machine import Pin",
        "import time, os",
        "time.sleep(1.2)",
        "b = Pin(14, Pin.IN, Pin.PULL_UP)",
        "print('files', os.listdir())",
        "print('up', b.value())",
        "open('note.txt', 'w').write('kept')",
        "time.sleep(0.2)",
        "print('down', b.value())",
      ].join("\n"),
    );
    chip.setInput("GP14", true);
    forSeconds(chip, 1.45);
    expect(chip.modes().get("GP14")).toBe("input-pullup");
    chip.setInput("GP14", false);
    forSeconds(chip, 0.4);
    expect(text(chip)).toMatch(/files \['main\.py'\]\r\nup 1\r\ndown 0/);
    const before = chip.time;
    chip.reset();
    expect(chip.time).toBeCloseTo(before, 9);
    expect(chip.modes().get("GP14")).toBe("input-pulldown"); // every pin after a reset
    forSeconds(chip, 1.8);
    expect(text(chip)).toContain("files ['main.py', 'note.txt']");
  }, 20_000);

  it("sends what a program prints in its first milliseconds, and all of it", () => {
    const chip = pico("for i in range(200):\n    print('line', i)\n");
    forSeconds(chip, 0.8);
    const lines = text(chip).split("\r\n");
    expect(lines.slice(0, 200)).toEqual(Array.from({ length: 200 }, (_, i) => `line ${i}`));
    expect(lines.at(-1)).toBe(">>> ");
  }, 20_000);

  it("stops a program with Ctrl+C and starts it again with Ctrl+D", () => {
    const chip = pico(
      "from machine import Pin\nprint('begin')\nled = Pin('LED', Pin.OUT)\nwhile True:\n    led.toggle()\n",
    );
    forSeconds(chip, 0.2);
    expect(text(chip)).toBe("begin\r\n");
    chip.writeSerial([3]);
    forSeconds(chip, 0.1);
    expect(text(chip)).toMatch(
      /File "main\.py", line 5, in <module>\r\nKeyboardInterrupt[^]*>>> $/,
    );
    type(chip, "led.value(1); led.value()");
    forSeconds(chip, 0.05);
    expect(text(chip)).toContain("\r\n1\r\n>>> ");
    for (let again = 0; again < 2; again++) {
      chip.writeSerial([3, 3, 4]);
      forSeconds(chip, 0.4);
      expect(text(chip)).toMatch(/begin\r\n$/);
    }
  }, 30_000);

  it("starts again by machine.reset()", () => {
    const chip = pico(
      "import machine, time\ntime.sleep(0.9)\nprint('hello')\ntime.sleep(0.1)\nmachine.reset()",
    );
    forSeconds(chip, 3);
    expect(text(chip).match(/hello/g)?.length).toBeGreaterThanOrEqual(2);
  }, 20_000);

  it("says where a program went wrong", () => {
    const chip = pico("import time\ntime.sleep(1)\nx = 1\nprint(y)\n");
    forSeconds(chip, 1.6);
    const out = text(chip);
    expect(out).toContain('File "main.py", line 4, in <module>');
    expect(out).toContain("NameError: name 'y' isn't defined");
  });

  it("holds a longer program than one block of the disk", () => {
    const filler = Array.from({ length: 400 }, (_, i) => `v${i} = ${i} # some more text`).join(
      "\n",
    );
    expect(filler.length).toBeGreaterThan(2 * LFS_BLOCK);
    const chip = pico(`import time\ntime.sleep(1)\n${filler}\nprint('sum', v0 + v399)`);
    forSeconds(chip, 2);
    expect(text(chip)).toContain("sum 399");
  }, 20_000);
});

describe("the board's file system (littlefs)", () => {
  it("refuses what does not fit", () => {
    expect(() =>
      littlefsImage([{ name: "big.py", content: new Uint8Array(5 * LFS_BLOCK) }], 4),
    ).toThrow(/do not fit/);
  });
});

describe("pins that work beside the program (ADR 042 §6)", () => {
  it("an interrupt comes only when the level changes, not when it is set again", () => {
    const chip = pico(`from machine import Pin
from time import sleep
n = 0
def press(pin):
    global n
    n += 1
button = Pin(14, Pin.IN)
button.irq(press, Pin.IRQ_FALLING)
while True:
    print("n", n)
    sleep(0.05)
`);
    chip.setInput("GP14", true);
    forSeconds(chip, 1);
    expect(text(chip).trimEnd().split("\r\n").at(-1)).toBe("n 0");
    for (const level of [true, false, false, false]) {
      chip.setInput("GP14", level);
      forSeconds(chip, 0.06);
    }
    forSeconds(chip, 0.1);
    expect(text(chip).trimEnd().split("\r\n").at(-1)).toBe("n 1");
  });

  it("a PIO program written in Python keeps exact time", () => {
    const chip = pico(`import rp2
from machine import Pin

@rp2.asm_pio(set_init=rp2.PIO.OUT_LOW)
def square():
    wrap_target()
    set(pins, 1) [3]
    set(pins, 0) [5]
    wrap()

rp2.StateMachine(0, square, freq=100_000, set_base=Pin(15)).active(1)
`);
    forSeconds(chip, 0.8);
    chip.takePins();
    forSeconds(chip, 0.01);
    const { pins, cycles } = chip.takePins();
    const at = cycles.filter((_, i) => chip.pins[pins[i]!]!.id === "GP15");
    expect(at.length).toBeGreaterThanOrEqual(199);
    // 4 and 6 cycles of 100 kHz, in ticks of 125 MHz.
    const lengths = new Set(at.slice(1).map((cycle, i) => cycle - at[i]!));
    expect([...lengths].sort((a, b) => a - b)).toEqual([5000, 7500]);
  });
});
