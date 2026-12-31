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
  type GoldenTrace,
} from "@robosim/core";
import { describe, expect, it } from "vitest";
import { SERVICE, TIMEOUT_MS, build } from "./compile-for-tests";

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
  "arduino-counter": { seconds: 1.2, then: [...press(0.1), ...press(0.4, 0.3), ...press(0.9)] },
};

const fileOf = (id: string) => new URL(`./golden/${id}.json`, import.meta.url);

/** Compiles an example's sketch and runs it in the example's circuit. */
async function record(id: string, { seconds, then = [] }: Run): Promise<GoldenTrace> {
  const example = exampleById(id);
  const files = example?.sketches?.[0]?.files;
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
  to(seconds);
  return goldenTrace(recording, serial);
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

it("every sketch to be compared has its golden trace", () => {
  if (RECORD) return;
  expect(Object.keys(RUNS).filter((id) => !existsSync(fileOf(id)))).toEqual([]);
});

describe.skipIf(!SERVICE)("the checks of the examples that need an upload (ADR 044 §5)", () => {
  const checks = EXAMPLES.filter((example) => example.needsUpload).flatMap((example) =>
    example.checks.map((check) => [`${example.id}: ${check.label}`, example, check] as const),
  );
  it.each(checks)("%s", { timeout: TIMEOUT_MS }, async (_, example, check) => {
    const hex = await build(example.id, example.sketches?.[0]?.files ?? [], "arduino-uno");
    const outcome = measureCheck(example, check, null, new Map([["a1", hex]]));
    if (!outcome.ok) throw new Error(outcome.error);
    expect(
      outcome.pass,
      `expected ${check.expected} ± ${outcome.allowed}, got ${outcome.actual}`,
    ).toBe(true);
  });
});
