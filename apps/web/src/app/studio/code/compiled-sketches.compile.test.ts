import { readFileSync } from "node:fs";
import {
  ARDUINO_LIBRARIES,
  BOARD_PARTS,
  EXAMPLES,
  LogicRecording,
  PICO_SKETCH,
  accuracyFor,
  boardById,
  componentFor,
  connectivityOf,
  createCircuitTransient,
  createCosim,
  exampleById,
  exampleProject,
  generateSketch,
  ioPinsOf,
  libraryExampleById,
  measure,
  readCompileResponse,
  startBoards,
  type CircuitInput,
  type SketchFile,
} from "@robosim/core";
import { describe, expect, it } from "vitest";
import {
  b,
  calc,
  n,
  on,
  program,
  read,
  v,
} from "../../../../../../packages/core/src/blocks/testing";

/**
 * Sketches compiled for real and run on the emulated boards, with a compile service at
 * COMPILE_SERVICE_URL (CI starts one): every library's example (ADR 038 §5) on the Uno and on the
 * Mega, whose libraries are built apart, on the Pico where it has something to talk to, and the
 * gallery's sketches unchanged on all four boards (ADR 039 §8, ADR 042 §7). The library list itself is checked against what the image installs.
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

/** Where the Mega has the pins of the example's Uno: its I2C and SPI ports are on others. */
const MEGA_PINS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "arduino-oled-spi": { D11: "D51", D12: "D50", D13: "D52" },
  "*": { A4: "D20", A5: "D21" },
};

const PICO = "board.raspberry-pi-pico";
/** Pin 9 of a sketch is GP9 there, A0 is GP26, and Wire has GP4 and GP5. */
const PICO_PINS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`D${i}`, `GP${i}`])),
  A0: "GP26",
  A4: "GP4",
  A5: "GP5",
  V5: "VBUS",
};
/** Where the knob must not go above the Pico's 3.3 V. */
const FROM_3V3: ReadonlySet<string> = new Set(["arduino-potentiometer", "blocks-knob"]);

const compile = (id: string, board: string) =>
  build(id, exampleOf(id).sketches?.[0]?.files ?? [], board);

