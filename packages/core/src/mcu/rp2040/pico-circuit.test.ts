import { beforeAll, describe, expect, it } from "vitest";
import type { CircuitInput } from "../../circuit/netlist";
import { createCircuitTransient } from "../../circuit/transient";
import { componentFor } from "../../parts/registry";
import { boardById } from "../boards";
import { accuracyFor, createCosim, needsMicroPython, startBoards, type Cosim } from "../cosim";
import { RP2040_PROFILE, pinDrive, driveCurrent } from "../electrical";
import { builtInProgram } from "../programs";
import { blinkHexForTests, firmwareForTests } from "./testing";

let firmware: Uint8Array;
beforeAll(async () => {
  firmware = await firmwareForTests();
});

type PartSpec = readonly [id: string, type: string, props?: Record<string, unknown>];
const circuit = (parts: readonly PartSpec[], wires: readonly string[]): CircuitInput =>
  ({
    parts: parts.map(([id, type, props = {}]) => ({
      id,
      type,
      designator: id,
      props,
      pins: componentFor(type)!.pins.map((pin) => pin.id),
    })),
    connections: wires.map((wire) =>
      wire.split(" ").map((end) => {
        const [part, pin] = end.split(".");
        return { part, pin };
      }),
    ),
    labels: [],
  }) as unknown as CircuitInput;

function start(input: CircuitInput, main?: string) {
  const begun = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!begun.ok) throw new Error(begun.issues.map((i) => i.message).join());
  const files = new Map(main ? [["A1", [{ name: "main.py", content: main }]]] : []);
  const setup = startBoards(input, new Map(), { firmware, files });
  if (!setup.ok) throw new Error(setup.message);
  const cosim = createCosim(begun.run, setup.boards, setup.devices);
  const to = (time: number) => {
    const result = cosim.advanceTo(time);
    if (!result.ok) throw new Error(result.message);
  };
  const read = (part: string, key: string) =>
    begun.run
      .sample()
      .parts.find((p) => p.id === part)
      ?.readouts.find((r) => r.key === key)?.value;
  return { cosim, run: begun.run, to, read };
}

const LED = [
  ["A1", "board.raspberry-pi-pico", { program: "py-blink" }],
  ["R1", "resistor", { resistance: 220 }],
  ["D1", "led", { color: "red" }],
] as const satisfies readonly PartSpec[];
const LED_WIRES = ["A1.GP15 R1.1", "R1.2 D1.a", "D1.k A1.GND"];

/** The level changes of one pin up to now, with their times. */
const changes = (cosim: Cosim, pin: string) => {
  const chunk = cosim.takePins()[0]!;
  const index = boardById("raspberry-pi-pico")!
    .pins.filter((p) => p.kind === "io")
    .findIndex((p) => p.id === pin);
  return chunk.times.filter((_, i) => chunk.pins[i] === index);
};

