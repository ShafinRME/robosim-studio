import { describe, expect, it } from "vitest";
import { circuit } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { AvrAssembler } from "./avr-asm";
import { adcValue, createAvrChip, type AnalogVolts, type AvrChip } from "./avr-chip";
import { boardById } from "./boards";
import { createCosim, startBoards } from "./cosim";
import { toIntelHex } from "./hex";
import { potentiometerProgram } from "./programs";

/** analogRead (ADR 035): the chip's ADC and the moment it samples the circuit. */

const UNO = boardById("arduino-uno")!;
const HZ = UNO.mcu.clockHz;
const ADC_CLOCK = 128; // CPU cycles, as the Arduino core sets it (125 kHz)

/** Converts `channel` against reference bits `refs` over and over. */
function readForever(channel: number, refs = 0b01): Uint8Array {
  const asm = new AvrAssembler();
  asm.ldi(16, (refs << 6) | channel).sts(0x7c, 16); // ADMUX
  asm.ldi(16, 0x87).sts(0x7a, 16); // ADCSRA: on, clk / 128
  asm.label("loop").ldi(16, 0xc7).sts(0x7a, 16);
  asm.label("wait").lds(17, 0x7a).sbrc(17, 6).rjmp("wait");
  asm.lds(24, 0x78).lds(25, 0x79);
  asm.rjmp("loop");
  return asm.bytes();
}

/** Runs to the next sample and answers it; returns the cycle it was asked at. */
function answer(chip: AvrChip, volts: Partial<AnalogVolts>): number {
  while (!chip.sampling()) chip.runTo(chip.cycles + 100_000);
  const { cycle } = chip.sampling()!;
  chip.sample({ pin: 0, supply: 5, aref: 0, ...volts });
  return cycle;
}

describe("the ADC (10 bits)", () => {
  it("gives V · 1024 / V_REF, cut off at 0 and 1023", () => {
    expect(adcValue(0, 5)).toBe(0);
    expect(adcValue(2.5, 5)).toBe(512);
    expect(adcValue(4.99, 5)).toBe(1021);
    expect(adcValue(5, 5)).toBe(1023);
    expect(adcValue(7, 5)).toBe(1023);
    expect(adcValue(-0.3, 5)).toBe(0);
    expect(adcValue(0.55, 1.1)).toBe(512);
    expect(adcValue(1, 0)).toBe(1023); // no reference: never NaN
    // One step is 4.88 mV; a hair of leak or rounding does not lose one.
    expect(adcValue(0.0047, 5)).toBe(0);
    expect(adcValue(0.0049, 5)).toBe(1);
    expect(adcValue(2.5 - 6e-6, 5)).toBe(512);
  });

  it("samples 13.5 ADC clocks after the first start and 1.5 after later ones", () => {
    const chip = createAvrChip(UNO, readForever(0));
    const first = answer(chip, { pin: 1 });
    const second = answer(chip, { pin: 1 });
    const third = answer(chip, { pin: 1 });
    expect(first).toBeGreaterThanOrEqual(13.5 * ADC_CLOCK);
    expect(first).toBeLessThan(13.5 * ADC_CLOCK + 20);
    // Sample → result: 11.5 clocks; next start → sample: 1.5; plus the loop's few instructions.
    // ≈ 104 µs a reading: about 9 600 a second, as on a real Uno.
    for (const gap of [second - first, third - second]) {
      expect(gap).toBeGreaterThanOrEqual(13 * ADC_CLOCK);
      expect(gap).toBeLessThan(13 * ADC_CLOCK + 25);
    }
  });

  it("uses the reference the program chose: supply, AREF pin or the internal 1.1 V", () => {
    const read = (refs: number, volts: Partial<AnalogVolts>) => {
      const chip = createAvrChip(UNO, readForever(2, refs));
      answer(chip, volts);
      return chip.analogReads()[0];
    };
    expect(read(0b01, { pin: 2, supply: 4 })).toEqual({
      pin: "A2",
      value: 512,
      volts: 2,
      reference: 4,
    });
    expect(read(0b00, { pin: 1.65, aref: 3.3 })).toMatchObject({ value: 512, reference: 3.3 });
    expect(read(0b11, { pin: 0.55 })).toMatchObject({ value: 512, reference: 1.1 });
  });

  it("reads its own 1.1 V against the supply without counting it as a pin", () => {
    const chip = createAvrChip(UNO, readForever(14));
    answer(chip, { pin: 3, supply: 5 });
    expect(chip.analogReads()).toEqual([]);
  });

  it("forgets its readings at a reset, and never hangs when nobody answers", () => {
    const chip = createAvrChip(UNO, readForever(0));
    answer(chip, { pin: 2.5 });
    expect(chip.analogReads()).toHaveLength(1);
    chip.reset();
    expect(chip.analogReads()).toEqual([]);
    const from = chip.cycles;
    for (let k = 0; k < 10; k++) chip.runTo(from + 10_000);
    expect(chip.cycles).toBeGreaterThanOrEqual(from + 10_000);
    expect(chip.analogReads()[0]).toMatchObject({ value: 0 });
  });
});

