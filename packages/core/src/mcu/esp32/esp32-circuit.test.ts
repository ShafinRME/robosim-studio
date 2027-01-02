import { describe, expect, it } from "vitest";
import type { CircuitInput } from "../../circuit/netlist";
import { circuit } from "../../circuit/testing";
import { createCircuitTransient } from "../../circuit/transient";
import { toBase64Url } from "../../base64";
import { componentFor } from "../../parts/registry";
import { findBoardPin, ioPinsOf } from "../board";
import { boardById } from "../boards";
import { accuracyFor, createCosim, startBoards } from "../cosim";
import { ESP32_PROFILE, driveCurrent, pinDrive } from "../electrical";
import { createEsp32BoardChip } from "./board-chip";
import { esp32Sketch } from "./testing";

const BOARD = "board.esp32-devkit";
const board = boardById("esp32-devkit")!;

function start(input: CircuitInput, program?: Uint8Array) {
  const begun = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!begun.ok) throw new Error(begun.issues.map((i) => i.message).join());
  const setup = startBoards(input, new Map(program ? [["a1", toBase64Url(program)]] : []));
  if (!setup.ok) throw new Error(setup.message);
  const cosim = createCosim(begun.run, setup.boards, setup.devices);
  return {
    run: begun.run,
    cosim,
    chip: setup.boards[0]?.chip,
    to(time: number) {
      const moved = cosim.advanceTo(time);
      if (!moved.ok) throw new Error(moved.message);
    },
    read(name: string, key: string) {
      const part = begun.run.sample().parts.find((p) => p.designator === name);
      return part?.readouts.find((r) => r.key === key)?.value ?? Number.NaN;
    },
  };
}

const withLed = (program: string, more: string[][] = []) =>
  circuit(
    [
      ["A1", BOARD, { program }],
      ["R1", "resistor", { resistance: 220 }],
      ["D1", "led", { color: "red" }],
      ["S1", "switch.push-button", {}],
    ],
    [
      ["A1.IO4", "R1.1"],
      ["R1.2", "D1.a"],
      ["D1.k", "A1.GND"],
      ["A1.GND", "0"],
      ...(more as [string, string][]),
    ],
  );

describe("the ESP32 board file", () => {
  it("has the pins of a 38-pin board, by their numbers and names", () => {
    expect(ioPinsOf(board)).toHaveLength(32);
    expect(findBoardPin(board, 23)?.id).toBe("IO23");
    expect(findBoardPin(board, "SDA")?.id).toBe("IO21");
    expect(findBoardPin(board, "LED_BUILTIN")?.id).toBe("IO2");
    const of = (what: string) => board.pins.filter((p) => p.caution === what).map((p) => p.id);
    expect(of("input-only")).toEqual(["IO34", "IO35", "IO36", "IO39"]);
    expect(of("flash")).toEqual(["IO6", "IO7", "IO8", "IO9", "IO10", "IO11"]);
    expect(of("strapping")).toEqual(["IO0", "IO2", "IO5", "IO12", "IO15"]);
  });

  it("drives about 20 mA at the datasheet's levels, half of its strongest setting", () => {
    expect(driveCurrent(pinDrive("output-high", ESP32_PROFILE), 2.64)).toBeCloseTo(0.02, 2);
    expect(-driveCurrent(pinDrive("output-low", ESP32_PROFILE), 0.495)).toBeCloseTo(0.014, 2);
  });
});