describe("a Pico in the circuit (ADR 041 §5)", () => {
  it("blinks an LED on GP15 at 3.3 V, and its own", () => {
    const { cosim, to, read } = start(circuit(LED, LED_WIRES));
    to(0.6);
    const [on] = changes(cosim, "GP15");
    expect(on).toBeLessThan(0.5);
    // On for half a second, off for half a second: one period on, 0.6 s is behind us.
    const lit = on! + 1;
    // 3.3 V through 40 Ω + 220 Ω and a red LED: about 5 mA.
    to(lit + 0.25);
    expect(read("D1", "current")).toBeGreaterThan(4.5e-3);
    expect(read("D1", "current")).toBeLessThan(6e-3);
    expect(read("A1", "v_GP15")).toBeGreaterThan(3);
    expect(read("A1", "boardLed")).toBe(1);
    to(lit + 0.75);
    expect(Math.abs(read("D1", "current")!)).toBeLessThan(1e-9);
    expect(read("A1", "boardLed")).toBe(0);
    to(lit + 1.1);
    const edges = changes(cosim, "GP15");
    expect(edges.length).toBeGreaterThanOrEqual(3);
    edges.slice(1).forEach((t, i) => expect(t - edges[i]!).toBeCloseTo(0.5, 3));
    expect(cosim.warnings()).toEqual([]);
  }, 30_000);

  it("reads a button with its pull-up", () => {
    const parts: PartSpec[] = [
      ["A1", "board.raspberry-pi-pico", { program: "py-button" }],
      LED[1],
      LED[2],
      ["SW1", "switch.push-button"],
    ];
    const input = circuit(parts, [...LED_WIRES, "A1.GP14 SW1.1", "SW1.2 A1.GND"]);
    const { cosim, run, to, read } = start(input);
    to(0.6);
    expect(read("A1", "v_GP14")).toBeCloseTo(3.3, 2);
    expect(Math.abs(read("D1", "current")!)).toBeLessThan(1e-9);
    expect(run.setProps([{ part: "SW1", key: "pressed", value: true }]).ok).toBe(true);
    to(0.65);
    expect(read("A1", "v_GP14")).toBeLessThan(0.01);
    expect(read("D1", "current")).toBeGreaterThan(4.5e-3);
    run.setProps([{ part: "SW1", key: "pressed", value: false }]);
    to(0.7);
    expect(Math.abs(read("D1", "current")!)).toBeLessThan(1e-9);
    expect(cosim.warnings()).toEqual([]);
  }, 30_000);

  it("dims an LED with PWM: frequency and duty as set, the mean voltage with them", () => {
    const main =
      "from machine import Pin, PWM\np = PWM(Pin(15))\np.freq(1000)\np.duty_u16(16384)\n";
    const { cosim, run, to } = start(
      circuit(
        [["A1", "board.raspberry-pi-pico", { program: "python" }], LED[1], LED[2]],
        LED_WIRES,
      ),
      main,
    );
    to(0.5);
    const times = changes(cosim, "GP15").filter((t) => t > 0.3);
    // Every other change starts a period of 1 ms; a quarter of it is on.
    expect(times[2]! - times[0]!).toBeCloseTo(1e-3, 6);
    const parts = [times[1]! - times[0]!, times[2]! - times[1]!].sort((a, b) => a - b);
    expect(parts[0]).toBeCloseTo(0.25e-3, 6);
    const board = cosim.withChipReadouts(run.sample().parts).find((p) => p.id === "A1")!;
    const row = (label: string) => board.readouts.find((r) => r.label === label)?.value ?? NaN;
    expect(row("GP15 frequency")).toBeCloseTo(1000, 0);
    expect(row("GP15 PWM duty")).toBeCloseTo(0.25, 3);
    expect(Math.abs(row("GP15 duty_u16") - 16384)).toBeLessThan(4);
    expect(row("GP15 average")).toBeCloseTo(3.067 / 4, 2);
  }, 30_000);

  it("reads a potentiometer with the ADC, as its meter would", () => {
    const main =
      "from machine import ADC, Pin\nimport time\na = ADC(Pin(26))\nwhile True:\n    print(a.read_u16())\n    time.sleep_ms(50)\n";
    const { cosim, run, to } = start(
      circuit(
        [
          ["A1", "board.raspberry-pi-pico", { program: "python" }],
          ["RV1", "resistor.potentiometer", { resistance: 10_000, position: 0.5 }],
        ],
        ["A1.V3V3 RV1.1", "RV1.2 A1.GND", "RV1.w A1.GP26"],
      ),
      main,
    );
    const printed = () => {
      const bytes = cosim.takeSerial().flatMap((c) => [...c.bytes]);
      return String.fromCharCode(...bytes)
        .trim()
        .split("\r\n")
        .map(Number);
    };
    to(0.5);
    expect(printed().at(-1)).toBe((2048 << 4) | (2048 >> 8));
    const board = cosim.withChipReadouts(run.sample().parts).find((p) => p.id === "A1")!;
    expect(board.readouts.find((r) => r.label === "GP26 read_u16")?.value).toBe(32776);
    expect(board.readouts.find((r) => r.label === "GP26 voltage")?.value).toBeCloseTo(1.65, 3);
    for (const [position, volts] of [
      [0, 0],
      [0.25, 0.825],
      [1, 3.3],
    ] as const) {
      run.setProps([{ part: "RV1", key: "position", value: position }]);
      to(run.time + 0.2);
      // Pin 1 is at 3.3 V: the wiper goes down as it moves to pin 2, or up, by the part's own rule.
      const raw = printed().at(-1)! >> 4;
      const wanted = [volts, 3.3 - volts].map((v) => Math.min(4095, (v / 3.3) * 4096));
      expect(Math.min(...wanted.map((w) => Math.abs(raw - w)))).toBeLessThan(2);
    }
    expect(cosim.warnings()).toEqual([]);
  }, 30_000);

  it("warns about 5 V on a pin, in the Pico's own numbers", () => {
    const { cosim, to } = start(
      circuit(
        [
          ["A1", "board.raspberry-pi-pico", { program: "none" }],
          ["R1", "resistor", { resistance: 1000 }],
        ],
        ["A1.VBUS A1.GP2", "A1.VBUS R1.1", "R1.2 A1.GND"],
      ),
    );
    to(0.05);
    const messages = cosim.warnings().map((w) => w.message);
    expect(messages.some((m) => m.includes("GP2") && m.includes("above 3.3 V"))).toBe(true);
  });

  it("says so when MicroPython is not there", () => {
    const input = circuit(LED, LED_WIRES);
    expect(needsMicroPython(input.parts)).toBe(true);
    expect(startBoards(input)).toMatchObject({
      ok: false,
      message: "A1: MicroPython has not been loaded.",
    });
  });
});

