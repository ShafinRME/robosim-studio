import { describe, expect, it } from "vitest";
import { AvrAssembler } from "./avr-asm";
import { createAvrChip, type AvrChip } from "./avr-chip";
import { boardById } from "./boards";
import {
  FADE_DELAY_MS,
  FADE_STEP,
  MELODY_NOTES,
  blinkProgram,
  fadeProgram,
  melodyProgram,
  toneTimer2,
} from "./programs";

/** PWM from the three timers (ADR 034): analogWrite's pins drive the circuit at their exact cycle. */

const UNO = boardById("arduino-uno")!;
const HZ = UNO.mcu.clockHz;

// Data addresses (ATmega328P datasheet 14–18).
const TCCR0A = 0x44;
const TCCR0B = 0x45;
const OCR0A = 0x47;
const OCR0B = 0x48;
const TCCR1A = 0x80;
const TCCR1B = 0x81;
const OCR1AL = 0x88;
const OCR1AH = 0x89;
const OCR1BL = 0x8a;
const OCR1BH = 0x8b;
const TCCR2A = 0xb0;
const TCCR2B = 0xb1;
const OCR2A = 0xb3;
const OCR2B = 0xb4;
const DDRB = 0x24;
const DDRD = 0x2a;

/** The timers as the Arduino core's `init()` leaves them, then analogWrite on every PWM pin. */
function analogWriteAll(values: Record<"D3" | "D5" | "D6" | "D9" | "D10" | "D11", number>) {
  const asm = new AvrAssembler();
  const set = (address: number, value: number) => asm.ldi(16, value).sts(address, 16);
  set(TCCR0A, 0b0000_0011); // Timer0: fast PWM
  set(TCCR0B, 0b011); // clk / 64
  set(TCCR1A, 0b0000_0001); // Timer1: phase-correct 8-bit
  set(TCCR1B, 0b011); // clk / 64
  set(TCCR2A, 0b0000_0001); // Timer2: phase-correct
  set(TCCR2B, 0b100); // clk / 64 (Timer2's own prescaler bits)
  set(DDRB, 0b0000_1110); // D9, D10, D11 outputs
  set(DDRD, 0b0110_1000); // D3, D5, D6 outputs
  set(OCR0A, values.D6);
  set(OCR0B, values.D5);
  set(OCR1AH, 0);
  set(OCR1AL, values.D9);
  set(OCR1BH, 0);
  set(OCR1BL, values.D10);
  set(OCR2A, values.D11);
  set(OCR2B, values.D3);
  set(TCCR0A, 0b1010_0011); // COM0A1 | COM0B1: D6, D5
  set(TCCR1A, 0b1010_0001); // COM1A1 | COM1B1: D9, D10
  set(TCCR2A, 0b1010_0001); // COM2A1 | COM2B1: D11, D3
  asm.label("idle").rjmp("idle");
  return asm.bytes();
}

/** Every drive change of `pins` from `from` to `to` seconds, as the circuit would receive them. */
function edges(chip: AvrChip, to: number) {
  const out = new Map<string, { t: number; high: boolean }[]>();
  const end = Math.round(to * HZ);
  while (chip.cycles < end) {
    for (const change of chip.runTo(end, true).changes) {
      const list = out.get(change.pin) ?? [];
      list.push({ t: change.cycle / HZ, high: change.mode === "output-high" });
      out.set(change.pin, list);
    }
  }
  return out;
}

/** Frequency and duty of one pin's edges after `settle` seconds. */
function measure(list: readonly { t: number; high: boolean }[], settle: number) {
  const rises = list.filter((e) => e.high && e.t >= settle).map((e) => e.t);
  const first = rises[0]!;
  const last = rises.at(-1)!;
  const period = (last - first) / (rises.length - 1);
  let high = 0;
  for (let i = 0; i < list.length - 1; i++) {
    const e = list[i]!;
    if (e.t < first || e.t >= last || !e.high) continue;
    high += list[i + 1]!.t - e.t;
  }
  return { frequency: 1 / period, duty: high / (last - first) };
}

