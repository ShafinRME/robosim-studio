import { describe, expect, it } from "vitest";
import { circuit, type Spec } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { AvrAssembler } from "./avr-asm";
import { accuracyFor, createCosim, INTERRUPT_QUANTUM, startBoards } from "./cosim";
import { toIntelHex } from "./hex";

/** Address (I/O or data) of the pin-change registers: PCICR, and PCMSK2 for port D. */
const PCICR = 0x68;
const PCMSK2 = 0x6d;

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

describe("pin-change interrupts (any pin)", () => {
  const square: Spec = [
    "XFG1",
    "source.function-generator",
    { waveform: "square", frequency: 333, amplitude: 2.5, offset: 2.5 },
  ];
  const nets = [...LOAD_NETS, ["XFG1.+", "A1.D7"], ["XFG1.-", "0"]];
  const half = 1 / 666;

  /** D7 on PCINT23: the mask first; after `waitMs` the group on (or never). The routine toggles D13. */
  function program(waitMs: number | null) {
    const asm = new AvrAssembler();
    asm.jmp("reset");
    asm.org(10).jmp("pcint2"); // vector 5
    asm.org(52);
    asm.label("pcint2").sbi(PINB, 5).reti();
    asm.label("reset").ldi(16, 0x08).out(0x3e, 16).ldi(16, 0xff).out(0x3d, 16);
    asm.sbi(DDRB, 5).ldi(16, 0x80).sts(PCMSK2, 16).sei();
    if (waitMs !== null) {
      asm.ldi(18, waitMs);
      asm
        .label("ms")
        .ldi(24, 4000 & 0xff)
        .ldi(25, 4000 >> 8);
      asm.label("turn").sbiw(24, 1).brne("turn").dec(18).brne("ms");
      asm.ldi(16, 0b100).sts(PCICR, 16);
    }
    asm.label("loop").rjmp("loop");
    return toIntelHex(asm.bytes());
  }

  it("fire on both edges, within 2 µs", () => {
    const at = start(program(2), [LOAD, square], nets).to(0.0302);
    // The fall at 1.5 ms was noted while the group was off: it interrupts when it is switched on.
    expect(at[0]).toBeGreaterThan(2e-3);
    expect(at[0]).toBeLessThan(2.01e-3);
    const edges = at.slice(1);
    expect(edges).toHaveLength(19);
    edges.forEach((t, n) => {
      expect(t - (n + 2) * half).toBeGreaterThan(0);
      expect(t - (n + 2) * half).toBeLessThan(2e-6);
    });
  });

  it("stay off while only the pin is picked (PCMSK) and its group is not on (PCICR)", () => {
    expect(start(program(null), [LOAD, square], nets).to(0.0302)).toEqual([]);
  });
});

describe("a program timing a pin without interrupts (pulseIn)", { timeout: 30_000 }, () => {
  /** D13 follows D7 in a tight loop, as `pulseIn` watches a pin. */
  function follow() {
    const asm = new AvrAssembler();
    asm.sbi(DDRB, 5);
    asm.label("loop").sbis(PIND, 7).rjmp("low").sbi(PORTB, 5).rjmp("loop");
    asm.label("low").cbi(PORTB, 5).rjmp("loop");
    return toIntelHex(asm.bytes());
  }

  it("sees a 10 µs pulse, its length right to a loop's turn", () => {
    const at = start(
      follow(),
      [
        LOAD,
        [
          "XFG1",
          "source.function-generator",
          { waveform: "pwm", frequency: 100, dutyCycle: 0.001, amplitude: 5, offset: 0 },
        ],
      ],
      [...LOAD_NETS, ["XFG1.+", "A1.D7"], ["XFG1.-", "0"]],
    ).to(0.045);
    const pulses = at.filter((t) => t > 1e-3);
    expect(pulses).toHaveLength(8);
    for (let n = 0; n < 8; n += 2) {
      expect(pulses[n]! - (n / 2 + 1) * 0.01).toBeLessThan(2e-6);
      expect(Math.abs(pulses[n + 1]! - pulses[n]! - 10e-6)).toBeLessThan(1e-6);
    }
  });

  it("goes on when a source's edge falls just after the board's own pin change", () => {
    // D8 → D6 toggles every 0.5 µs, so edges of the 10 kHz square land right behind a change.
    const asm = new AvrAssembler();
    asm.sbi(DDRB, 0).label("loop").sbi(PINB, 0).nop().nop().nop().nop().rjmp("loop");
    const { run, to } = start(
      toIntelHex(asm.bytes()),
      [
        LOAD,
        [
          "XFG1",
          "source.function-generator",
          { waveform: "square", frequency: 10_000, amplitude: 2.5, offset: 2.5 },
        ],
      ],
      [...LOAD_NETS, ["XFG1.+", "A1.D7"], ["XFG1.-", "0"], ["A1.D8", "A1.D6"]],
    );
    to(0.002);
    expect(run.time).toBeGreaterThan(0.0019);
  });
});

