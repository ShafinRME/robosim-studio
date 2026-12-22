import { describe, expect, it } from "vitest";
import { solveCircuitDc } from "../circuit/dc";
import { createCircuitTransient } from "../circuit/transient";
import { circuit } from "../circuit/testing";
import { componentFor } from "../parts/registry";
import { driveMode, encodeDrive, UNO_IO_PINS } from "../parts/library/arduino-uno";
import { createCosim, startBoards, MAX_MCU_BOARDS } from "./cosim";
import { toIntelHex } from "./hex";
import { blinkProgram, toneTimer2 } from "./programs";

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

  it("runs an uploaded sketch like a program file, and names a board with none uploaded", () => {
    const programs = new Map([["a1", toIntelHex(blinkProgram(100))]]);
    const { run, cosim } = start(blinkCircuit("sketch"), programs);
    cosim.advanceTo(0.05);
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
    expect(startBoards(blinkCircuit("sketch"))).toMatchObject({ ok: true, missing: ["A1"] });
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

/** Button + LED: S1 from D2 to GND, D13 → 220 Ω → LED → GND; the Button program. */
const buttonCircuit = () =>
  circuit(
    [
      ["A1", "board.arduino-uno", { program: "button" }],
      ["S1", "switch.push-button", {}],
      ["R1", "resistor", { resistance: 220 }],
      ["D1", "led", { color: "red" }],
    ],
    [
      ["A1.D2", "S1.1"],
      ["S1.2", "A1.GND"],
      ["A1.D13", "R1.1"],
      ["R1.2", "D1.a"],
      ["D1.k", "A1.GND"],
    ],
  );

describe("the pin bridge: the program reads the circuit", { timeout: 60_000 }, () => {
  it("lights the LED while the button is pressed, within one input quantum", () => {
    const { run, cosim } = start(buttonCircuit());
    expect(cosim.advanceTo(0.05)).toEqual({ ok: true });
    // Released: the pull-up holds D2 at 5 V (HIGH), the LED is off.
    expect(ledCurrent(run)).toBeLessThan(1e-6);
    const d2Index = componentFor("board.arduino-uno")!.pins.findIndex((pin) => pin.id === "D2");
    const d2 = () => run.pinVoltages("a1")![d2Index]!;
    expect(d2()).toBeCloseTo(5, 3);

    expect(run.setProps([{ part: "s1", key: "pressed", value: true }])).toEqual({ ok: true });
    expect(d2()).toBeLessThan(0.01); // pressed: D2 at GND
    cosim.advanceTo(0.05 + 2e-3); // the chip reads it at the next quantum
    expect(ledCurrent(run)).toBeGreaterThan(0.011);

    expect(run.setProps([{ part: "s1", key: "pressed", value: false }])).toEqual({ ok: true });
    cosim.advanceTo(0.05 + 4e-3);
    expect(ledCurrent(run)).toBeLessThan(1e-6);
  });

  it("reads the input through the Schmitt trigger: 2.4 V keeps the last level", () => {
    // A 1 kΩ pot from GND to 5V sets D2 (the 35 kΩ pull-up moves it by < 40 mV): the level only
    // switches past 2.6 V going up or 2.2 V going down.
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "button" }],
        ["P1", "resistor.potentiometer", { resistance: 1000, position: 0 }],
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
      ],
      [
        ["P1.1", "A1.GND"],
        ["P1.2", "A1.V5"],
        ["P1.w", "A1.D2"],
        ["A1.D13", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "A1.GND"],
      ],
    );
    const { run, cosim } = start(input);
    const set = (volts: number, t: number) => {
      const position = volts / 5;
      expect(run.setProps([{ part: "p1", key: "position", value: position }])).toEqual({
        ok: true,
      });
      cosim.advanceTo(t);
      return ledCurrent(run) > 0.011; // LED on = D2 read LOW
    };
    expect(set(0, 0.01)).toBe(true); // LOW
    expect(set(2.4, 0.02)).toBe(true); // still LOW (below 2.6 V rising)
    expect(set(2.7, 0.03)).toBe(false); // HIGH
    expect(set(2.4, 0.04)).toBe(false); // still HIGH (above 2.2 V falling)
    expect(set(2.1, 0.05)).toBe(true); // LOW again
  });

  it("after a reset the program reads the button again", () => {
    const { run, cosim } = start(buttonCircuit());
    cosim.advanceTo(0.02);
    run.setProps([{ part: "s1", key: "pressed", value: true }]);
    cosim.advanceTo(0.03);
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
    cosim.resetBoard("a1");
    expect(ledCurrent(run)).toBeLessThan(1e-6);
    run.setProps([{ part: "s1", key: "pressed", value: false }]);
    cosim.advanceTo(0.04);
    expect(ledCurrent(run)).toBeLessThan(1e-6); // released: HIGH, off
    run.setProps([{ part: "s1", key: "pressed", value: true }]);
    cosim.advanceTo(0.05);
    expect(ledCurrent(run)).toBeGreaterThan(0.011);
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

describe("PWM into the circuit (ADR 034)", { timeout: 60_000 }, () => {
  /** Fade: D9 → 220 Ω → LED → GND. */
  const fadeCircuit = () =>
    circuit(
      [
        ["A1", "board.arduino-uno", { program: "fade" }],
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
      ],
      [
        ["A1.D9", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "A1.GND"],
      ],
    );

  it("switches the LED at 490 Hz; its mean current follows the duty", () => {
    const { run, cosim } = start(fadeCircuit());
    // Step 25 (0.75–0.78 s): analogWrite(9, 125), duty 125 / 255 = 49 %.
    const period = 1 / (16e6 / 64 / 510);
    const from = 0.755;
    expect(cosim.advanceTo(from)).toEqual({ ok: true });
    const samples = 900;
    let sum = 0;
    let on = 0;
    for (let i = 1; i <= samples; i++) {
      expect(cosim.advanceTo(from + (i / samples) * 9 * period)).toEqual({ ok: true });
      const current = ledCurrent(run);
      sum += current;
      if (current > 0.011) on++;
    }
    // On: ≈ 12.6 mA, off: 0; on for 49 % of the samples, mean ≈ 49 % of 12.6 mA.
    expect(on / samples).toBeCloseTo(125 / 255, 1);
    expect(sum / samples).toBeGreaterThan(0.49 * 0.0126 * 0.9);
    expect(sum / samples).toBeLessThan(0.49 * 0.0126 * 1.1);
  });
});

describe("unwired board pins (ADR 034 §3)", () => {
  // D9 driven HIGH, D2 with its pull-up, both wired to nothing; D13 lights an LED.
  const drive = encodeDrive(
    new Map([
      ["D9", "output-high"],
      ["D2", "input-pullup"],
      ["D13", "output-high"],
    ] as const),
  );
  const parts = [
    ["A1", "board.arduino-uno", { program: "none", drive }],
    ["R1", "resistor", { resistance: 220 }],
    ["D1", "led", { color: "red" }],
  ] as const;
  const readout = (
    list: readonly { id: string; readouts: readonly { key: string; value: number }[] }[],
    key: string,
  ) => list.find((p) => p.id === "a1")?.readouts.find((r) => r.key === key)?.value ?? NaN;

  for (const [name, returnPin] of [
    ["board GND as the reference", "A1.GND"],
    ["a ground symbol", "0"],
  ] as const) {
    it(`reads the same as a full solve, with ${name}`, () => {
      const nets: [string, string][] = [
        ["A1.D13", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", returnPin],
      ];
      if (returnPin === "0") nets.push(["A1.GND", "0"]);
      const input = circuit([...parts], nets);
      const dc = solveCircuitDc(input, componentFor);
      if (!dc.ok) throw new Error("DC did not solve");
      const transient = createCircuitTransient(input, componentFor);
      if (!transient.ok) throw new Error("transient did not start");
      expect(transient.run.advanceTo(1e-3)).toEqual({ ok: true });
      const sampled = transient.run.sample().parts;
      for (const key of ["v_D9", "v_D2", "v_D13", "i_D13"]) {
        expect(readout(sampled, key), key).toBeCloseTo(readout(dc.parts, key), 9);
      }
      expect(readout(sampled, "v_D9")).toBeGreaterThan(4.99);
      expect(readout(sampled, "v_D2")).toBeGreaterThan(4.99); // the pull-up, nothing loading it
    });
  }
});

describe("what a person sees under PWM (ADR 034 §4)", { timeout: 60_000 }, () => {
  it("the LED's averaged brightness follows the duty; its instantaneous value switches", () => {
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "fade" }],
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
      ],
      [
        ["A1.D9", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "A1.GND"],
      ],
    );
    const { run, cosim } = start(input);
    const brightness = () => {
      const led = run.sample().parts.find((p) => p.id === "d1")!;
      return {
        now: led.readouts.find((r) => r.key === "brightness")!.value,
        seen: led.averages!.brightness!,
      };
    };
    // Full on (analogWrite 255 from 1.53 s): ≈ 12.6 mA of the rated 20 mA.
    expect(cosim.advanceTo(1.555)).toEqual({ ok: true });
    const full = brightness().now;
    expect(full).toBeGreaterThan(0.6);
    // Brightness 125 (0.75–0.78 s, after 120 and before 130): the eye sees ≈ 49 % of full,
    // while the instantaneous value is either full or off.
    const { run: run2, cosim: cosim2 } = start(input);
    expect(cosim2.advanceTo(0.777)).toEqual({ ok: true });
    const led = run2.sample().parts.find((p) => p.id === "d1")!;
    const seen = led.averages!.brightness!;
    expect(seen / full).toBeGreaterThan(0.44);
    expect(seen / full).toBeLessThan(0.54);
    const now = led.readouts.find((r) => r.key === "brightness")!.value;
    expect(now < 1e-4 || Math.abs(now - full) < 0.01).toBe(true);
  });
});