describe("PWM (analogWrite) from the timers", () => {
  it("drives all six PWM pins at Arduino's frequencies and duties", () => {
    const values = { D3: 32, D5: 64, D6: 128, D9: 192, D10: 1, D11: 254 };
    const chip = createAvrChip(UNO, analogWriteAll(values));
    const all = edges(chip, 0.05);
    // Timer0 (D5, D6): fast PWM, 16 MHz / 64 / 256 = 976.6 Hz. The datasheet has HIGH for
    // (value + 1) / 256; avr8js gives value / 256, one timer tick (4 µs, 0.4 %) short (ADR 034 §2).
    // Timers 1 and 2 (D9, D10, D11, D3): phase-correct, 16 MHz / 64 / 510 = 490.2 Hz, value / 255.
    const expected = {
      D5: { frequency: 976.5625, duty: 64 / 256 },
      D6: { frequency: 976.5625, duty: 128 / 256 },
      D3: { frequency: HZ / 64 / 510, duty: 32 / 255 },
      D9: { frequency: HZ / 64 / 510, duty: 192 / 255 },
      D10: { frequency: HZ / 64 / 510, duty: 1 / 255 },
      D11: { frequency: HZ / 64 / 510, duty: 254 / 255 },
    };
    for (const [pin, want] of Object.entries(expected)) {
      const got = measure(all.get(pin) ?? [], 0.005);
      expect(got.frequency, pin).toBeCloseTo(want.frequency, 1);
      expect(Math.abs(got.duty - want.duty), pin).toBeLessThan(0.002);
    }
    // Pins without a timer never change.
    expect(all.has("D13")).toBe(false);
  });

  it("switches at the cycle the timer does: a 1/255 pulse is 128 cycles (8 µs) wide", () => {
    const chip = createAvrChip(UNO, analogWriteAll({ D3: 1, D5: 1, D6: 1, D9: 1, D10: 1, D11: 1 }));
    const list = edges(chip, 0.02).get("D9")!;
    const widths: number[] = [];
    for (let i = 0; i < list.length - 1; i++) {
      if (list[i]!.high) widths.push(Math.round((list[i + 1]!.t - list[i]!.t) * HZ));
    }
    expect(widths.length).toBeGreaterThan(5);
    for (const width of widths) expect(Math.abs(width - 128)).toBeLessThanOrEqual(4);
  });
});

describe("built-in Fade", () => {
  it("fades D9 like the Arduino example: duty steps of 5/255 every 30 ms, 0 → 255 → 0", () => {
    const chip = createAvrChip(UNO, fadeProgram());
    const list = edges(chip, 3.2).get("D9")!;
    // Mean duty over each 30 ms step: 9 whole PWM periods (18.4 ms) inside it, away from its change.
    const dutyAt = (step: number) => {
      const from = step * FADE_DELAY_MS * 1e-3 + 0.005;
      const to = from + 9 / (HZ / 64 / 510);
      let high = 0;
      let level = false;
      let at = from;
      for (const e of list) {
        if (e.t <= from) {
          level = e.high;
          continue;
        }
        if (e.t >= to) break;
        if (level) high += e.t - at;
        level = e.high;
        at = e.t;
      }
      if (level) high += to - at;
      return high / (to - from);
    };
    expect(dutyAt(0)).toBe(0); // analogWrite(9, 0): LOW
    expect(dutyAt(1)).toBeCloseTo(5 / 255, 2);
    expect(dutyAt(25)).toBeCloseTo(125 / 255, 2);
    expect(dutyAt(50)).toBeCloseTo(250 / 255, 2);
    expect(dutyAt(51)).toBe(1); // analogWrite(9, 255): HIGH, no edges
    expect(dutyAt(52)).toBeCloseTo(250 / 255, 2);
    expect(dutyAt(101)).toBeCloseTo(5 / 255, 2);
    expect(dutyAt(102)).toBe(0); // back at 0: the next round starts
    expect(FADE_STEP).toBe(5);
  }, 30_000);

  it("keeps millis (Timer0) on time: Blink still changes D13 at exactly 1 s and 2 s", () => {
    // Blink still toggles D13 at exactly 1 s with Timer0 running beside it.
    const chip = createAvrChip(UNO, blinkProgram(1000));
    const list = edges(chip, 2.1).get("D13")!;
    const toggles = list.filter((e) => e.t > 0.001).map((e) => e.t);
    expect(toggles[0]).toBeCloseTo(1.0, 2);
    expect(toggles[1]).toBeCloseTo(2.0, 2);
  }, 30_000);

  it("rejects a step that would never reach 255 exactly", () => {
    expect(() => fadeProgram(7)).toThrow(RangeError);
  });
});

