import { readFileSync } from "node:fs";
import {
  ARDUINO_LIBRARIES,
  EXAMPLES,
  Esp32Chip,
  LIBRARY_EXAMPLES,
  compareTraces,
  generateSketch,
  packEdges,
  type GoldenTrace,
} from "@robosim/core";
import { describe, expect, it } from "vitest";
import { b, program } from "../../../../../../packages/core/src/blocks/testing";
import { SERVICE, TIMEOUT_MS, buildEsp32 } from "./compile-for-tests";

/**
 * The gallery's sketches for the Uno, unchanged on the virtual ESP32 (ADR 045): those that need only the
 * functions it has must do what they do on the emulated Uno (their golden traces, ADR 044), pin 13 being
 * GPIO 13. Every other one must be refused in words that say why.
 */
type Run = {
  /** The push button joins pin 2 to GND. */
  readonly presses?: readonly (readonly [from: number, to: number])[];
  readonly type?: readonly [at: number, text: string];
  /** It blinks LED_BUILTIN: pin 13 of the Uno, GPIO 2 of this board. */
  readonly ownLed?: boolean;
  /** How far a change may be from the Uno's, µs: its instructions take longer. */
  readonly tolerance?: number;
};

const BUTTON = 2;
const TX = 1;
/**
 * Text counts here when it enters the serial port, on the Uno when it has left the pin: a full buffer
 * (128) and the print() that waits for room in it.
 */
const UNSENT = 128 + 16;
/** The Uno's millis() counts in steps of 1.024 ms. */
const UNO_MILLIS_US = 1_100;

const RUNS: Readonly<Record<string, Run>> = {
  "arduino-blink": { ownLed: true },
  "arduino-traffic-light": {},
  "arduino-button": {
    presses: [
      [0.1, 0.2],
      [0.3, 0.5],
    ],
  },
  "arduino-counter": {
    presses: [
      [0.1, 0.2],
      [0.4, 0.7],
      [0.9, 1],
    ],
    // It looks at the button every 20 ms, and the Uno's computing adds 12 µs to each round.
    tolerance: 1_000,
  },
  "arduino-relay-timer": {
    presses: [
      [0.1, 0.2],
      [1.5, 1.6],
    ],
    tolerance: UNO_MILLIS_US,
  },
  "arduino-plotter": {},
  "arduino-serial": { type: [0.15, "Hi 5!"] },
};

/** Compile too, but have no golden trace to compare with, or wait for a time by chance (reaction). */
const COMPILES: ReadonlySet<string> = new Set([
  "arduino-fade",
  "arduino-melody",
  "arduino-motor-pwm",
  "arduino-reaction",
  "blocks-blink",
  "blocks-button",
  "library-bounce2",
  "library-liquidcrystal",
  "library-stepper",
]);

const golden = (id: string) =>
  JSON.parse(readFileSync(new URL(`./golden/${id}.json`, import.meta.url), "utf8")) as GoldenTrace;

const filesOf = (id: string) => {
  const files = [...EXAMPLES, ...LIBRARY_EXAMPLES].find((e) => e.id === id)?.sketches?.[0]?.files;
  if (!files) throw new Error(`no sketch for ${id}`);
  return files;
};

function record(program: Uint8Array, seconds: number, { presses = [], type }: Run): GoldenTrace {
  const level = new Map<number, number>();
  const edges: Record<string, number[]> = {};
  let serial = "";
  const chip = new Esp32Chip(program, {
    onSerial: (bytes) => (serial += String.fromCharCode(...bytes)),
    onPin: (pin, driven, timeUs) => {
      // The serial port has its text: the golden traces leave its pin out, too.
      if (pin === TX || (driven ?? 0) === (level.get(pin) ?? 0)) return;
      level.set(pin, driven ?? 0);
      (edges[`D${pin}`] ??= []).push(timeUs);
    },
  });
  const events: [number, () => void][] = presses.flatMap(([from, to]) => [
    [from, () => chip.setInput(BUTTON, 0)],
    [to, () => chip.setInput(BUTTON, null)],
  ]);
  if (type) events.push([type[0], () => chip.sendSerial(new TextEncoder().encode(type[1]))]);
  for (const [at, happen] of events) {
    chip.runUntil(at * 1e6);
    happen();
  }
  chip.runUntil(seconds * 1e6);
  const pins = Object.entries(edges).map(([name, times]) => [name, packEdges(times)]);
  return { seconds, pins: Object.fromEntries(pins), serial };
}