describe("an ESP32 in the circuit (ADR 045)", () => {
  it("blinks an LED on GPIO 4 at 3.3 V, and its own, exactly every half second", () => {
    const { cosim, run, to, read } = start(withLed("esp-blink"));
    to(0.25);
    expect(read("D1", "current")).toBeGreaterThan(4.5e-3);
    expect(read("D1", "current")).toBeLessThan(6.5e-3);
    expect(read("A1", "v_IO4")).toBeGreaterThan(3);
    expect(read("A1", "boardLed")).toBe(1);
    expect(run.sample().parts.filter((p) => p.switching)).toEqual([]); // blinking is no PWM
    to(0.75);
    expect(Math.abs(read("D1", "current"))).toBeLessThan(1e-9);
    expect(read("A1", "boardLed")).toBe(0);
    to(2.25);
    const chunk = cosim.takePins()[0]!;
    const index = ioPinsOf(board).indexOf("IO4");
    const edges = chunk.times.filter((_, i) => chunk.pins[i] === index);
    expect(edges).toHaveLength(5);
    edges.forEach((t, i) => expect(Math.abs(t - i * 0.5)).toBeLessThan(20e-6));
    expect(cosim.warnings()).toEqual([]);
  });

  it("reads a button with its 45 kΩ pull-up", () => {
    const input = withLed("esp-button", [
      ["A1.IO13", "S1.1"],
      ["S1.2", "0"],
    ]);
    const { cosim, run, to, read } = start(input);
    to(0.05);
    expect(read("A1", "v_IO13")).toBeCloseTo(3.3, 2);
    expect(Math.abs(read("D1", "current"))).toBeLessThan(1e-9);
    run.setProps([{ part: "s1", key: "pressed", value: true }]);
    to(0.1);
    expect(read("A1", "v_IO13")).toBeLessThan(0.01);
    expect(read("D1", "current")).toBeGreaterThan(4.5e-3);
    run.setProps([{ part: "s1", key: "pressed", value: false }]);
    to(0.15);
    expect(Math.abs(read("D1", "current"))).toBeLessThan(1e-9);
    expect(cosim.warnings()).toEqual([]);
  });

  it("the reset button lets every pin go for the time of the boot program", () => {
    const { cosim, to, read } = start(withLed("esp-blink"));
    to(0.25);
    expect(cosim.resetBoard("a1")).toBe(true);
    to(0.4);
    expect(Math.abs(read("D1", "current"))).toBeLessThan(1e-9);
    to(0.6);
    expect(read("D1", "current")).toBeGreaterThan(4.5e-3);
  });

  it("warns about 5 V on a pin, in the ESP32's own numbers", () => {
    const { cosim, to } = start(withLed("esp-blink", [["A1.V5", "A1.IO5"]]));
    to(0.05);
    const said = cosim.warnings().map((w) => w.message);
    expect(said).toEqual([
      expect.stringMatching(
        /^A1 pin IO5 is driven above 3\.3 V \(5 V\).* Its pins take 3\.3 V, never 5 V: .*voltage divider/,
      ),
    ]);
  });

  it("warns about 5 V behind a resistor, too, which limits only the current", () => {
    const parts = withLed("esp-blink", [
      ["A1.V5", "R2.1"],
      ["R2.2", "A1.IO34"],
    ]);
    const r1 = parts.parts.find((p) => p.designator === "R1")!;
    const r2 = { ...r1, id: "r2", designator: "R2", props: { resistance: 10_000 } };
    const { cosim, to } = start({ ...parts, parts: [...parts.parts, r2] });
    to(0.05);
    expect(cosim.warnings().map((w) => w.message)).toEqual([
      expect.stringMatching(
        /^A1 pin IO34 is at 3\.\d+ V: a real ESP32 allows 3\.6 V at most\. Its pins take 3\.3 V, never 5 V/,
      ),
    ]);
  });

  const atStart = (wires: string[][]) => {
    const { cosim, to } = start(withLed("esp-blink", wires));
    to(0.05);
    return cosim.warnings().map((w) => w.message);
  };
  it("warns when a strapping pin has the wrong level at the start", () => {
    expect(atStart([["A1.IO0", "A1.GND"]])).toEqual([
      expect.stringMatching(
        /^A1 pin IO0 is LOW \(0 V\) when the board starts\. .*waits for an upload/,
      ),
    ]);
    expect(atStart([["A1.IO12", "A1.V3V3"]])).toEqual([
      expect.stringMatching(/^A1 pin IO12 is HIGH \(3\.3 V\) when the board starts\. .*1\.8 V/),
    ]);
  });
  it("not when it is right, or held by the chip's own pull resistor", () => {
    expect(atStart([["A1.IO0", "A1.V3V3"]])).toEqual([]);
    expect(atStart([["A1.IO12", "A1.GND"]])).toEqual([]);
    // An open button joins nothing: the chip's own resistors decide.
    expect(
      atStart([
        ["A1.IO0", "S1.1"],
        ["S1.2", "0"],
      ]),
    ).toEqual([]);
    expect(
      atStart([
        ["A1.IO12", "S1.1"],
        ["S1.2", "A1.V3V3"],
      ]),
    ).toEqual([]);
  });
  it("warns about a wire on the flash memory's pins", () => {
    expect(
      atStart([
        ["A1.IO9", "S1.1"],
        ["S1.2", "0"],
      ]),
    ).toEqual([expect.stringMatching(/^A1 pin IO9 belongs to the board's own flash memory/)]);
  });
  it("warns once about each pin asked for what it does not have", async () => {
    const input = withLed("sketch");
    const { cosim, to } = start(input, await esp32Sketch("pins"));
    to(0.3);
    expect(cosim.warnings().map((w) => w.message)).toEqual([
      expect.stringMatching(/^A1 pin IO34 can only read: .*pinMode\(34, OUTPUT\) does nothing/),
      expect.stringMatching(/^A1 pin IO35 has no pull resistor/),
      expect.stringMatching(/^A1 pin IO6 belongs to the board's own flash memory/),
    ]);
  });
});

describe("PWM of an ESP32 in the circuit (ADR 046)", () => {
  it("fades an LED at 5 kHz, as bright as its share of time", () => {
    const { cosim, run, to } = start(withLed("esp-fade"));
    to(0.35); // duty 68 of 256 from 340 ms on
    cosim.takePins();
    const led = () => run.sample().parts.find((p) => p.designator === "D1")!;
    const shown = cosim.withChipReadouts(run.sample().parts).find((p) => p.id === "a1")!.readouts;
    const row = (key: string) => shown.find((r) => r.key === key);
    expect(row("frequency_IO4")?.value).toBeCloseTo(5000, 6);
    expect(row("analogWrite_IO4")).toMatchObject({ label: "IO4 PWM value", value: 68 });
    expect(row("duty_IO4")?.value).toBeCloseTo(68 / 256, 9);
    const dim = led().averages!.brightness!;
    expect(led().switching).toEqual(["brightness", "current"]);
    to(1.3); // on top: fully on at 1.28 s
    expect(led().averages!.brightness!).toBeGreaterThan(3 * dim);
    const chunk = cosim.takePins()[0]!;
    const io4 = ioPinsOf(board).indexOf("IO4");
    const times = chunk.times.filter((t, i) => chunk.pins[i] === io4 && t > 0.6 && t < 0.7);
    expect(times.length).toBeGreaterThanOrEqual(999);
    expect(times.length).toBeLessThanOrEqual(1001);
    expect(cosim.warnings()).toEqual([]);
  });

  it("says in the Console what a sketch asked in vain, each once", async () => {
    const { cosim, to } = start(withLed("sketch"), await esp32Sketch("pwm"));
    to(0.4);
    expect(cosim.warnings().map((w) => w.message)).toEqual([
      expect.stringMatching(/^A1: ledcAttach\(19, 5000, 16\) fails, .* at most 13 bits/),
      expect.stringMatching(/^A1: ledcWrite\(0, …\) does nothing: GPIO 0 has no PWM/),
      expect.stringMatching(/^A1: digitalWrite\(5, …\) does nothing: GPIO 5 has PWM/),
    ]);
  });

  it("the reset button ends the PWM at once, and it begins again", () => {
    const { cosim, chip, to } = start(withLed("esp-fade"));
    to(0.5);
    expect(chip!.timerOutputs()).toHaveLength(1);
    cosim.resetBoard("a1");
    expect(chip!.timerOutputs()).toEqual([]);
    expect(chip!.modes().get("IO4")).toBe("input");
    to(1);
    expect(chip!.timerOutputs()).toHaveLength(1);
  });
});

describe("the chip behind the board", () => {
  it("stops right after a pin changed, and nowhere else", async () => {
    const chip = createEsp32BoardChip(board, await esp32Sketch("blink"));
    const first = chip.runTo(40e6, true);
    expect(first.changes).toEqual([{ pin: "IO2", mode: "output-low", cycle: expect.any(Number) }]);
    expect(first.cycle).toBeLessThan(40 * 5);
    expect(chip.runTo(40e6, true).changes[0]).toMatchObject({ pin: "IO2", mode: "output-high" });
    const off = chip.runTo(40e6, true);
    expect(off.changes[0]).toMatchObject({ pin: "IO2", mode: "output-low" });
    expect(off.cycle / 40e6).toBeCloseTo(0.5, 5);
    const rest = chip.runTo(40e6 * 1.9);
    expect(rest.changes.map((c) => c.mode)).toEqual(["output-high", "output-low"]);
    expect(rest.cycle).toBe(40e6 * 1.9);
  });

  it("sends each character when it has left the port, and hears what is typed", async () => {
    const chip = createEsp32BoardChip(board, await esp32Sketch("hello"));
    chip.runTo(40 * 1000);
    const early = chip.takeSerial().bytes.length;
    expect(early).toBeGreaterThan(5);
    expect(early).toBeLessThan(13); // 1 ms of 115200 baud
    chip.runTo(40e6 / 2);
    const rest = chip.takeSerial().bytes;
    expect(early + rest.length).toBe("Hello from the ESP32\r\nloop 0 at 0 ms\r\n".length);
    expect(chip.serial()).toEqual({ baud: 115_200, transmitting: true, receiving: true });
    expect([chip.level("IO1"), chip.modes().get("IO3")]).toEqual([true, "input-pullup"]);
    expect(chip.writeSerial([65, 66])).toBe(2);
  });

  it("a crash stands still with its pins as they were, until the reset", async () => {
    const input = withLed("none");
    const crashed = start(
      {
        ...input,
        parts: input.parts.map((p) => (p.id === "a1" ? { ...p, props: { program: "sketch" } } : p)),
      },
      await esp32Sketch("crash"),
    );
    crashed.to(0.1);
    expect(crashed.cosim.warnings()).toMatchObject([{ severity: "error", part: "a1" }]);
    expect(crashed.cosim.warnings()[0]!.message).toMatch(
      /^A1: The sketch crashed: its stack is full/,
    );
    crashed.to(0.3);
    expect(crashed.chip!.time).toBeCloseTo(0.3, 3);
  });

  it("says in the names of GPIO 34 to 39 that they only read", () => {
    const drives = ["IO34", "IO35", "IO36", "IO39"].map(
      (id) => componentFor(BOARD)!.pins.find((pin) => pin.id === id)?.name,
    );
    expect(drives.every((name) => name?.includes("input only"))).toBe(true);
  });
});
