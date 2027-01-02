import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  EXAMPLES,
  LogicRecording,
  accuracyFor,
  boardById,
  compareTraces,
  componentFor,
  connectivityOf,
  createCircuitTransient,
  createCosim,
  exampleById,
  exampleProject,
  goldenTrace,
  ioPinsOf,
  measureCheck,
  startBoards,
  screenRows,
  type GoldenScreen,
  type GoldenTrace,
} from "@robosim/core";
import { describe, expect, it } from "vitest";
import { SERVICE, TIMEOUT_MS, build, buildEsp32 } from "./compile-for-tests";

/**
 * Golden traces (ADR 044): each sketch of the gallery, compiled by the real compiler and run on the emulated
 * Uno in its circuit, must move its pins exactly as recorded in `golden/`, and write the same text.
 *
 * A change that is wanted: `pnpm golden` (with the compile service running) records anew; look at the
 * difference in git, and say in the commit why it is right. CI only compares.
 */
const RECORD = process.env.UPDATE_GOLDEN === "1" && !process.env.CI;

type Run = {
  readonly seconds: number;
  /** What a person does meanwhile: at a time (s), a part's setting. */
  readonly then?: readonly (readonly [
    at: number,
    part: string,
    key: string,
    value: number | boolean,
  ])[];
  /** Text typed into the Serial Monitor at a time (s). */
  readonly type?: readonly [at: number, text: string];
  /** When to look at the display DS1 (s). */
  readonly look?: readonly number[];
};

const press = (at: number, long = 0.1) =>
  [
    [at, "sw1", "pressed", true],
    [at + long, "sw1", "pressed", false],
  ] as const;

const RUNS: Readonly<Record<string, Run>> = {
  "arduino-blink": { seconds: 4.5 },
  "arduino-fade": { seconds: 2 },
  "arduino-melody": { seconds: 2.6 },
  "arduino-potentiometer": {
    seconds: 0.6,
    then: [
      [0.2, "rv1", "position", 0.9],
      [0.4, "rv1", "position", 0],
    ],
  },
  "arduino-servo": { seconds: 0.5, then: [[0.25, "rv1", "position", 0.75]] },
  "arduino-traffic-light": { seconds: 8.5 },
  "arduino-rgb-mixer": { seconds: 0.4, then: [[0.2, "rv3", "position", 0.7]] },
  "arduino-button": { seconds: 0.6, then: [...press(0.1), ...press(0.3, 0.2)] },
  "arduino-interrupt": { seconds: 0.8, then: [...press(0.1), ...press(0.4)] },
  "arduino-serial": { seconds: 0.3, type: [0.15, "Hi 5!"] },
  "arduino-plotter": { seconds: 0.5 },
  "arduino-night-light": { seconds: 0.4, then: [[0.2, "ldr1", "light", 1]] },
  "arduino-motor-pwm": { seconds: 0.4 },
  "arduino-lcd": { seconds: 2.5, look: [0.5, 1.5, 2.5] },
  "arduino-oled": { seconds: 1.5, look: [0.5, 1.5] },
  "arduino-oled-spi": { seconds: 1.5, look: [0.5, 1.5] },
  "arduino-alarm": {
    seconds: 2,
    then: [
      [0.4, "th1", "temperature", 35],
      [1.1, "th1", "temperature", 29],
      [1.6, "th1", "temperature", 25],
    ],
  },
  "arduino-reaction": { seconds: 5, then: [...press(0.5), ...press(4.5)] },
  "arduino-relay-timer": { seconds: 5, then: [...press(0.1), ...press(1.5)] },
  "arduino-counter": { seconds: 1.2, then: [...press(0.1), ...press(0.4, 0.3), ...press(0.9)] },
};

const fileOf = (id: string) => new URL(`./golden/${id}.json`, import.meta.url);

/**
 * Small mistakes, each of the kind a change to the emulator or a sketch could bring in. The golden trace
 * must catch every one, or it proves nothing.
 */
