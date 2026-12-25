import { describe, expect, it } from "vitest";
import { circuit, type Spec } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { AvrAssembler } from "./avr-asm";
import { accuracyFor, createCosim, INTERRUPT_QUANTUM, startBoards } from "./cosim";
import { toIntelHex } from "./hex";

/** `attachInterrupt` from the circuit (ADR 036 §2–3): INT0 on D2, its routine toggles D13. */
const DDRB = 0x04;
const PORTB = 0x05;
const PINB = 0x03;
const PIND = 0x09;
const PORTD = 0x0b;
const EIMSK = 0x1d;
const EICRA = 0x69;
const MODES = { LOW: 0, CHANGE: 1, FALLING: 2, RISING: 3 } as const;

/** pinMode(2, …); attachInterrupt(0, toggle D13, mode); then nothing. */
function interruptProgram(mode: keyof typeof MODES, pullUp = false) {
  const asm = new AvrAssembler();
  asm.jmp("reset").jmp("int0");
  asm.org(52);
  asm.label("int0").sbi(PINB, 5).reti();
  asm.label("reset");
  asm.ldi(16, 0x08).out(0x3e, 16).ldi(16, 0xff).out(0x3d, 16);
  asm.sbi(DDRB, 5);
  if (pullUp) asm.sbi(PORTD, 2);
  asm.ldi(16, MODES[mode]).sts(EICRA, 16);
  asm.sbi(EIMSK, 0).sei();
  asm.label("loop").rjmp("loop");
  return toIntelHex(asm.bytes());
}

function start(hex: string, parts: readonly Spec[], nets: readonly (readonly string[])[]) {
  const input = circuit([["A1", "board.arduino-uno", { program: "file" }], ...parts], nets);
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(JSON.stringify(started.issues));
  const boards = startBoards(input, new Map([["a1", hex]]));
  if (!boards.ok) throw new Error(boards.message);
  const { run } = started;
  const cosim = createCosim(run, boards.boards);
  run.trace(["r1"]);
  return {
    run,
    /** Runs to `t`; the times D13 changed since the last call. */
    to(t: number) {
      expect(cosim.advanceTo(t)).toEqual({ ok: true });
      const { times, parts: traced } = run.takeTrace();
      const v = traced[0]!.values.voltage!;
      const at: number[] = [];
      for (let i = 1; i < v.length; i++) if (v[i]! > 2 !== v[i - 1]! > 2) at.push(times[i]!);
      return at;
    },
  };
}

/** R1 loads D13 so its level can be recorded. */
const LOAD: Spec = ["R1", "resistor", { resistance: 10_000 }];
const LOAD_NETS = [
  ["A1.D13", "R1.1"],
  ["R1.2", "A1.GND", "0"],
];

