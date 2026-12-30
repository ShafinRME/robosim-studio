import { describe, expect, it } from "vitest";
import type { CircuitInput } from "../circuit/netlist";
import { circuit } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { MAX_PIN_CHANGES, createAvrChip } from "./avr-chip";
import { AvrAssembler } from "./avr-asm";
import { avrChipSpec } from "./avr-chips";
import { ioPinsOf, pinsWith } from "./board";
import { BOARDS, boardById } from "./boards";
import { accuracyFor, createCosim, startBoards } from "./cosim";
import {
  LogicRecording,
  MAX_PIN_EDGES,
  PinTrace,
  measure,
  nearestEdge,
  pulseAt,
  stretches,
} from "./logic";

const uno = boardById("arduino-uno")!;

/** `periods` periods of `high` s HIGH in `period` s, the first rising at `start`. */
function wave(start: number, period: number, high: number, periods: number): PinTrace {
  const trace = new PinTrace();
  for (let k = 0; k < periods; k++) {
    trace.toggle(start + k * period);
    trace.toggle(start + k * period + high);
  }
  return trace;
}

describe("a pin's history", () => {
  it("knows the level at any time", () => {
    const trace = wave(1, 1, 0.25, 2); // HIGH 1–1.25 and 2–2.25
    expect([0, 1, 1.2, 1.25, 1.9, 2.1, 3].map((t) => trace.levelAt(t))).toEqual([
      false,
      true,
      true,
      false,
      false,
      true,
      false,
    ]);
    expect(trace.level).toBe(false);
  });

  it("drops the oldest changes and keeps the levels right", () => {
    const trace = new PinTrace();
    const total = MAX_PIN_EDGES * 2 + 7;
    for (let i = 0; i < total; i++) trace.toggle(i);
    expect(trace.length).toBeLessThanOrEqual(MAX_PIN_EDGES * 1.25);
    expect(trace.changes).toBe(total);
    expect(trace.from).toBeGreaterThan(0);
    // Change i makes the pin HIGH when i is even.
    for (const t of [total - 1, total - 2, Math.ceil(trace.from) + 3])
      expect(trace.levelAt(t + 0.5)).toBe(t % 2 === 0);
  });
});

describe("measuring", () => {
  const trace = wave(0.01, 0.002, 0.0005, 100); // 500 Hz, 25 %

  it("the pulse under the pointer, HIGH or LOW", () => {
    const high = pulseAt(trace, 0.0122);
    expect(high.level).toBe(true);
    expect(high.end! - high.start!).toBeCloseTo(0.0005, 9);
    expect(high.period).toBeCloseTo(0.002, 9);
    expect(high.duty).toBeCloseTo(0.25, 6);
    const low = pulseAt(trace, 0.013);
    expect(low.level).toBe(false);
    expect(low.end! - low.start!).toBeCloseTo(0.0015, 9);
    expect(low.duty).toBeCloseTo(0.25, 6);
    // Before the first change there is no period to speak of.
    expect(pulseAt(trace, 0.001)).toEqual({
      level: false,
      start: null,
      end: 0.01,
      period: null,
      duty: null,
    });
  });

  it("frequency and duty over whole periods only", () => {
    // Any window gives the same answer, wherever it cuts the wave.
    for (const [from, to] of [
      [0.0101, 0.0163],
      [0.0113, 0.0197],
      [0, 0.3],
    ] as const) {
      const got = measure(trace, from, to)!;
      expect(got.frequency).toBeCloseTo(500, 4);
      expect(got.duty).toBeCloseTo(0.25, 6);
      expect(got.high).toBeCloseTo(0.0005, 9);
    }
    expect(measure(trace, 0.0101, 0.0121)).toBeNull(); // one rising edge
    expect(measure(new PinTrace(), 0, 1)).toBeNull();
  });

  it("finds the change next to a click", () => {
    expect(nearestEdge(trace, 0.01204, 1e-4)).toBeCloseTo(0.012, 9);
    expect(nearestEdge(trace, 0.0117, 1e-4)).toBeNull();
  });
});