describe("the Inspector's PWM rows (ADR 034 §4)", { timeout: 60_000 }, () => {
  it("adds duty, frequency and average voltage for a PWM pin, nothing for a steady one", () => {
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "fade" }],
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
      ],
      [
        ["A1.D9", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "A1.GND"],
      ],
    );
    const { run, cosim } = start(input);
    const rows = () => {
      const board = cosim.withTimerReadouts(run.sample().parts).find((p) => p.id === "a1")!;
      return new Map(board.readouts.map((r) => [r.key, r]));
    };
    expect(cosim.advanceTo(0.015)).toEqual({ ok: true }); // analogWrite(9, 0): LOW, no timer
    expect(rows().has("duty_D9")).toBe(false);
    expect(cosim.advanceTo(0.775)).toEqual({ ok: true }); // brightness 125
    const now = rows();
    expect(now.get("analogWrite_D9")).toMatchObject({ label: "D9 analogWrite", value: 125 });
    expect(now.get("duty_D9")).toMatchObject({ label: "D9 PWM duty", quantity: "percent" });
    expect(now.get("frequency_D9")!.label).toBe("D9 frequency");
    expect(now.get("average_D9")!.label).toBe("D9 average");
    expect(now.get("duty_D9")!.value).toBeCloseTo(125 / 255, 6);
    expect(now.get("frequency_D9")!.value).toBeCloseTo(490.196, 2);
    // A meter on D9 would read about 49 % of the HIGH level (≈ 4.4 V with the LED's current).
    const average = now.get("average_D9")!.value;
    expect(average).toBeGreaterThan(1.8);
    expect(average).toBeLessThan(2.6);
  });
});