async function build(id: string, files: readonly SketchFile[], board: string): Promise<string> {
  for (;;) {
    const response = await fetch(`${SERVICE}/compile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board, files }),
    });
    if (response.status === 429) {
      const wait = Number(response.headers.get("retry-after") ?? 10);
      await new Promise((done) => setTimeout(done, wait * 1000));
      continue;
    }
    const result = readCompileResponse(response.status, await response.json(), null);
    if (result?.kind !== "compiled")
      throw new Error(`${id} for ${board}: ${JSON.stringify(result)}`);
    return result.hex;
  }
}

/** The example's circuit with another board in the Uno's place, wired pin for pin. */
function onBoard(id: string, input: CircuitInput, type: string): CircuitInput {
  if (type === "board.arduino-uno") return input;
  const mega = type === "board.arduino-mega-2560";
  const moved: Readonly<Record<string, string>> = mega
    ? { ...MEGA_PINS["*"], ...MEGA_PINS[id] }
    : type === PICO
      ? { ...PICO_PINS, ...(FROM_3V3.has(id) ? { V5: "V3V3" } : {}) }
      : {};
  const pins = (componentFor(type)?.pins ?? []).map((pin) => pin.id);
  const at = <P extends { part: string; pin: string }>(ref: P): P =>
    ref.part === "a1" ? { ...ref, pin: moved[ref.pin] ?? ref.pin } : ref;
  return {
    ...input,
    parts: input.parts.map((p) => (p.id === "a1" ? { ...p, type, pins } : p)),
    connections: input.connections.map(([a, b]) => [at(a), at(b)]),
    labels: input.labels.map((label) => ({ ...label, pin: at(label.pin) })),
  };
}

/** The example's circuit with its compiled sketch on the board. */
function run(id: string, hex: string, type: string) {
  const project = exampleProject(exampleOf(id));
  const drawn = connectivityOf({
    ...project,
    parts: project.parts.map((p) =>
      p.id === "a1" ? { ...p, props: { ...p.props, program: "sketch" } } : p,
    ),
  });
  const input = onBoard(id, drawn.input, type);
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input, new Map([["a1", hex]]));
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  let printed = "";
  const pins = ioPinsOf(boardById(BOARD_PARTS[type] ?? "")!);
  const recording = new LogicRecording(pins);
  const pico = type === PICO;
  const own = (key: string) =>
    pico ? key.replace(/_([DA]\d+)$/, (_, pin: string) => `_${PICO_PINS[pin]}`) : key;
  return {
    pico,
    /** What a red LED behind 220 Ω carries: at 5 V, or 3.3 V. */
    lit: pico ? 0.0058 : 0.0126,
    /** What the Logic Analyzer reads on a pin from `from` (s) to now (ADR 040). */
    decode(pin: string, from: number) {
      for (const chunk of cosim.takePins()) recording.append(chunk);
      return measure(
        recording.traces[pins.indexOf(pico ? PICO_PINS[pin]! : pin)]!,
        from,
        recording.until,
      );
    },
    circuit: started.run,
    send: (text: string) =>
      cosim.writeSerial(
        "a1",
        [...text].map((c) => c.charCodeAt(0)),
      ),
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
      return part?.readouts.find((r) => r.key === own(key))?.value ?? NaN;
    },
  };
}

type Running = ReturnType<typeof run>;

/** What each example must do with the program the service made of it. */
const BEHAVIOUR: Readonly<Record<string, (board: Running) => void>> = {
  "arduino-servo": (b) => {
    b.to(0.6);
    // The knob gives 1.25 V: a quarter of the Uno's 5 V, 387 / 1023 of the Pico's 3.3 V, 68°. The
    // Pico's own Servo sends 1000 to 2000 µs for 0° to 180°, not 544 to 2400: 1377 µs is 81° here.
    expect((b.value("M1", "angle") * 180) / Math.PI).toBeCloseTo(b.pico ? 80.9 : 45, 0);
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
    expect(b.value("LED1", "current")).toBeCloseTo(b.lit, 3);
    press(false);
    b.to(0.6);
    press(true);
    expect(b.to(0.8)).toBe("Presses: 1\r\nPresses: 2\r\n");
    expect(b.value("LED1", "current")).toBeLessThan(1e-6);
  },
  "library-rtclib": (b) => {
    const lines = [0, 1, 2].map((second) => `2027-01-01 12:00:0${second}\r\n`);
    // The Pico prints its first before the computer has found its USB port.
    expect(b.to(2.2)).toBe(lines.slice(b.pico ? 1 : 0).join(""));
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
    // From setup(), before the computer has found the Pico's USB port: lost, as on a real one.
    expect(b.to(0.3)).toBe(b.pico ? "" : "Picture sent.\r\n");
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

const pressAt = (b: Running, time: number, value: boolean) => {
  b.to(time);
  b.circuit.setProps([{ part: "sw1", key: "pressed", value }]);
};
/** The gallery's sketches that name their pins by number: the same text on every board. */
const SAME_SKETCH: Readonly<Record<string, (board: Running) => void>> = {
  "arduino-blink": (b) => {
    // LED_BUILTIN is the Pico's own LED, not pin 13.
    const light = () => (b.pico ? b.value("A1", "boardLed") * b.lit : b.value("LED1", "current"));
    b.to(0.5);
    expect(light()).toBeCloseTo(b.lit, 3);
    b.to(1.1);
    expect(light()).toBeLessThan(1e-6);
  },
  "arduino-button": (b) => {
    pressAt(b, 0.05, true);
    b.to(0.1);
    expect(b.value("LED1", "current")).toBeCloseTo(b.lit, 3);
  },
  "arduino-serial": (b) => {
    const greeting = b.to(0.3);
    if (!b.pico) expect(greeting).toContain("Hello from the");
    b.send("ok");
    expect(b.to(0.4).slice(greeting.length)).toBe("ok");
  },
  "arduino-fade": (b) => {
    b.to(0.5);
    expect(b.value("A1", "analogWrite_D9")).toBeGreaterThan(50);
    expect(b.value("A1", "frequency_D9")).toBeCloseTo(b.pico ? 1000 : 490.2, b.pico ? -1 : 1);
  },
  "arduino-potentiometer": (b) => {
    expect(b.to(0.3)).toContain("value:512,mV:");
    expect(b.value("A1", "analogRead_A0")).toBe(512);
    // analogWrite(9, 128), read back from the pin.
    const pwm = b.decode("D9", 0.1);
    expect(pwm?.frequency).toBeCloseTo(b.pico ? 1000 : 490.2, b.pico ? -1 : 0);
    expect(pwm?.duty).toBeCloseTo(128 / 255, 2);
  },
  "arduino-interrupt": (b) => {
    pressAt(b, 0.1, true);
    pressAt(b, 0.3, false);
    pressAt(b, 0.5, true);
    const lines = b.to(0.7).trim().split("\r\n");
    expect(lines.map((line) => line.split(",")[0])).toEqual(["press:1", "press:2"]);
  },
  "arduino-melody": (b) => {
    // tone() on pin 8: C4, 261.6 Hz, seen as the buzzer's voltage changing sides.
    let turns = 0;
    let high = false;
    for (let t = 0.05; t < 0.15; t += 0.0002) {
      b.to(t);
      const now = b.value("BZ1", "voltage") > 1;
      if (now && !high) turns++;
      high = now;
    }
    expect(turns).toBeGreaterThanOrEqual(25);
    expect(turns).toBeLessThanOrEqual(27);
  },
};

const compiled = async (id: string, type: string, check: ((b: Running) => void) | undefined) => {
  const board = run(id, await compile(id, BOARD_PARTS[type] ?? ""), type);
  check?.(board);
  expect(board.warnings()).toEqual([]);
};

describe.skipIf(!SERVICE)("each library's example, compiled by the service", () => {
  describe.each(["board.arduino-uno", "board.arduino-mega-2560"])("%s", (type) => {
    it.each(IDS)("%s compiles and does what it says", { timeout: TIMEOUT_MS }, (id) =>
      compiled(id, type, BEHAVIOUR[id]),
    );
  });
});

describe.skipIf(!SERVICE)("the same sketch on every board", () => {
  const arduinos = Object.keys(BOARD_PARTS).filter(
    (type) => boardById(BOARD_PARTS[type]!)?.mcu.emulator === "avr8js",
  );
  describe.each(arduinos)("%s", (type) => {
    it.each(Object.keys(SAME_SKETCH))("%s", { timeout: TIMEOUT_MS }, (id) =>
      compiled(id, type, SAME_SKETCH[id]),
    );
  });
});

/** No virtual device is on the Pico's I2C and SPI ports yet (ADR 041 §9): these only have to compile. */
const NEEDS_A_BUS: ReadonlySet<string> = new Set([
  "arduino-lcd",
  "arduino-oled-spi",
  "library-i2c-scanner",
]);

describe.skipIf(!SERVICE)("the same sketches and libraries on the Pico (ADR 042 §7)", () => {
  it.each(Object.keys(SAME_SKETCH))("%s", { timeout: TIMEOUT_MS }, (id) =>
    compiled(id, PICO, SAME_SKETCH[id]),
  );
  it.each(IDS)("%s", { timeout: TIMEOUT_MS }, (id) =>
    compiled(id, PICO, NEEDS_A_BUS.has(id) ? (b) => void b.to(0.3) : BEHAVIOUR[id]),
  );
});

describe.skipIf(!SERVICE)("a sketch on the Pico (ADR 042)", () => {
  const start = async (content: string) => {
    const name = "Pico.ino";
    const hex = await build(name, [{ name, content }], "raspberry-pi-pico");
    return run("pico-blink", hex, "board.raspberry-pi-pico");
  };

  it(
    "Blink: the LED on the board and the one on GP15, 3.3 V",
    { timeout: TIMEOUT_MS },
    async () => {
      const b = await start(PICO_SKETCH);
      for (const [time, on] of [
        [0.25, true],
        [0.75, false],
        [1.25, true],
      ] as const) {
        b.to(time);
        expect(b.value("LED1", "current")).toBeCloseTo(on ? 0.0058 : 0, 3);
        expect(b.value("A1", "boardLed")).toBeCloseTo(on ? 1 : 0, 2);
      }
      expect(b.warnings()).toEqual([]);
    },
  );

  it(
    "Serial: from the first line once the computer is there",
    { timeout: TIMEOUT_MS },
    async () => {
      const b = await start(`void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("Hello from setup");
  Serial.println(sin(0.5) + 1.0 / 3, 6);
}
void loop() {
  Serial.println(millis() / 100);
  delay(100);
}
`);
      expect(b.to(0.5)).toMatch(/^Hello from setup\r\n0\.812759\r\n(\d\r\n){3,5}$/);
    },
  );
});

/** Every block once, in a program whose results can be checked (ADR 043 §6). */
const EVERY_BLOCK = (() => {
  const say = (NAME: string, VALUE: ReturnType<typeof b>) => b("serial_value", { NAME, VALUE });
  const set = (id: string, VALUE: ReturnType<typeof b>) =>
    b("variable_set", { VAR: { id }, VALUE });
  const range = { FROM1: n(0), FROM2: n(1023), TO1: n(0), TO2: n(255) };
  const lit = b("pin_read", { PIN: "2" });
  return program(
    [
      set("half", calc(n(5), "DIV", n(2))),
      b("repeat", { TIMES: n(3), DO: b("variable_change", { VAR: { id: "count" }, BY: n(1) }) }),
      say("half", v("half")),
      say("count", v("count")),
      say("large", calc(n(300), "MUL", n(200))),
      say("read", calc(read(), "MUL", n(5000))),
      say("map", b("map", { VALUE: read(), ...range })),
      say("left", b("remainder", { A: n(7), B: n(3) })),
      say("part", b("remainder", { A: n(7.5), B: n(2) })),
      b("serial_print", { VALUE: b("text", { TEXT: 'a "b" \\ ' }), END: "STAY" }),
      b("serial_print", { VALUE: lit }),
      b("if_else", {
        IF: b("both", {
          A: b("compare", { A: b("seconds"), OP: "GE", B: n(0) }),
          OP: "AND",
          B: b("not", { A: b("state", { STATE: "OFF" }) }),
        }),
        DO: b("pin_write", { PIN: "13", STATE: on() }),
        ELSE: b("pin_write", { PIN: "13", STATE: on("OFF") }),
      }),
      b("if", { IF: lit, DO: b("board_led", { STATE: on() }) }),
      b("pin_write", { PIN: "12", STATE: b("not", { A: b("pin_read", { PIN: "2" }) }) }),
      // Not pin 9: the servo has its timer on an Uno (the hint on the block says so).
      b("analog_write", { PIN: "6", VALUE: n(128) }),
      b("wait_ms", { MS: n(50) }),
      b("if", { IF: b("button", { PIN: "4" }), DO: b("servo_write", { PIN: "5", ANGLE: n(9) }) }),
      say("dice", b("random", { FROM: n(4), TO: n(4) })),
      b("play_note", { PIN: "8", SECONDS: n(0.02) }),
      b("play_tone", { PIN: "8", HZ: n(500) }),
      b("stop_tone", { PIN: "8" }),
      b("repeat_while", { IF: on(), DO: b("wait_seconds", { SECONDS: n(0.1) }) }),
    ].map((block, i) => ({ ...block, id: `step-${i}` })),
    [b("wait_seconds", { SECONDS: n(0.1) })],
    { half: "half", count: "how many?" },
  );
})();

/** The gallery's block examples do what their built-in programs do. */
const BLOCK_EXAMPLES: Readonly<Record<string, (board: Running) => void>> = {
  "blocks-blink": (r) => {
    r.to(0.5);
    expect(r.value("LED1", "current")).toBeCloseTo(r.lit, 3);
    r.to(1.1);
    expect(r.value("LED1", "current")).toBeLessThan(1e-6);
  },
  "blocks-button": (r) => {
    r.to(0.05);
    expect(r.value("LED1", "current")).toBeLessThan(1e-6);
    pressAt(r, 0.06, true);
    r.to(0.1);
    expect(r.value("LED1", "current")).toBeCloseTo(r.lit, 3);
  },
  "blocks-knob": (r) => {
    expect(r.to(0.3)).toContain("reading:512\r\n");
    expect(r.decode("D9", 0.1)?.duty).toBeCloseTo(127 / 255, 2);
  },
  "blocks-servo": (r) => {
    r.to(0.6);
    // The knob gives 1.25 V: 256 of the Uno's 1023, 387 of the Pico's.
    const degrees = (r.value("M1", "angle") * 180) / Math.PI;
    expect(degrees).toBeCloseTo(r.pico ? 68 : 45, 0);
  },
};

it("has a check for every block example", () => {
  const ids = EXAMPLES.filter((e) => e.sketches?.some((s) => s.blocks)).map((e) => e.id);
  expect(Object.keys(BLOCK_EXAMPLES)).toEqual(ids);
});

describe.skipIf(!SERVICE)("a program made of blocks (ADR 043)", () => {
  describe.each(["board.arduino-uno", PICO])("%s", (type) => {
    it.each(Object.keys(BLOCK_EXAMPLES))("%s", { timeout: TIMEOUT_MS }, (id) =>
      compiled(id, type, BLOCK_EXAMPLES[id]),
    );
  });

  it.each(["board.arduino-uno", PICO])("%s", { timeout: TIMEOUT_MS }, async (type) => {
    const { code } = generateSketch(EVERY_BLOCK);
    const files = [{ name: "Blocks.ino", content: code }];
    const hex = await build("blocks", files, BOARD_PARTS[type] ?? "");
    const board = run("arduino-potentiometer", hex, type);
    expect(board.to(0.4).split("\r\n")).toEqual([
      ...["half:2.50", "count:3", "large:60000", "read:2560000", "map:127", "left:1", "part:1.50"],
      ...['a "b" \\ 0', "dice:4", ""],
    ]);
    expect(board.decode("D6", 0.3)?.duty).toBeCloseTo(128 / 255, 2);
    expect(board.warnings()).toEqual([]);
  });
});