describe("the picture", () => {
  const cover = (list: ReturnType<typeof stretches>, width: number) => {
    expect(list[0]!.x0).toBe(0);
    expect(list.at(-1)!.x1).toBe(width);
    list.slice(1).forEach((s, i) => expect(s.x0).toBe(list[i]!.x1));
  };

  it("draws single pulses where they are", () => {
    const list = stretches(wave(1, 1, 0.5, 1), 0, 2, 200);
    expect(list).toEqual([
      { x0: 0, x1: 100, kind: "low" },
      { x0: 100, x1: 150, kind: "high" },
      { x0: 150, x1: 200, kind: "low" },
    ]);
  });

  it("shades changes closer than a pixel, without holes, and keeps the level after them", () => {
    const trace = wave(1, 1e-4, 5e-5, 10_000); // 1 s of 10 kHz from t = 1
    trace.toggle(2.5);
    const list = stretches(trace, 0, 3, 300);
    cover(list, 300);
    expect(list.map((s) => s.kind)).toEqual(["low", "busy", "low", "high"]);
    expect(list[1]!.x0).toBeCloseTo(100, 0);
    expect(list[1]!.x1).toBeCloseTo(200, 0);
    for (const [from, to, width] of [
      [0.9, 1.01, 777],
      [1.000_03, 1.000_4, 500],
      [2.4, 2.6, 33],
    ] as const)
      cover(stretches(trace, from, to, width), width);
  });
});

describe("the recording of a chip", () => {
  it("has every change of an output at its own cycle", () => {
    // sbi / cbi on PB5 (D13), two cycles each, in a loop: 8 cycles HIGH + LOW with the jump.
    const asm = new AvrAssembler();
    asm.sbi(0x04, 5).label("loop").sbi(0x05, 5).cbi(0x05, 5).rjmp("loop");
    const chip = createAvrChip(uno, asm.bytes());
    chip.runTo(200);
    const { pins, cycles, start, lostFrom } = chip.takePins();
    const d13 = ioPinsOf(uno).indexOf("D13");
    expect(new Set(pins)).toEqual(new Set([d13]));
    expect(start).toBe("0".repeat(20));
    expect(lostFrom).toBeNull();
    // HIGH for 2 cycles, LOW for 4 (cbi, rjmp).
    expect(cycles.slice(1, 7).map((c, i) => c - cycles[i]!)).toEqual([2, 4, 2, 4, 2, 4]);
  });

  it("says from when changes are missing, and goes on with the right level", () => {
    const asm = new AvrAssembler();
    asm.sbi(0x04, 5).label("loop").sbi(0x05, 5).cbi(0x05, 5).rjmp("loop");
    const chip = createAvrChip(uno, asm.bytes());
    const recording = new LogicRecording(ioPinsOf(uno));
    const take = () => {
      const { cycles, lostFrom, ...rest } = chip.takePins();
      const at = (cycle: number) => cycle / chip.clockHz;
      recording.append({
        ...rest,
        part: "a1",
        until: chip.time,
        times: cycles.map(at),
        modes: "i".repeat(20),
        lostFrom: lostFrom === null ? null : at(lostFrom),
      });
    };
    while (chip.cycles < MAX_PIN_CHANGES * 4) chip.runTo(MAX_PIN_CHANGES * 4);
    take();
    expect(recording.gaps).toHaveLength(1);
    expect(recording.gaps[0]!.to).toBeCloseTo(chip.time, 9);
    chip.runTo(chip.cycles + 600);
    take();
    const trace = recording.traces[ioPinsOf(uno).indexOf("D13")]!;
    expect(trace.level).toBe(chip.driven("D13"));
    expect(recording.gaps).toHaveLength(1);
  });
});

function record(input: CircuitInput, seconds: number, during?: (time: number) => void) {
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input);
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  const type = input.parts.find((p) => p.id === "a1")!.type.replace("board.", "");
  const pins = ioPinsOf(boardById(type)!);
  const recording = new LogicRecording(pins);
  const press = (value: boolean) => started.run.setProps([{ part: "s1", key: "pressed", value }]);
  for (let t = 0.01; t <= seconds + 1e-9; t += 0.01) {
    during?.(t);
    if (input.parts.some((p) => p.id === "s1")) press(t > 0.045 && t < 0.085);
    const moved = cosim.advanceTo(t);
    if (!moved.ok) throw new Error(moved.message);
    for (const chunk of cosim.takePins()) recording.append(chunk);
  }
  return {
    recording,
    trace: (pin: string) => recording.traces[pins.indexOf(pin)]!,
    mode: (pin: string) => recording.modes[pins.indexOf(pin)],
  };
}

