import { readFileSync } from "node:fs";
import {
  ARDUINO_LIBRARIES,
  accuracyFor,
  componentFor,
  connectivityOf,
  createCircuitTransient,
  createCosim,
  exampleById,
  exampleProject,
  libraryExampleById,
  readCompileResponse,
  startBoards,
} from "@robosim/core";
import { describe, expect, it } from "vitest";

/**
 * The libraries of the Code panel (ADR 038 §5). The list is what the compile image installs; and,
 * with a compile service at COMPILE_SERVICE_URL (CI starts one), every library's example is compiled
 * there and its program run on the emulated board, in its circuit.
 */

const LIBRARIES = new URL("../../../../../compile/docker/libraries.txt", import.meta.url);

it("lists exactly the libraries, versions and licences the compile service installs", () => {
  const installed = readFileSync(LIBRARIES, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const [library = "", licence] = line.split(" | ");
      const at = library.lastIndexOf("@");
      return { name: library.slice(0, at), version: library.slice(at + 1), licence };
    });
  const listed = new Map(ARDUINO_LIBRARIES.map((l) => [l.name, l]));
  const brought = new Map(
    ARDUINO_LIBRARIES.flatMap((l) => (l.brings ?? []).map((b) => [b.name, b.version] as const)),
  );
  for (const { name, version, licence } of installed) {
    const library = listed.get(name);
    if (library) expect([name, library.version, library.licence]).toEqual([name, version, licence]);
    else expect([name, brought.get(name)]).toEqual([name, version]);
  }
  const names = new Set(installed.map((l) => l.name));
  const fromUs = ARDUINO_LIBRARIES.filter((l) => l.version !== null).map((l) => l.name);
  expect([...fromUs, ...brought.keys()].filter((name) => !names.has(name))).toEqual([]);
});

const SERVICE = process.env.COMPILE_SERVICE_URL;
/** On 0.1 CPU a library takes 5-15 s, the first one longer. */
const TIMEOUT_MS = 180_000;

const exampleOf = (id: string) => {
  const example = exampleById(id) ?? libraryExampleById(id);
  if (!example) throw new Error(`no example ${id}`);
  return example;
};

async function compile(id: string): Promise<string> {
  const files = exampleOf(id).sketches?.[0]?.files ?? [];
  for (;;) {
    const response = await fetch(`${SERVICE}/compile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board: "arduino-uno", files }),
    });
    if (response.status === 429) {
      const wait = Number(response.headers.get("retry-after") ?? 10);
      await new Promise((done) => setTimeout(done, wait * 1000));
      continue;
    }
    const result = readCompileResponse(response.status, await response.json(), null);
    if (result?.kind !== "compiled") throw new Error(`${id}: ${JSON.stringify(result)}`);
    return result.hex;
  }
}

/** The example's circuit with its compiled sketch on the board. */
function run(id: string, hex: string) {
  const project = exampleProject(exampleOf(id));
  const { input } = connectivityOf({
    ...project,
    parts: project.parts.map((p) =>
      p.id === "a1" ? { ...p, props: { ...p.props, program: "sketch" } } : p,
    ),
  });
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input, new Map([["a1", hex]]));
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  let printed = "";
  return {
    circuit: started.run,
    warnings: () => cosim.warnings(),
    /** The text on a display. */
    text: (name: string) =>
      cosim.withChipReadouts(started.run.sample().parts).find((p) => p.designator === name)?.screen
        ?.text,
    /** Runs to `time` (s); what the board has printed so far. */
    to(time: number): string {
      const moved = cosim.advanceTo(time);
      if (!moved.ok) throw new Error(moved.message);
      for (const { bytes } of cosim.takeSerial()) printed += String.fromCharCode(...bytes);
      return printed;
    },
    value(name: string, key: string): number {
      const parts = cosim.withChipReadouts(started.run.sample().parts);
      const part = parts.find((p) => p.designator === name);
      return part?.readouts.find((r) => r.key === key)?.value ?? NaN;
    },
  };
}

type Running = ReturnType<typeof run>;

/** What each example must do with the program the service made of it. */
const BEHAVIOUR: Readonly<Record<string, (board: Running) => void>> = {
  "arduino-servo": (b) => {
    b.to(0.6);
    expect((b.value("M1", "angle") * 180) / Math.PI).toBeCloseTo(45, 0);
  },
  "arduino-lcd": (b) => {
    b.to(1.3);
    expect(b.text("DS1")?.[0]?.trimEnd()).toBe("Hello, RoboSim!");
  },
  "arduino-oled-spi": (b) => {
    b.to(0.5);
    expect(b.value("DS1", "pixels")).toBeGreaterThan(100);
  },
  "library-i2c-scanner": (b) => {
    const text = b.to(0.6);
    expect(text).toBe("Found a device at 0x27\r\nFound a device at 0x3C\r\n2 on the bus.\r\n");
  },
  "library-bounce2": (b) => {
    const press = (value: boolean) => b.circuit.setProps([{ part: "sw1", key: "pressed", value }]);
    expect(b.to(0.2)).toBe("");
    press(true);
    expect(b.to(0.4)).toBe("Presses: 1\r\n");
    expect(b.value("LED1", "current")).toBeGreaterThan(0.01);
    press(false);
    b.to(0.6);
    press(true);
    expect(b.to(0.8)).toBe("Presses: 1\r\nPresses: 2\r\n");
    expect(b.value("LED1", "current")).toBeLessThan(1e-6);
  },
  "library-rtclib": (b) => {
    expect(b.to(2.2)).toBe("2027-01-01 12:00:00\r\n2027-01-01 12:00:01\r\n2027-01-01 12:00:02\r\n");
  },
  "library-stepper": (b) => {
    const on = () => [1, 2, 3, 4].filter((n) => b.value(`LED${n}`, "current") > 0.005).join("");
    const seen = [0.75, 1.25, 1.75, 2.25, 2.75].map((t) => (b.to(t), on()));
    // Two coils at a time, in the library's order: 1-3, 2-3, 2-4, 1-4.
    const cycle = ["13", "23", "24", "14"];
    const first = cycle.indexOf(seen[0] ?? "");
    expect(first, seen.join(" ")).toBeGreaterThanOrEqual(0);
    expect(seen).toEqual(seen.map((_, i) => cycle[(first + i) % 4]));
  },
  "library-dht": (b) => {
    expect(b.to(2.5)).toBe("No answer from the sensor on pin 2.\r\n");
  },
  "library-dallas": (b) => {
    expect(b.to(1)).toContain("No sensor on pin 2.\r\n");
  },
  "library-ledcontrol": (b) => {
    expect(b.to(0.3)).toBe("Picture sent.\r\n");
  },
  "library-liquidcrystal": (b) => {
    expect(b.to(0.3)).toBe("Text sent.\r\n");
  },
};

const IDS = [...new Set(ARDUINO_LIBRARIES.map((l) => l.example))];

it("has a check for the example of every library, at least ten examples", () => {
  expect(Object.keys(BEHAVIOUR).sort()).toEqual([...IDS].sort());
  expect(IDS.length).toBeGreaterThanOrEqual(10);
});

describe.skipIf(!SERVICE)("each library's example, compiled by the service", () => {
  it.each(IDS)("%s compiles and does what it says", { timeout: TIMEOUT_MS }, async (id) => {
    const board = run(id, await compile(id));
    BEHAVIOUR[id]?.(board);
    expect(board.warnings()).toEqual([]);
  });
});
