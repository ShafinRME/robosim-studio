import { describe, expect, it } from "vitest";
import { Esp32Chip } from "./esp32-chip";
import { esp32Sketch } from "./testing";

/** Our own servo library for the ESP32 (ADR 046 §7), compiled: what it answers, and its pulses. */
describe("ESP32Servo", () => {
  it("does what the documentation of the library says", async () => {
    let text = "";
    const rises: number[] = [];
    const pulses: { at: number; us: number }[] = [];
    const chip = new Esp32Chip(await esp32Sketch("servo"), {
      onSerial: (bytes) => (text += String.fromCharCode(...bytes)),
      onPin: (pin, level, us) => {
        if (pin !== 18) return;
        if (level === 1) rises.push(us);
        else if (rises.length > pulses.length)
          pulses.push({ at: rises.at(-1)!, us: us - rises.at(-1)! });
      },
    });
    chip.runUntil(600_000);
    expect(text.split("\r\n").join("\n").trim().split("\n")).toEqual([
      "before 0",
      "attach 1",
      "middle 1500",
      "read 180",
      "300 180",
      "1000 1000",
      "2450 2400",
      "b 1500",
      "input only 0",
      "sixteen at most, and one is in use: 15",
      "after 0",
    ]);
    const during = (from: number, to: number) =>
      pulses.filter(({ at }) => at > from * 1000 && at < to * 1000).map(({ us }) => us);
    // 1500 µs until something is written, then 0° and 180°: 50 times a second, in steps of 0.3 µs.
    for (const [from, to, us] of [
      [0, 100, 1500],
      [121, 200, 544],
      [221, 300, 2400],
    ] as const) {
      expect(during(from, to).length).toBeGreaterThanOrEqual(3);
      for (const width of during(from, to)) expect(Math.abs(width - us)).toBeLessThan(0.2);
    }
    expect(rises[2]! - rises[1]!).toBeCloseTo(20_000, 3);
    expect(chip.modeOf(18)).toBe("input"); // detach() lets go
    expect(chip.pwmProblems.map(({ key }) => key)).toEqual(["input-only:34", "channels"]);
  });
});