describe("analogRead and the circuit", { timeout: 60_000 }, () => {
  const begin = (input: ReturnType<typeof circuit>, files?: ReadonlyMap<string, string>) => {
    const transient = createCircuitTransient(input, componentFor);
    if (!transient.ok) throw new Error(JSON.stringify(transient.issues));
    const setup = startBoards(input, files);
    if (!setup.ok) throw new Error(setup.message);
    const { run } = transient;
    return { run, cosim: createCosim(run, setup.boards), boards: setup.boards };
  };

  it("samples a fast wave at the conversion's own moment, not up to 1 ms off", () => {
    // 200 Hz sine, 2.5 ± 2 V: it moves 2.5 mV a µs, so 1 ms off would be volts off.
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "file" }],
        [
          "XFG1",
          "source.function-generator",
          { waveform: "sine", frequency: 200, amplitude: 2, offset: 2.5 },
        ],
      ],
      [
        ["XFG1.+", "A1.A0"],
        ["XFG1.-", "0"],
        ["A1.GND", "0"],
      ],
    );
    const { cosim, boards } = begin(input, new Map([["a1", toIntelHex(readForever(0))]]));
    const chip = boards[0]!.chip;
    const errors: number[] = [];
    const answerChip = chip.sample.bind(chip);
    chip.sample = (volts) => {
      const t = chip.sampling()!.cycle / HZ;
      errors.push(Math.abs(volts.pin - (2.5 + 2 * Math.sin(2 * Math.PI * 200 * t))));
      answerChip(volts);
    };
    for (let k = 1; k <= 10; k++) expect(cosim.advanceTo(k / 1000)).toEqual({ ok: true });
    expect(errors.length).toBeGreaterThan(90);
    expect(Math.max(...errors)).toBeLessThan(0.002); // under half a step (4.88 mV)
  });

  it("the potentiometer program: value, LED duty and the numbers it prints", () => {
    for (const [position, value] of [
      [0, 0],
      [0.5, 512],
      [0.8, 819],
      [1, 1023],
    ] as const) {
      const input = circuit(
        [
          ["A1", "board.arduino-uno", { program: "potentiometer" }],
          ["RV1", "resistor.potentiometer", { resistance: 10_000, position }],
        ],
        [
          ["A1.V5", "RV1.2"],
          ["RV1.1", "A1.GND"],
          ["RV1.w", "A1.A0"],
        ],
      );
      const { run, cosim } = begin(input);
      expect(cosim.advanceTo(0.12)).toEqual({ ok: true });
      const board = cosim.withChipReadouts(run.sample().parts).find((p) => p.id === "a1")!;
      const rows = new Map(board.readouts.map((r) => [r.key, r.value]));
      expect(rows.get("analogRead_A0"), `position ${position}`).toBe(value);
      expect(rows.get("sampled_A0")).toBeCloseTo(5 * position, 2);
      if (value > 3 && value < 1020) expect(rows.get("analogWrite_D9")).toBe(value >> 2);
      const text = String.fromCharCode(...cosim.takeSerial().flatMap((chunk) => chunk.bytes));
      expect(text.split("\r\n")[0]).toBe(`value:${value},mV:${Math.floor((value * 5000) / 1024)}`);
    }
  });

  it("prints every value as the sketch does (whole millivolts, no leading zeros)", () => {
    const chip = createAvrChip(UNO, potentiometerProgram(1));
    for (const value of [1, 9, 10, 99, 100, 205, 999, 1000, 1023]) {
      answer(chip, { pin: ((value + 0.5) / 1024) * 5 });
      // Until the next reading asks: this line is out by then.
      while (!chip.sampling()) chip.runTo(chip.cycles + 100_000);
      const text = String.fromCharCode(...chip.takeSerial().bytes.map((b) => b.byte));
      expect(text).toBe(`value:${value},mV:${Math.floor((value * 5000) / 1024)}\r\n`);
    }
  });

  it("two boards read the same wire, each at its own moment", () => {
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "potentiometer" }],
        ["A2", "board.arduino-uno", { program: "potentiometer" }],
        ["RV1", "resistor.potentiometer", { resistance: 10_000, position: 0.25 }],
      ],
      [
        ["A1.V5", "RV1.2"],
        ["RV1.1", "0"],
        ["A1.GND", "0"],
        ["A2.GND", "0"],
        ["RV1.w", "A1.A0"],
        ["RV1.w", "A2.A0"],
      ],
    );
    const { run, cosim } = begin(input);
    expect(cosim.advanceTo(0.2)).toEqual({ ok: true });
    for (const id of ["a1", "a2"]) {
      const board = cosim.withChipReadouts(run.sample().parts).find((p) => p.id === id)!;
      expect(board.readouts.find((r) => r.key === "analogRead_A0")?.value, id).toBe(256);
    }
  });
});

describe("the HIGH-or-LOW warning on analog pins", { timeout: 60_000 }, () => {
  /** A0 held at 2.5 V by the potentiometer for 0.3 s; the warnings so far. */
  const warningsWith = (hex: string) => {
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "file" }],
        ["RV1", "resistor.potentiometer", { resistance: 10_000, position: 0.5 }],
      ],
      [
        ["A1.V5", "RV1.2"],
        ["RV1.1", "A1.GND"],
        ["RV1.w", "A1.A0"],
      ],
    );
    const transient = createCircuitTransient(input, componentFor);
    if (!transient.ok) throw new Error("did not start");
    const setup = startBoards(input, new Map([["a1", hex]]));
    if (!setup.ok) throw new Error(setup.message);
    const cosim = createCosim(transient.run, setup.boards);
    expect(cosim.advanceTo(0.3)).toEqual({ ok: true });
    return cosim.warnings().map((w) => w.message);
  };
  const loop = (body: (asm: AvrAssembler) => void) => {
    const asm = new AvrAssembler();
    asm.label("loop");
    body(asm);
    return toIntelHex(asm.rjmp("loop").bytes());
  };

  it("is given to digitalRead(A0), not to analogRead(A0) or a sketch that has not read yet", () => {
    expect(warningsWith(loop((asm) => asm.in(16, 0x06)))[0]).toMatch(/A0 is at 2\.5 V, between/);
    expect(warningsWith(toIntelHex(readForever(0)))).toEqual([]);
    expect(warningsWith(loop((asm) => asm.nop()))).toEqual([]);
  });
});