describe("a circuit recorded", () => {
  it("analogWrite's PWM: 490.2 Hz, the duty of its value", () => {
    // The potentiometer program: A0 at 2.5 V → analogWrite(9, 128).
    const { trace, mode, recording } = record(
      circuit(
        [
          ["A1", "board.arduino-uno", { program: "potentiometer" }],
          ["R1", "resistor.potentiometer", { resistance: 10_000, position: 0.5 }],
        ],
        [
          ["A1.V5", "R1.2"],
          ["R1.w", "A1.A0"],
          ["R1.1", "0"],
          ["A1.GND", "0"],
        ],
      ),
      0.3,
    );
    const got = measure(trace("D9"), 0.1, 0.3)!;
    expect(got.frequency).toBeCloseTo(490.196, 1);
    expect(got.duty).toBeCloseTo(0.5, 2);
    expect(mode("D9")).toMatch(/^output/);
    expect(recording.until).toBeCloseTo(0.3, 2);
    expect(trace("D7").changes).toBe(0);
  });

  it.each(["board.arduino-uno", "board.arduino-nano", "board.arduino-mega-2560"])(
    "a button and the LED it switches on %s, input and output",
    (type) => {
      const { trace, mode } = record(
        circuit(
          [
            ["A1", type, { program: "button" }],
            ["S1", "switch.push-button", {}],
          ],
          [
            ["A1.D2", "S1.1"],
            ["S1.2", "0"],
            ["A1.GND", "0"],
          ],
        ),
        0.12,
      );
      // Pressed from 0.04 to 0.08 s: D2 falls, D13 rises just after it; then back.
      expect(mode("D2")).toBe("input-pullup");
      expect(trace("D2").levelAt(0.03)).toBe(true);
      expect(trace("D2").levelAt(0.06)).toBe(false);
      expect(trace("D13").levelAt(0.03)).toBe(false);
      expect(trace("D13").levelAt(0.06)).toBe(true);
      expect(trace("D13").levelAt(0.11)).toBe(false);
      const fall = nearestEdge(trace("D2"), 0.045, 0.01)!;
      const rise = nearestEdge(trace("D13"), 0.045, 0.01)!;
      expect(rise).toBeGreaterThanOrEqual(fall);
      expect(rise - fall).toBeLessThan(20e-6);
    },
  );
});

describe("stepping to the next change", () => {
  const start = (parts: Parameters<typeof circuit>[0], wires: Parameters<typeof circuit>[1]) => {
    const input = circuit(parts, wires);
    const started = createCircuitTransient(input, componentFor, accuracyFor(input));
    if (!started.ok) throw new Error(started.issues[0]?.message);
    const boards = startBoards(input);
    if (!boards.ok) throw new Error(boards.message);
    return { run: started.run, cosim: createCosim(started.run, boards.boards, boards.devices) };
  };

  it("stops circuit and chip at each edge of a PWM signal", () => {
    const { cosim } = start(
      [
        ["A1", "board.arduino-uno", { program: "potentiometer" }],
        ["R1", "resistor.potentiometer", { resistance: 10_000, position: 0.25 }],
      ],
      [
        ["A1.V5", "R1.2"],
        ["R1.w", "A1.A0"],
        ["R1.1", "0"],
        ["A1.GND", "0"],
      ],
    );
    cosim.advanceTo(0.1);
    const seen = Array.from({ length: 5 }, () => {
      const { ok, change } = cosim.stepToChange(1, "a1", ["D9"]);
      expect(ok).toBe(true);
      // The circuit stands where the pin changed (to the solver's sliver), not at the end of a step.
      expect(Math.abs(cosim.time - change!.time)).toBeLessThan(1e-6);
      return change!;
    });
    expect(seen.every((c, i) => i === 0 || c.level !== seen[i - 1]!.level)).toBe(true);
    const first = seen[0]!.level ? 0 : 1;
    const [rise, fall, again] = seen.slice(first);
    expect(1 / (again!.time - rise!.time)).toBeCloseTo(490.2, 0);
    expect((fall!.time - rise!.time) / (again!.time - rise!.time)).toBeCloseTo(0.25, 2);
    // Another pin does not stop it, and it goes on from there as ever.
    expect(cosim.stepToChange(cosim.time + 0.01, "a1", ["D4"])).toEqual({ ok: true, change: null });
    expect(cosim.advanceTo(0.3).ok).toBe(true);
    expect(cosim.time).toBeCloseTo(0.3, 5);
  });

  it("stops at an input too: the button's pin, then the LED's", () => {
    const { run, cosim } = start(
      [
        ["A1", "board.arduino-uno", { program: "button" }],
        ["S1", "switch.push-button", {}],
      ],
      [
        ["A1.D2", "S1.1"],
        ["S1.2", "0"],
        ["A1.GND", "0"],
      ],
    );
    cosim.advanceTo(0.02);
    run.setProps([{ part: "s1", key: "pressed", value: true }]);
    const [first, second] = [0, 1].map(() => cosim.stepToChange(1, "a1", []).change!);
    expect([first!.pin, first!.level]).toEqual(["D2", false]);
    expect([second!.pin, second!.level]).toEqual(["D13", true]);
    expect(second!.time - first!.time).toBeLessThan(20e-6);
    expect(cosim.stepToChange(0.2, "a1", []).change).toBeNull();
  });
});