it("the Libraries window offers for the ESP32 exactly the libraries whose example compiles", () => {
  const offered = ARDUINO_LIBRARIES.filter((l) => l.esp32 && !l.only).map((l) => l.example);
  expect(offered.sort()).toEqual([...COMPILES].filter((id) => id.startsWith("library-")).sort());
});

describe.skipIf(!SERVICE)("the gallery's sketches on the virtual ESP32 (ADR 045)", () => {
  it.each(Object.entries(RUNS))(
    "%s does the same as on the Uno",
    { timeout: TIMEOUT_MS },
    async (id, run) => {
      const result = await buildEsp32(filesOf(id));
      if (result.kind !== "compiled") throw new Error(JSON.stringify(result));
      const uno = golden(id);
      const pins = Object.fromEntries(
        Object.entries(uno.pins)
          .filter(([name]) => !(run.presses && name === `D${BUTTON}`))
          .map(([name, edges]) => [run.ownLed && name === "D13" ? "D2" : name, edges]),
      );
      const actual = record(result.program, uno.seconds, run);
      const serial = actual.serial.slice(0, uno.serial.length);
      expect(actual.serial.length - serial.length).toBeLessThanOrEqual(UNSENT);
      expect(compareTraces({ ...uno, pins }, { ...actual, serial }, run.tolerance ?? 200)).toEqual(
        [],
      );
    },
  );

  it("blocks with a servo, a dimmed pin and a tone compile", { timeout: TIMEOUT_MS }, async () => {
    const { code } = generateSketch(
      program([
        b("servo_write", { PIN: "18" }),
        b("analog_write", { PIN: "4" }),
        b("play_tone", { PIN: "5" }),
        b("stop_tone", { PIN: "5" }),
      ]),
      "board.esp32-devkit",
    );
    const result = await buildEsp32([{ name: "Blocks.ino", content: code }]);
    if (result.kind !== "compiled") throw new Error(JSON.stringify(result));
    const chip = new Esp32Chip(result.program);
    chip.runUntil(100_000);
    expect(chip.pwmProblems).toEqual([]);
    expect(chip.inUse(18)).toBe(true);
  });

  it("a servo sketch of the Uno is told the library to use", { timeout: TIMEOUT_MS }, async () => {
    const result = await buildEsp32(filesOf("blocks-servo"));
    if (result.kind !== "errors") throw new Error(result.kind);
    expect(result.diagnostics[0]!.message).toContain("write #include <ESP32Servo.h>");
  });

  const others = [...EXAMPLES, ...LIBRARY_EXAMPLES]
    .filter(
      ({ id, parts, sketches }) =>
        !(id in RUNS) && sketches && parts.some(({ type }) => type === "board.arduino-uno"),
    )
    .map(({ id }) => id);
  it.each(others)(
    "%s compiles, or the first error says why not",
    { timeout: TIMEOUT_MS },
    async (id) => {
      const result = await buildEsp32(filesOf(id));
      if (result.kind === "failed") throw new Error(result.message);
      // A sketch that compiles from now on belongs into COMPILES, or better into RUNS.
      expect(result.kind).toBe(COMPILES.has(id) ? "compiled" : "errors");
      if (result.kind === "errors") {
        expect(result.diagnostics.find((d) => d.severity === "error")?.message).toMatch(
          /on the virtual ESP32|ESP32Servo|Arduino Uno's chip|no pin A\d/,
        );
      }
    },
  );
});