describe("contact bounce and debounce (ADR 036 §5)", { timeout: 30_000 }, () => {
  const nets = [
    ["A1.D13", "R1.1"],
    ["R1.2", "A1.GND", "0"],
    ["A1.D2", "SW1.1"],
    ["SW1.2", "0"],
  ];

  /** Runs the built-in Button interrupt program through presses (at, held) and returns its lines. */
  function press(bounce: number, presses: readonly (readonly [number, number])[]) {
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "button-interrupt" }],
        LOAD,
        ["SW1", "switch.push-button", { bounce }],
      ],
      nets,
    );
    const started = createCircuitTransient(input, componentFor, accuracyFor(input));
    if (!started.ok) throw new Error(JSON.stringify(started.issues));
    const boards = startBoards(input, new Map());
    if (!boards.ok) throw new Error(boards.message);
    const cosim = createCosim(started.run, boards.boards);
    const set = (value: boolean) =>
      expect(started.run.setProps([{ part: "sw1", key: "pressed", value }])).toEqual({ ok: true });
    for (const [at, held] of presses) {
      expect(cosim.advanceTo(at)).toEqual({ ok: true });
      set(true);
      expect(cosim.advanceTo(at + held)).toEqual({ ok: true });
      set(false);
    }
    expect(cosim.advanceTo(cosim.time + 0.15)).toEqual({ ok: true });
    const text = String.fromCharCode(...cosim.takeSerial().flatMap((s) => [...s.bytes]));
    const d13 = started.run.pinVoltages("a1")!;
    const pins = componentFor("board.arduino-uno")!.pins.map((p) => p.id);
    return {
      lines: text.trim().split("\r\n"),
      led: d13[pins.indexOf("D13")]! > 2.5,
    };
  }

  const times = (lines: readonly string[]) => lines.map((l) => Number(l.split("at_us:")[1]));

  it("counts each press once through 5 ms of bounce, with its time to 10 µs", () => {
    const { lines, led } = press(0.005, [
      [0.1, 0.1],
      [0.3, 0.1],
      [0.5, 0.1],
    ]);
    expect(lines.map((l) => l.split(",at_us")[0])).toEqual([
      "press:1,changes:7",
      "press:2,changes:21",
      "press:3,changes:35",
    ]);
    times(lines).forEach((us, n) =>
      expect(Math.abs(us - (100_000 + n * 200_000))).toBeLessThan(10),
    );
    expect(led).toBe(true);
  });

  it("an ideal contact changes once per press and once per release", () => {
    const { lines, led } = press(0, [
      [0.1, 0.1],
      [0.3, 0.1],
    ]);
    expect(lines.map((l) => l.split(",at_us")[0])).toEqual([
      "press:1,changes:1",
      "press:2,changes:3",
    ]);
    expect(led).toBe(false);
  });

  it("keeps time past Timer1's overflow (262 ms)", () => {
    const [us] = times(press(0.005, [[0.9, 0.05]]).lines);
    expect(Math.abs(us! - 900_000)).toBeLessThan(10);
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
