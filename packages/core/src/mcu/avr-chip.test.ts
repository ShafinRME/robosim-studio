import { describe, expect, it } from "vitest";
import { AvrAssembler } from "./avr-asm";
import { createAvrChip, ChipError } from "./avr-chip";
import { boardById } from "./boards";
import { parseIntelHex } from "./hex";
import { BUILT_IN_PROGRAMS, blinkProgram, builtInProgram } from "./programs";

const UNO = boardById("arduino-uno")!;
const HZ = UNO.mcu.clockHz;

describe("AvrAssembler", () => {
  it("encodes as the AVR Instruction Set Manual says", () => {
    const asm = new AvrAssembler();
    asm.label("top").ldi(16, 0xff).out(0x3d, 16).sbi(0x04, 5).sts(0x6e, 16).subi(20, -3);
    asm.adiw(26, 1).movw(24, 26).cpc(17, 18).sei().reti().brlo("top").rjmp("top").jmp("top");
    const words = [...new Uint16Array(asm.bytes().buffer)];
    expect(words.map((w) => w.toString(16).padStart(4, "0"))).toEqual([
      "ef0f", // ldi r16, 0xff
      "bf0d", // out SPL, r16
      "9a25", // sbi DDRB, 5
      "9300",
      "006e", // sts TIMSK0, r16
      "5f4d", // subi r20, 0xfd
      "9611", // adiw r26, 1
      "01cd", // movw r24, r26
      "0712", // cpc r17, r18
      "9478", // sei
      "9518", // reti
      "f3a0", // brlo top (−12 words)
      "cff3", // rjmp top (−13)
      "940c",
      "0000", // jmp top
    ]);
  });

  it("refuses what the chip cannot encode", () => {
    expect(() => new AvrAssembler().ldi(15, 0)).toThrow(/r15/);
    expect(() => new AvrAssembler().adiw(20, 1)).toThrow(/r24/);
    expect(() => new AvrAssembler().rjmp("nowhere").bytes()).toThrow(/not defined/);
  });
});

// Seconds of emulated time: a few seconds of test time each (Vitest runs avr8js at ≈ 5–10 MHz).
describe("AVR chip (avr8js)", { timeout: 30_000 }, () => {
  const start = (bytes: Uint8Array) => createAvrChip(UNO, bytes);

  /** Runs `seconds` of Blink with `periodMs`, collecting D13's changes with their times. */
  function d13Edges(seconds: number, periodMs = 1000) {
    const chip = start(blinkProgram(periodMs));
    const edges: { mode: string; at: number }[] = [];
    while (chip.cycles < seconds * HZ) {
      const { changes } = chip.runTo(seconds * HZ, true);
      for (const change of changes) {
        if (change.pin === "D13") edges.push({ mode: change.mode, at: change.cycle / HZ });
      }
    }
    return edges;
  }

  it("runs the built-in Blink: D13 on at start, then changes every 1.000 s", () => {
    const edges = d13Edges(2.1);
    expect(edges.map((e) => e.mode)).toEqual([
      "output-low", // pinMode(13, OUTPUT): driven low first
      "output-high", // digitalWrite(13, HIGH)
      "output-low",
      "output-high",
    ]);
    expect(edges[1]!.at).toBeLessThan(1e-5); // within a few µs of reset
    // millis keeps the crystal's time like the Arduino core: each edge within 1.1 ms of n seconds.
    edges.slice(2).forEach((edge, n) => expect(Math.abs(edge.at - (n + 1))).toBeLessThan(1.1e-3));
  });

  it("keeps time to better than 0.1 % (no drift from edge to edge)", () => {
    // 250 ms Blink for 2 s: 8 changes; the last one at 2.000 s.
    const edges = d13Edges(2.1, 250).slice(2);
    expect(edges.length).toBe(8);
    edges.forEach((edge, n) => expect(Math.abs(edge.at - 0.25 * (n + 1))).toBeLessThan(1.1e-3));
    expect(Math.abs(edges.at(-1)!.at - 2) / 2).toBeLessThan(1e-3);
  });

  it("stops at the instruction that changed a pin, and runs to the target otherwise", () => {
    const chip = start(blinkProgram(1000));
    const first = chip.runTo(HZ, true);
    expect(first.changes).toEqual([{ pin: "D13", mode: "output-low", cycle: first.cycle }]);
    expect(chip.modes().get("D13")).toBe("output-low");
    const second = chip.runTo(HZ, true);
    expect(second.changes).toEqual([{ pin: "D13", mode: "output-high", cycle: second.cycle }]);
    const quiet = chip.runTo(chip.cycles + 1000); // the loop waits: nothing changes
    expect(quiet.changes).toEqual([]);
    expect(quiet.cycle).toBeGreaterThanOrEqual(second.cycle + 1000);
    expect(chip.modes().get("D12")).toBe("input");
  });

  it("restarts the program on reset while time goes on (the board's reset button)", () => {
    const chip = start(blinkProgram(1000));
    while (chip.cycles < 1.5 * HZ) chip.runTo(1.5 * HZ);
    chip.reset();
    expect(chip.cycles).toBeGreaterThanOrEqual(1.5 * HZ); // time did not go back
    expect(chip.modes().get("D13")).toBe("input"); // every pin an input after reset
    // The program starts again: D13 on at once, off one second after the reset.
    chip.runTo(chip.cycles + 1000);
    expect(chip.modes().get("D13")).toBe("output-high");
    while (chip.cycles < 2.49 * HZ) chip.runTo(2.49 * HZ);
    expect(chip.modes().get("D13")).toBe("output-high");
    while (chip.cycles < 2.51 * HZ) chip.runTo(2.51 * HZ);
    expect(chip.modes().get("D13")).toBe("output-low");
  });

  it("runs the built-in programs from their HEX text", () => {
    for (const program of BUILT_IN_PROGRAMS) {
      const parsed = parseIntelHex(program.hex(), UNO.mcu.flashBytes);
      expect(parsed.ok).toBe(true);
    }
    const parsed = parseIntelHex(builtInProgram("blink")!.hex(), UNO.mcu.flashBytes);
    if (!parsed.ok) throw new Error(parsed.message);
    const chip = createAvrChip(UNO, parsed.image.flash.subarray(0, parsed.image.end));
    while (chip.cycles < 1.01 * HZ) chip.runTo(1.01 * HZ);
    expect(chip.modes().get("D13")).toBe("output-low"); // off after the first second
  });

  it("refuses a program larger than the flash", () => {
    expect(() => createAvrChip(UNO, new Uint8Array(UNO.mcu.flashBytes + 2))).toThrow(ChipError);
  });
});