/** Every PWM pin at once, set up as the Arduino core does it: `analogWrite(pin, value)`. */
function pwmProgram(board: (typeof BOARDS)[number], values: ReadonlyMap<string, number>) {
  const spec = avrChipSpec(board.mcu.part)!;
  const asm = new AvrAssembler();
  const set = (register: number, value: number) => asm.ldi(16, value).sts(register, 16);
  for (const { DDR } of Object.values(spec.ports)) set(DDR, 0xff);
  const pins = pinsWith(board, "pwm");
  for (const [name, timer] of Object.entries(spec.timers)) {
    let outputs = 0;
    for (const pin of pins) {
      if (pin.pwm!.timer !== name) continue;
      const unit = pin.pwm!.channel as "A" | "B" | "C";
      const register = { A: timer.OCRA, B: timer.OCRB, C: timer.OCRC }[unit];
      if (timer.bits === 16) set(register + 1, 0);
      set(register, values.get(pin.id)!);
      outputs |= 0b10 << { A: 6, B: 4, C: 2 }[unit];
    }
    // Timer 0 fast PWM, the others phase-correct, all at clk / 64 (timer 2 has other dividers).
    set(timer.TCCRA, outputs | (name === "timer0" ? 0b11 : 0b01));
    set(timer.TCCRB, name === "timer2" ? 0b100 : 0b011);
  }
  asm.label("end").rjmp("end");
  return asm.bytes();
}

// The boards with an AVR chip; the Pico has tests of its own (`rp2040/`).
describe.each(
  BOARDS.filter((b) => b.mcu.emulator === "avr8js").map((board) => [board.name, board] as const),
)("decodes the PWM of every pin of the %s", (_name, board) => {
  it("frequency and duty, all at once", () => {
    const pins = pinsWith(board, "pwm");
    const values = new Map(pins.map((pin, i) => [pin.id, 12 + i * 16]));
    const chip = createAvrChip(board, pwmProgram(board, values));
    const ids = ioPinsOf(board);
    const recording = new LogicRecording(ids);
    chip.runTo(0.1 * chip.clockHz);
    const { cycles, ...rest } = chip.takePins();
    recording.append({
      ...rest,
      part: "a1",
      until: chip.time,
      times: cycles.map((cycle) => cycle / chip.clockHz),
      modes: "h".repeat(ids.length),
      lostFrom: null,
    });
    const read = pins.map((pin) => {
      const got = measure(recording.traces[ids.indexOf(pin.id)]!, 0.01, 0.1)!;
      return [pin.id, Math.round(got.frequency * 10) / 10, Math.round(got.duty * 1000) / 1000];
    });
    const expected = pins.map(({ id, pwm }) => {
      // Fast PWM (timer 0) counts 256 steps, phase-correct 255 (ADR 034 §2).
      const duty = values.get(id)! / (pwm!.timer === "timer0" ? 256 : 255);
      return [id, Math.round(pwm!.frequencyHz * 10) / 10, Math.round(duty * 1000) / 1000];
    });
    expect(read).toEqual(expected);
  });
});
