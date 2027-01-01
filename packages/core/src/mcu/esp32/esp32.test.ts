import { describe, expect, it } from "vitest";
import { ChipError } from "../avr-chip";
import { Esp32Chip } from "./esp32-chip";
import { loadEsp32Module, MAX_MODULE_BYTES, memoryLimit } from "./module";
import { esp32Sketch } from "./testing";

async function start(name: string) {
  let text = "";
  const chip = new Esp32Chip(await esp32Sketch(name), {
    onSerial: (bytes) => (text += String.fromCharCode(...bytes)),
  });
  return { chip, text: () => text };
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