describe("what the timers drive (the Inspector's PWM line)", () => {
  it("names every PWM pin with its frequency, duty and value", () => {
    const values = { D3: 32, D5: 64, D6: 128, D9: 192, D10: 1, D11: 254 };
    const chip = createAvrChip(UNO, analogWriteAll(values));
    chip.runTo(Math.round(0.002 * HZ));
    const outputs = new Map(chip.timerOutputs().map((o) => [o.pin, o]));
    expect([...outputs.keys()].sort()).toEqual(["D10", "D11", "D3", "D5", "D6", "D9"]);
    expect(outputs.get("D9")).toMatchObject({ kind: "pwm", value: 192 });
    expect(outputs.get("D9")!.frequency).toBeCloseTo(490.196, 2);
    expect(outputs.get("D9")!.duty).toBeCloseTo(192 / 255, 6);
    expect(outputs.get("D6")!.frequency).toBeCloseTo(976.5625, 3);
    expect(outputs.get("D6")!.duty).toBeCloseTo(128 / 256, 6); // as avr8js runs fast PWM
    expect(outputs.get("D3")!.duty).toBeCloseTo(32 / 255, 6);
  });

  it("lists nothing while analogWrite holds a pin at 0 or 255 (no timer on it)", () => {
    const chip = createAvrChip(UNO, fadeProgram());
    chip.runTo(Math.round(0.01 * HZ)); // brightness 0
    expect(chip.timerOutputs()).toEqual([]);
    chip.runTo(Math.round(0.05 * HZ)); // brightness 5
    expect(chip.timerOutputs()).toMatchObject([{ pin: "D9", kind: "pwm", value: 5 }]);
  });
});

describe("tone() and the built-in Melody (ADR 034 §5)", () => {
  it("computes Timer2 like the Arduino core: prescaler and compare value per note", () => {
    expect(toneTimer2(440)).toMatchObject({ prescaler: 128, ocr: 141 });
    expect(toneTimer2(440).sounds).toBeCloseTo(440.14, 2);
    expect(toneTimer2(262)).toMatchObject({ prescaler: 128, ocr: 237 });
    expect(toneTimer2(2000)).toMatchObject({ prescaler: 32, ocr: 124 });
    expect(() => toneTimer2(20)).toThrow(RangeError);
  });

  it("plays each note on D8 at its frequency for 250 ms, silent in between", () => {
    const chip = createAvrChip(UNO, melodyProgram());
    const list = edges(chip, 0.62).get("D8")!;
    const frequencyBetween = (from: number, to: number) => {
      const rises = list.filter((e) => e.high && e.t > from && e.t < to).map((e) => e.t);
      return (rises.length - 1) / (rises.at(-1)! - rises[0]!);
    };
    expect(frequencyBetween(0.01, 0.24)).toBeCloseTo(toneTimer2(262).sounds, 0);
    expect(frequencyBetween(0.31, 0.54)).toBeCloseTo(toneTimer2(294).sounds, 0);
    // The 50 ms gap after the first note: no edges, D8 LOW.
    const gap = list.filter((e) => e.t > 0.252 && e.t < 0.298);
    expect(gap).toEqual([]);
    expect(MELODY_NOTES).toHaveLength(8);
  }, 30_000);
});