describe("a Pico with an Arduino sketch", () => {
  const input = circuit(
    [["A1", "board.raspberry-pi-pico", { program: "sketch" }], ...LED.slice(1)],
    LED_WIRES,
  );

  it("runs the uploaded program, without MicroPython", () => {
    expect(needsMicroPython(input.parts)).toBe(false);
    const setup = startBoards(input, new Map([["A1", blinkHexForTests()]]));
    if (!setup.ok) throw new Error(setup.message);
    expect(setup.missing).toEqual([]);
    const begun = createCircuitTransient(input, componentFor, accuracyFor(input));
    if (!begun.ok) throw new Error("circuit");
    const cosim = createCosim(begun.run, setup.boards, setup.devices);
    const chip = setup.boards[0]!.chip;
    const levels = [0.05, 0.15, 0.25].map((time) => {
      expect(cosim.advanceTo(time).ok).toBe(true);
      return [chip.driven("GP15"), chip.driven("GP25")];
    });
    expect(levels).toEqual([
      [true, true],
      [false, false],
      [true, true],
    ]);
    expect(chip.words).toMatchObject({ read: "analogRead", write: "analogWrite", writeTop: 255 });
  });

  it("says when nothing was uploaded yet, and refuses another chip's program", () => {
    expect(startBoards(input)).toMatchObject({ ok: true, missing: ["A1"], boards: [] });
    const uno = new Map([["A1", builtInProgram("blink")!.hex()]]);
    expect(startBoards(input, uno)).toEqual({
      ok: false,
      message: "A1: This program is for another kind of chip (line 1).",
    });
  });
});

describe("the RP2040's pins", () => {
  it("meet the datasheet's levels at 4 mA", () => {
    const high = pinDrive("output-high", RP2040_PROFILE);
    const low = pinDrive("output-low", RP2040_PROFILE);
    // V_OH ≥ 2.62 V and V_OL ≤ 0.5 V: at those voltages a pin gives at least its 4 mA.
    expect(driveCurrent(high, 2.62)).toBeGreaterThan(4e-3);
    expect(-driveCurrent(low, 0.5)).toBeGreaterThan(4e-3);
  });

  it("pull down through 60 kΩ", () => {
    expect(driveCurrent(pinDrive("input-pulldown", RP2040_PROFILE), 3.3)).toBeCloseTo(-55e-6, 8);
  });
});