const MISTAKES: readonly (readonly [
  id: string,
  mistake: string,
  from: string,
  to: string,
  caught: RegExp,
])[] = [
  [
    "arduino-traffic-light",
    "yellow lasts 1 ms too long",
    "show(true, true, false, 1000)",
    "show(true, true, false, 1001)",
    /^D8 went LOW at 4001\.\d+ ms, 1\.0\d\d ms too late/,
  ],
  [
    "arduino-fade",
    "the brightness begins one step of 255 higher",
    "int brightness = 0;",
    "int brightness = 1;",
    /^D9 went (HIGH|LOW) at /,
  ],
  [
    "arduino-counter",
    "one segment of the 2 is wrong",
    "B1011011",
    "B1011111",
    /^D5 (went|should go) LOW at /,
  ],
  [
    "arduino-alarm",
    "no hysteresis",
    "ALARM_OFF = 28.0",
    "ALARM_OFF = 30.0",
    /^D9 went LOW at .* too early/,
  ],
  [
    "arduino-relay-timer",
    "a second press does not start the time anew",
    "pressedAt = millis();",
    "if (!on) pressedAt = millis();",
    /^D7 went LOW at .* too early/,
  ],
  ["arduino-lcd", "a wrong letter", "Hello", "Hallo", /^the display at 1\.5 s shows "Hallo/],
  ["arduino-serial", "a wrong character", "Hello", "Hallo", /^wrote "Hallo/],
];

/** Compiles an example's sketch and runs it in the example's circuit. */
async function record(
  id: string,
  { seconds, then = [], type, look = [] }: Run,
  change: (code: string) => string = (code) => code,
): Promise<GoldenTrace> {
  const example = exampleById(id);
  const files = example?.sketches?.[0]?.files.map(({ name, content }) => ({
    name,
    content: change(content),
  }));
  if (!example || !files) throw new Error(`no sketch for ${id}`);
  const hex = await build(id, files, "arduino-uno");
  const project = exampleProject(example);
  const parts = project.parts.map((part) =>
    part.id === "a1" ? { ...part, props: { ...part.props, program: "sketch" } } : part,
  );
  const { input } = connectivityOf({ ...project, parts });
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input, new Map([["a1", hex]]));
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  const recording = new LogicRecording(ioPinsOf(boardById("arduino-uno")!));
  let serial = "";
  const to = (time: number) => {
    const moved = cosim.advanceTo(time);
    if (!moved.ok) throw new Error(moved.message);
    for (const chunk of cosim.takePins()) recording.append(chunk);
    for (const { bytes } of cosim.takeSerial()) serial += String.fromCharCode(...bytes);
  };
  for (const [at, part, key, value] of then) {
    to(at);
    started.run.setProps([{ part, key, value }]);
  }
  if (type) {
    to(type[0]);
    cosim.writeSerial("a1", new TextEncoder().encode(type[1]));
  }
  const screens: GoldenScreen[] = look.map((at) => {
    to(at);
    const sample = started.run.sample();
    const { screen } = cosim.withChipReadouts(sample.parts).find((p) => p.id === "ds1") ?? {};
    if (!screen) throw new Error("no display DS1");
    return { at, rows: screenRows(screen) };
  });
  to(seconds);
  return goldenTrace(recording, serial, screens);
}

describe.skipIf(!SERVICE)("golden traces (ADR 044)", () => {
  it.each(Object.entries(RUNS))("%s", { timeout: TIMEOUT_MS }, async (id, run) => {
    const actual = await record(id, run);
    if (RECORD) {
      writeFileSync(fileOf(id), `${JSON.stringify(actual)}\n`);
      return;
    }
    const golden = JSON.parse(readFileSync(fileOf(id), "utf8")) as GoldenTrace;
    expect(compareTraces(golden, actual)).toEqual([]);
  });
});

describe.skipIf(!SERVICE || RECORD)("a broken sketch does not match its golden trace", () => {
  it.each(MISTAKES)("%s: %s", { timeout: TIMEOUT_MS }, async (id, _, from, to, caught) => {
    const actual = await record(id, RUNS[id]!, (code) => {
      expect(code.split(from), `${from} once in ${id}`).toHaveLength(2);
      return code.replace(from, to);
    });
    const golden = JSON.parse(readFileSync(fileOf(id), "utf8")) as GoldenTrace;
    expect(compareTraces(golden, actual).filter((said) => caught.test(said))).not.toEqual([]);
  });
});

it("every sketch for the Uno in the gallery has its golden trace", () => {
  if (RECORD) return;
  // Those made of blocks are compared with their blocks, on the same emulator (ADR 043).
  const sketches = EXAMPLES.filter(
    ({ parts, sketches: all }) =>
      all?.some(({ blocks }) => !blocks) && parts.some(({ type }) => type === "board.arduino-uno"),
  ).map(({ id }) => id);
  expect(sketches).toHaveLength(20);
  expect(Object.keys(RUNS).sort()).toEqual([...sketches].sort());
  expect(sketches.filter((id) => !existsSync(fileOf(id)))).toEqual([]);
});

describe.skipIf(!SERVICE)("the checks of the examples that need an upload (ADR 044 §5)", () => {
  const checks = EXAMPLES.filter((example) => example.needsUpload).flatMap((example) =>
    example.checks.map((check) => [`${example.id}: ${check.label}`, example, check] as const),
  );
  it.each(checks)("%s", { timeout: TIMEOUT_MS }, async (_, example, check) => {
    const files = example.sketches?.[0]?.files ?? [];
    let program: string;
    if (example.parts.some(({ type }) => type === "board.esp32-devkit")) {
      const result = await buildEsp32(files);
      if (result.kind !== "compiled") throw new Error(JSON.stringify(result));
      program = result.text;
    } else program = await build(example.id, files, "arduino-uno");
    const outcome = measureCheck(example, check, null, new Map([["a1", program]]));
    if (!outcome.ok) throw new Error(outcome.error);
    expect(
      outcome.pass,
      `expected ${check.expected} ± ${outcome.allowed}, got ${outcome.actual}`,
    ).toBe(true);
  });
});