describe("attachInterrupt from the circuit", { timeout: 60_000 }, () => {
  const square: Spec = [
    "XFG1",
    "source.function-generator",
    { waveform: "square", frequency: 333, amplitude: 2.5, offset: 2.5 },
  ];
  const squareNets = [...LOAD_NETS, ["XFG1.+", "A1.D2"], ["XFG1.-", "0"]];
  const half = 1 / 666;

  it.each([
    ["RISING", (n: number) => 2 * n],
    ["FALLING", (n: number) => 2 * n + 1],
    ["CHANGE", (n: number) => n],
  ] as const)("%s: once per edge, within 2 µs of it", (mode, edge) => {
    const at = start(interruptProgram(mode), [LOAD, square], squareNets).to(0.0302);
    // The wave rises at t = 0, before the program has attached anything: not counted.
    const seen = at.filter((t) => t > half / 2);
    const expected = Array.from({ length: 40 }, (_, n) => edge(n) * half).filter(
      (t) => t > half / 2 && t < 0.0302,
    );
    expect(seen.length).toBe(expected.length);
    seen.forEach((t, i) => {
      expect(t - expected[i]!).toBeGreaterThan(0);
      expect(t - expected[i]!).toBeLessThan(2e-6); // entering the routine takes ≈ 0.6 µs
    });
  });

  it("a slow voltage crossing 2.6 V interrupts within one interrupt quantum", () => {
    // 5 V through 10 kΩ into 1 µF: 2.6 V after 10 ms · ln(5 / 2.4) = 7.34 ms.
    const at = start(
      interruptProgram("RISING"),
      [
        LOAD,
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R2", "resistor", { resistance: 10_000 }],
        ["C1", "capacitor", { capacitance: 1e-6 }],
      ],
      [...LOAD_NETS, ["V1.+", "R2.1"], ["R2.2", "C1.1", "A1.D2"], ["C1.2", "V1.-", "0"]],
    ).to(0.02);
    expect(at).toHaveLength(1);
    const crossing = 0.01 * Math.log(5 / 2.4);
    expect(Math.abs(at[0]! - crossing)).toBeLessThan(INTERRUPT_QUANTUM + 10e-6);
  });

  it("costs the circuit little while nothing moves: no fine steps between edges or once settled", () => {
    const wave = start(interruptProgram("CHANGE"), [LOAD, square], squareNets);
    wave.to(0.1); // 66 edges, each one jump and one interrupt
    expect(wave.run.stats.accepted).toBeLessThan(500);
    // A debounce capacitor on the pin: 100 µs to charge, then 99 ms of nothing.
    const settled = start(
      interruptProgram("FALLING", true),
      [LOAD, ["C1", "capacitor", { capacitance: 1e-9 }]],
      [...LOAD_NETS, ["C1.1", "A1.D2"], ["C1.2", "0"]],
    );
    expect(settled.to(0.1)).toEqual([]);
    expect(settled.run.stats.accepted).toBeLessThan(1_000); // 5 000 at 20 µs a look
  });

  it("follows a sine through its thresholds within one interrupt quantum", () => {
    const sine: Spec = [
      "XFG1",
      "source.function-generator",
      { waveform: "sine", frequency: 200, amplitude: 2, offset: 2.5 },
    ];
    const at = start(interruptProgram("RISING"), [LOAD, sine], squareNets).to(0.03);
    // Rises through 2.6 V at asin(0.05) / 2πf, once a period.
    const first = Math.asin(0.05) / (2 * Math.PI * 200);
    expect(at).toHaveLength(6);
    at.forEach((t, n) =>
      expect(Math.abs(t - first - n * 5e-3)).toBeLessThan(INTERRUPT_QUANTUM + 10e-6),
    );
  });

  it.each(["RISING", "CHANGE", "FALLING", "LOW"] as const)(
    "INPUT_PULLUP with nothing pressed: %s never fires",
    (mode) => {
      expect(start(interruptProgram(mode, true), [LOAD], LOAD_NETS).to(0.01)).toEqual([]);
    },
  );

  it("a button to GND: FALLING fires once per press; LOW again and again while held", () => {
    const button: Spec = ["S1", "switch.push-button", {}];
    const nets = [...LOAD_NETS, ["A1.D2", "S1.1"], ["S1.2", "0"]];
    const falling = start(interruptProgram("FALLING", true), [LOAD, button], nets);
    const low = start(interruptProgram("LOW", true), [LOAD, button], nets);
    for (const one of [falling, low]) expect(one.to(0.005)).toEqual([]);
    const press = (pressed: boolean) => {
      for (const { run } of [falling, low])
        expect(run.setProps([{ part: "s1", key: "pressed", value: pressed }])).toEqual({
          ok: true,
        });
    };
    press(true);
    expect(falling.to(0.0065)).toHaveLength(1);
    expect(low.to(0.0065).length).toBeGreaterThan(100);
    press(false);
    expect(falling.to(0.009)).toEqual([]);
    low.to(0.009);
    expect(low.to(0.011)).toEqual([]);
    press(true);
    expect(falling.to(0.013)).toHaveLength(1);
  });
});

describe("a level the program's own change makes", () => {
  it("INPUT_PULLUP reads HIGH, and a wired input follows an output, at the next read", () => {
    // D2's pull-up, read straight away → D13; D3 (wired to D8), read right after D8 rises → D12.
    const asm = new AvrAssembler();
    asm.sbi(DDRB, 5).sbi(DDRB, 4).sbi(DDRB, 0);
    asm.sbi(PORTD, 2).nop().nop();
    asm.sbic(PIND, 2).sbi(PORTB, 5);
    asm.sbi(PORTB, 0).nop().nop();
    asm.sbic(PIND, 3).sbi(PORTB, 4);
    asm.label("loop").rjmp("loop");
    const { run, to } = start(
      toIntelHex(asm.bytes()),
      [LOAD, ["R2", "resistor", { resistance: 1000 }]],
      [...LOAD_NETS, ["A1.D8", "R2.1"], ["R2.2", "A1.D3"]],
    );
    to(0.002);
    const pins = componentFor("board.arduino-uno")!.pins.map((p) => p.id);
    const volts = run.pinVoltages("a1")!;
    expect(volts[pins.indexOf("D13")]).toBeGreaterThan(4.5);
    expect(volts[pins.indexOf("D12")]).toBeGreaterThan(4.5);
  });
});