describe("a passive buzzer plays tone() (ADR 034 §5)", { timeout: 60_000 }, () => {
  it("is heard at the note's frequency while it plays, and is silent after noTone", () => {
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "melody" }],
        ["R1", "resistor", { resistance: 100 }],
        ["BZ1", "buzzer.passive", {}],
      ],
      [
        ["A1.D8", "R1.1"],
        ["R1.2", "BZ1.+"],
        ["BZ1.-", "A1.GND"],
      ],
    );
    const { run, cosim } = start(input);
    const buzzer = () => run.sample().parts.find((p) => p.id === "bz1")!;
    // C4 (262 Hz asked, 262.6 Hz played) at 0.2 s; A4 (440.1 Hz) in the sixth note.
    expect(cosim.advanceTo(0.2)).toEqual({ ok: true });
    expect(buzzer().tone!.frequency).toBeCloseTo(toneTimer2(262).sounds, 0);
    // The swing: 0 ↔ the HIGH level across the coil (5 V × 167 Ω / (25 + 100 + 167) Ω ≈ 2.85 V).
    expect(buzzer().tone!.swing).toBeGreaterThan(2.3);
    expect(buzzer().tone!.swing).toBeLessThan(3.2);
    expect(buzzer().readouts.find((r) => r.key === "pitch")!.value).toBeCloseTo(262.6, 0);
    expect(cosim.advanceTo(5 * 0.3 + 0.2)).toEqual({ ok: true });
    expect(buzzer().tone!.frequency).toBeCloseTo(toneTimer2(440).sounds, 0);
    // In the 1 s pause after the scale: no tone.
    expect(cosim.advanceTo(8 * 0.3 + 0.5)).toEqual({ ok: true });
    expect(buzzer().tone).toBeUndefined();
  });

  it("is silent in the 50 ms between two notes, and the next note starts at its own pitch", () => {
    const input = circuit(
      [
        ["A1", "board.arduino-uno", { program: "melody" }],
        ["R1", "resistor", { resistance: 100 }],
        ["BZ1", "buzzer.passive", {}],
      ],
      [
        ["A1.D8", "R1.1"],
        ["R1.2", "BZ1.+"],
        ["BZ1.-", "A1.GND"],
      ],
    );
    const { run, cosim } = start(input);
    const tone = () => run.sample().parts.find((p) => p.id === "bz1")!.tone;
    // C4 ends at 250 ms: gone within 4 periods (15 ms), still gone just before D4 at 300 ms.
    for (const at of [0.27, 0.285, 0.299]) {
      expect(cosim.advanceTo(at)).toEqual({ ok: true });
      expect(tone(), `${at} s`).toBeUndefined();
    }
    // D4 from its first full period on: never the gap read as one long period (it was 37 Hz).
    for (let at = 0.301; at < 0.34; at += 0.001) {
      expect(cosim.advanceTo(at)).toEqual({ ok: true });
      const heard = tone();
      if (heard) expect(heard.frequency, `${at} s`).toBeCloseTo(toneTimer2(294).sounds, 0);
    }
    expect(tone()).toBeDefined();
  });
});
