import { describe, expect, it } from "vitest";
import { createCircuitTransient } from "../circuit/transient";
import { circuit } from "../circuit/testing";
import { componentFor } from "../parts/registry";
import { driveMode, encodeDrive, UNO_IO_PINS } from "../parts/library/arduino-uno";
import { createCosim, startBoards, MAX_MCU_BOARDS } from "./cosim";
import { toIntelHex } from "./hex";
import { blinkProgram } from "./programs";

/** The Blink circuit: D13 → 220 Ω → LED → board GND (as on a breadboard). */
const blinkCircuit = (program = "blink") =>
  circuit(
    [
      ["A1", "board.arduino-uno", { program }],
      ["R1", "resistor", { resistance: 220 }],
      ["D1", "led", { color: "red" }],
    ],
    [
      ["A1.D13", "R1.1"],
      ["R1.2", "D1.a"],
      ["D1.k", "A1.GND"],
    ],
  );

function start(input = blinkCircuit(), programs?: ReadonlyMap<string, string>) {
  const transient = createCircuitTransient(input, componentFor);
  if (!transient.ok) throw new Error(JSON.stringify(transient.issues));
  const boards = startBoards(input, programs);
  if (!boards.ok) throw new Error(boards.message);
  return { run: transient.run, cosim: createCosim(transient.run, boards.boards) };
}

const ledCurrent = (run: ReturnType<typeof start>["run"]) =>
  run
    .sample()
    .parts.find((p) => p.id === "d1")
    ?.readouts.find((r) => r.key === "current")?.value ?? NaN;

describe("board pin drive", () => {
  it("packs two bits per pin and reads them back", () => {
    const modes = new Map([
      ["D13", "output-high"],
      ["D2", "input-pullup"],
      ["A5", "output-low"],
    ] as const);
    const drive = encodeDrive(modes);
    UNO_IO_PINS.forEach((pin, i) =>
      expect(driveMode(drive, i)).toBe(modes.get(pin as never) ?? "input"),
    );
    expect(encodeDrive(new Map())).toBe(0);
  });
});

describe("chip and circuit together", { timeout: 60_000 }, () => {
  it("blinks an LED on D13: on (≈ 12 mA through 220 Ω) for 1 s, then off", () => {
    const { run, cosim } = start();
    const at = (t: number) => {
      const step = cosim.advanceTo(t);
      expect(step).toEqual({ ok: true });
      return ledCurrent(run);
    };
    // 5 V − 25 Ω driver − 220 Ω − red LED (≈ 2 V): ≈ 12 mA.
    expect(at(0.5)).toBeGreaterThan(0.011);
    expect(at(0.5)).toBeLessThan(0.014);
    expect(at(0.999)).toBeGreaterThan(0.011);
    expect(at(1.002)).toBeLessThan(1e-6); // off from 1.000 s
    expect(at(1.9)).toBeLessThan(1e-6);
    expect(at(2.01)).toBeGreaterThan(0.011); // on again
  });

  it("puts each edge into the circuit at the chip's time (within a few µs)", () => {
    const { run, cosim } = start();
    cosim.advanceTo(0.9995);
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
    // Step through the edge in 50 µs pieces: it lands within 1.1 ms of 1.000 s (millis' own
    // resolution), and the LED is off right after it.
    let off = Number.NaN;
    for (let t = 0.9995; t < 1.0025; t += 50e-6) {
      cosim.advanceTo(t);
      if (Number.isNaN(off) && ledCurrent(run) < 1e-6) off = t;
    }
    expect(Math.abs(off - 1)).toBeLessThan(1.1e-3);
  });

  it("runs a program loaded from a file instead of the built-in one", () => {
    // A 100 ms Blink from Intel HEX text, as a person would load it.
    const programs = new Map([["a1", toIntelHex(blinkProgram(100))]]);
    const { run, cosim } = start(blinkCircuit("file"), programs);
    cosim.advanceTo(0.05);
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
    cosim.advanceTo(0.15);
    expect(ledCurrent(run)).toBeLessThan(1e-6);
  });

  it("names a board whose program file was not given; a given file is ignored for Blink", () => {
    const missing = startBoards(blinkCircuit("file"));
    expect(missing).toMatchObject({ ok: true, boards: [], missing: ["A1"] });
    const blink = startBoards(blinkCircuit("blink"), new Map([["a1", "not even HEX"]]));
    expect(blink).toMatchObject({ ok: true, missing: [] });
    expect(blink.ok && blink.boards.length).toBe(1);
  });

  it("resets a board while it runs: the LED goes dark, then the program starts again", () => {
    const { run, cosim } = start();
    cosim.advanceTo(1.5); // LED off (1–2 s)
    cosim.advanceTo(2.3); // on again
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
    expect(cosim.resetBoard("a1")).toBe(true);
    expect(ledCurrent(run)).toBeLessThan(1e-6); // pins are inputs right after reset
    cosim.advanceTo(2.31); // Blink starts again: on at once…
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
    cosim.advanceTo(3.32); // …and off one second after the reset
    expect(ledCurrent(run)).toBeLessThan(1e-6);
    expect(cosim.resetBoard("r1")).toBe(false);
  });

  it("leaves every pin an input with no program", () => {
    const { run, cosim } = start(blinkCircuit("none"));
    expect(cosim.advanceTo(0.2)).toEqual({ ok: true });
    expect(ledCurrent(run)).toBeLessThan(1e-6);
  });

  it("refuses a damaged program file and too many boards", () => {
    const damaged = startBoards(blinkCircuit("file"), new Map([["a1", ":00000001FE\n"]]));
    expect(damaged).toEqual({
      ok: false,
      message: "A1: Checksum error in line 1: the file is damaged.",
    });
    const many = circuit(
      Array.from(
        { length: MAX_MCU_BOARDS + 1 },
        (_, i) => [`A${i + 1}`, "board.arduino-uno"] as const,
      ),
      [],
    );
    expect(startBoards(many)).toMatchObject({ ok: false });
  });
});

describe("a long run", { timeout: 60_000 }, () => {
  it("keeps going past 40 s: an edge just before a sync point (regression)", () => {
    // The circuit as the chip left it at 40 s (its run is the same at any time): drive the edge at
    // the time the chip made it and sync 5.75 µs later, as the input quantum did.
    const input = blinkCircuit("none");
    const started = createCircuitTransient(input, componentFor);
    if (!started.ok) throw new Error("circuit did not start");
    const { run } = started;
    expect(run.advanceTo(40.000514875)).toEqual({ ok: true });
    const on = encodeDrive(new Map([["D13", "output-high"]]));
    expect(run.setProps([{ part: "a1", key: "drive", value: on }])).toEqual({ ok: true });
    expect(run.advanceTo(40.000520625)).toEqual({ ok: true });
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
  });
});
