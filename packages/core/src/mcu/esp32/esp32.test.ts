import { describe, expect, it } from "vitest";
import { ChipError } from "../avr-chip";
import { Esp32Chip } from "./esp32-chip";
import { loadEsp32Module, MAX_MODULE_BYTES, memoryLimit } from "./module";
import { esp32Sketch } from "./testing";

async function start(name: string) {
  let text = "";
  const pins: [number, 0 | 1 | null, number][] = [];
  const chip = new Esp32Chip(await esp32Sketch(name), {
    onSerial: (bytes) => (text += String.fromCharCode(...bytes)),
    onPin: (pin, level, timeUs) => pins.push([pin, level, timeUs]),
  });
  return { chip, text: () => text, pins };
}

/** A small module by hand: one import, and a memory with these limits. */
function moduleWith(from: string, name: string, memory: number[] = [1, 1, 1]): Uint8Array {
  const text = (value: string) => [value.length, ...[...value].map((c) => c.charCodeAt(0))];
  const section = (id: number, body: number[]) => [id, body.length, ...body];
  return new Uint8Array([
    ...[0, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
    ...section(1, [1, 0x60, 0, 0]),
    ...section(2, [1, ...text(from), ...text(name), 0, 0]),
    ...section(5, [1, ...memory]),
  ]);
}

describe("virtual ESP32: time", () => {
  it("prints to Serial, and delay() is exact", async () => {
    const { chip, text } = await start("hello");
    chip.runUntil(999_000);
    expect(text()).toBe("Hello from the ESP32\r\nloop 0 at 0 ms\r\n");
    chip.runUntil(3_500_000);
    expect(text()).toBe(
      "Hello from the ESP32\r\nloop 0 at 0 ms\r\nloop 1 at 1000 ms\r\nloop 2 at 2000 ms\r\nloop 3 at 3000 ms\r\n",
    );
    expect(chip.timeUs).toBe(3_500_000);
  });

  it("gives the same run in small steps and in one", async () => {
    const one = await start("flood");
    const many = await start("flood");
    one.chip.runUntil(50_000);
    for (let us = 100; us <= 50_000; us += 100) many.chip.runUntil(us);
    expect(many.text().slice(0, 500)).toBe(one.text().slice(0, 500));
    expect(Math.abs(many.text().length - one.text().length)).toBeLessThan(10);
  });

  it("waits and measures in a global object, before setup()", async () => {
    const { chip, text } = await start("early");
    chip.runUntil(1_000_000);
    const [early, short, long] = text().split("\r\n");
    expect(parseInt(early!)).toBe(5000);
    expect(parseInt(short!)).toBeGreaterThanOrEqual(250);
    expect(parseInt(short!)).toBeLessThan(252);
    expect(long).toBe(`${"x".repeat(300)}|3.142`); // longer than the port's buffer
  });

  it("an endless loop without delay() gives control back on time", async () => {
    const { chip, text } = await start("endless");
    for (let ms = 1; ms <= 200; ms++) {
      chip.runUntil(ms * 1000);
      expect(chip.timeUs).toBeGreaterThanOrEqual(ms * 1000);
      expect(chip.timeUs).toBeLessThan(ms * 1000 + 1);
    }
    expect(text()).toBe("waiting for something that never comes\r\n");
  });
});

describe("virtual ESP32: serial port", () => {
  it("is silent before begin() and as slow as its baud rate", async () => {
    const { chip, text } = await start("flood");
    chip.runUntil(1_000_000);
    expect(text().startsWith("0\r\n1\r\n2\r\n")).toBe(true);
    // 115200 baud: 11520 bytes in a second, and what is still in the 128-byte buffer.
    expect(text().length).toBeGreaterThan(11_500);
    expect(text().length).toBeLessThan(11_520 + 140);
  });
});

const bytes = (text: string) => new Uint8Array([...text].map((c) => c.charCodeAt(0)));

describe("virtual ESP32: pins", () => {
  it("Blink switches GPIO 2 every 500 ms", async () => {
    const { chip, pins } = await start("blink");
    chip.runUntil(1_700_000);
    expect(pins.map(([pin, level, us]) => [pin, level, Math.round(us / 1000)])).toEqual([
      [2, 0, 0],
      [2, 1, 0],
      [2, 0, 500],
      [2, 1, 1000],
      [2, 0, 1500],
    ]);
    // Within 10 µs also after three changes.
    expect(pins.at(-1)![2] - 1_500_000).toBeLessThan(10);
  });

  it("reads a button with the pull-up, and an open-drain pin only pulls down", async () => {
    const { chip, text, pins } = await start("input");
    chip.runUntil(50_000);
    expect(text()).toBe("pulled up\r\n");
    chip.setInput(4, 0);
    chip.runUntil(100_000);
    chip.setInput(4, null);
    chip.runUntil(150_000);
    expect(text()).toBe("pulled up\r\npressed\r\nreleased\r\n");
    expect(pins.filter(([pin]) => pin === 5).map(([, level]) => level)).toEqual([0, null, 0, null]);
  });
});

describe("virtual ESP32: text and Serial input", () => {
  it("writes numbers and text as the Arduino language does", async () => {
    const { chip, text } = await start("text");
    chip.runUntil(1_000_000);
    expect(text().replaceAll("\r\n", "\n").trimEnd().split("\n")).toEqual([
      "Hello 42 3.14 x",
      "FF,101,-7,2.500",
      "The quick brown fox|19|4|-1|17",
      "quick|fox|T|h",
      "THE SLOW BROWN FOX",
      "THE BROWN FOX|111",
      "12|-3.25|0",
      "compared",
      "3.14 3.1416 C8 FFFFFFFF 1 A flash",
      "65",
      "4000000000",
      "-9000000000",
      "nan",
      "printf works 002.2",
      "127 50 90",
      "255 7 3.142 25",
      "1 1024 18 52",
      "    3.14",
      "-255",
      "ff",
      "random ok",
      "125",
      "ESP32-D0WD-V3 2 240",
    ]);
  });

  it("reads lines and numbers as they arrive, and restarts", async () => {
    const { chip, text } = await start("input");
    chip.sendSerial(bytes("too early\n"));
    chip.runUntil(10_000);
    chip.sendSerial(bytes("hello\n"));
    chip.runUntil(11_000); // 9600 baud: one byte has arrived
    expect(text()).toBe("pulled up\r\n");
    chip.runUntil(100_000);
    expect(text()).toBe("pulled up\r\nline hello\r\n");
    chip.sendSerial(bytes("n -42, 3.75\n"));
    chip.runUntil(1_200_000);
    expect(text()).toContain("number -42 3.75\r\n");
    chip.sendSerial(bytes("restart\n"));
    chip.runUntil(1_300_000);
    expect(text().endsWith("line restart\r\n")).toBe(true);
    chip.runUntil(2_000_000);
    expect(text().endsWith("line restart\r\npulled up\r\n")).toBe(true);
  });
});

describe("virtual ESP32: safety", () => {
  it("reports a crash in words, and stays stopped", async () => {
    const { chip, text } = await start("crash");
    expect(() => chip.runUntil(1e9)).toThrow(/^The sketch crashed: its stack is full/);
    expect(() => chip.runUntil(2e9)).toThrow(ChipError);
    expect(text()).toBe("before the crash\r\n");
  });

  it("says it when a pointer leaves the memory", async () => {
    const { chip, text } = await start("pointer");
    expect(() => chip.runUntil(1e6)).toThrow(/^The sketch crashed: it used an address outside/);
    expect(text()).toBe("before the crash\r\n");
  });

  it("refuses a module that asks for anything we do not give", () => {
    expect(() => loadEsp32Module(moduleWith("env", "fetch"))).toThrow(
      'The program asks for "env.fetch", which the virtual ESP32 does not have.',
    );
    expect(() => loadEsp32Module(moduleWith("robosim", "open"))).toThrow('"robosim.open"');
    expect(() => loadEsp32Module(moduleWith("wasi_snapshot_preview1", "path_open"))).toThrow(
      '"wasi_snapshot_preview1.path_open"',
    );
    // A name made to look like markup is not shown as it is.
    expect(() => loadEsp32Module(moduleWith("env", "<img>"))).toThrow('"env.?img?"');
  });

  it("refuses what is not one of our programs", async () => {
    const hello = await esp32Sketch("hello");
    expect(() => loadEsp32Module(moduleWith("robosim", "wait"))).toThrow(/damaged/);
    expect(() => loadEsp32Module(new Uint8Array())).toThrow(/damaged/);
    expect(() => loadEsp32Module(hello.slice(0, 5000))).toThrow(/damaged/);
    expect(() => loadEsp32Module(new Uint8Array(MAX_MODULE_BYTES + 1))).toThrow(/4 MB/);
  });

  it("knows the upper limit of a module's memory, and refuses more than 1 MB", async () => {
    const hello = await esp32Sketch("hello");
    expect(memoryLimit(hello)).toBe(16);
    expect(memoryLimit(moduleWith("a", "b", [1, 1, 0x80, 0x02]))).toBe(256);
    expect(memoryLimit(moduleWith("a", "b", [0, 1]))).toBeNull(); // none

    // The same program with a larger limit in its memory section: 16 pages (05 04 01 01 10 10) → 17.
    const at = hello.findIndex((_, i) =>
      [5, 4, 1, 1, 16, 16].every((byte, k) => hello[i + k] === byte),
    );
    expect(at).toBeGreaterThan(0);
    const larger = hello.slice();
    larger[at + 5] = 17;
    expect(() => loadEsp32Module(larger)).toThrow(/more than 1024 KB/);
  });
});
