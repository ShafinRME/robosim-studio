import { describe, expect, it } from "vitest";
import { boardById } from "../mcu/boards";
import { isBuildCurrent, sketchSchema, sketchSourceKey } from "../mcu/sketch";
import { createProject, loadProject, type Project } from "../project";
import { createProjectStore, projectEdits } from "../project-store";
import { BLOCKS, ROOT_BLOCK, blockArgs, pinChoices } from "./definitions";
import { generateSketch, looseBlocks } from "./generate";
import { blockHints } from "./hints";
import {
  MAX_BLOCKS,
  NEW_BLOCK_PROGRAM,
  blockProgramProblem,
  type BlockNode,
  type BlockProgram,
} from "./program";
import { b, calc, chain, n, on, program, read, v } from "./testing";

function codeOf(made: BlockProgram): string {
  expect(blockProgramProblem(made)).toBeNull();
  return generateSketch(made).code;
}
/** The lines of loop(), without their indent. */
const loop = (made: BlockProgram) =>
  codeOf(made)
    .split("void loop() {\n")[1]!
    .trimEnd()
    .split("\n")
    .slice(0, -1)
    .map((line) => line.slice(2));
/** What a value block becomes. */
const valueOf = (
  block: BlockNode,
  variables: Record<string, string> = {},
  before: BlockNode[] = [],
) =>
  loop(program([...before, b("analog_write", { VALUE: block })], [], variables))
    .at(-1)!
    .replace(/^analogWrite\(9, (.*)\);$/, "$1");

describe("the C++ of blocks (ADR 043 §4)", () => {
  it("a new program blinks the LED on the board, and reads like a sketch from a book", () => {
    expect(codeOf(NEW_BLOCK_PROGRAM)).toBe(`// Made with blocks in RoboSim Studio.

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`);
  });

  it("sets up every pin it uses, once, and the serial port only if it writes", () => {
    const button = b("if_else", {
      IF: b("pin_read", { PIN: "2" }),
      DO: b("pin_write", { PIN: "13", STATE: on() }),
      ELSE: chain(
        b("pin_write", { PIN: "13", STATE: on("OFF") }),
        b("pin_write", { PIN: "8", STATE: b("pin_read", { PIN: "A1" }) }),
        b("serial_print", { VALUE: b("text", { TEXT: 'He said "hi" \\ bye' }) }),
      ),
    });
    expect(codeOf(program([button]))).toBe(`// Made with blocks in RoboSim Studio.

void setup() {
  Serial.begin(9600);
  pinMode(8, OUTPUT);
  pinMode(13, OUTPUT);
  pinMode(2, INPUT);
  pinMode(A1, INPUT);
}

void loop() {
  if (digitalRead(2)) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
    digitalWrite(8, digitalRead(A1));
    Serial.println("He said \\"hi\\" \\\\ bye");
  }
}
`);
  });

  it("calculates as a student expects, also where C++ would not", () => {
    expect(valueOf(calc(n(5), "DIV", n(2)))).toBe("5 / 2.0");
    expect(valueOf(calc(read(), "DIV", n(4)))).toBe("analogRead(A0) / 4.0");
    expect(valueOf(calc(n(100), "DIV", read()))).toBe(
      "(float)100 / analogRead(A0)".replace("(float)100", "100.0"),
    );
    expect(valueOf(calc(read(), "DIV", read("A1")))).toBe("(float)analogRead(A0) / analogRead(A1)");
    // 300 × 200 = 60 000 is more than an int of 16 bits holds.
    expect(valueOf(calc(n(300), "MUL", n(200)))).toBe("300L * 200");
    expect(valueOf(calc(read(), "MUL", n(5000)))).toBe("(long)analogRead(A0) * 5000");
    expect(valueOf(calc(read(), "MUL", n(5)))).toBe("analogRead(A0) * 5");
    expect(valueOf(calc(n(30000), "ADD", n(10000)))).toBe("30000L + 10000");
  });

  it("writes brackets where they are needed, and nowhere else", () => {
    const sum = calc(n(1), "ADD", n(2));
    expect(valueOf(calc(sum, "MUL", n(3)))).toBe("(1 + 2) * 3");
    expect(valueOf(calc(n(3), "SUB", sum))).toBe("3 - (1 + 2)");
    expect(valueOf(calc(sum, "SUB", n(-3)))).toBe("1 + 2 - -3");
    expect(valueOf(calc(calc(n(2), "MUL", n(3)), "ADD", n(1)))).toBe("2 * 3 + 1");
    const dark = b("compare", { A: read(), OP: "LT", B: sum });
    const pressed = b("not", { A: b("pin_read") });
    const both = b("both", { A: dark, OP: "AND", B: pressed });
    const [line] = loop(program([b("if", { IF: b("both", { A: both, OP: "OR", B: on() }) })]));
    expect(line).toBe("if ((analogRead(A0) < 1 + 2 && !digitalRead(2)) || true) {");
    expect(loop(program([b("if", { IF: b("not", { A: dark }) })]))[0]).toBe(
      "if (!(analogRead(A0) < 1 + 2)) {",
    );
  });

  it("gives a variable decimals as soon as anything needs them, also by way of another", () => {
    const set = (id: string, VALUE: BlockNode) => b("variable_set", { VAR: { id }, VALUE });
    const names = { a: "count", c: "half", d: "copy" };
    const code = codeOf(
      program(
        [set("d", v("c")), b("variable_change", { VAR: { id: "a" }, BY: n(1) })],
        [set("c", calc(v("a"), "DIV", n(2)))],
        names,
      ),
    );
    expect(code).toContain("long count = 0;\nfloat half = 0;\nfloat copy = 0;\n");
    expect(code).toContain("half = count / 2.0;");
    expect(code).toContain("count += 1;");
  });

  it("finds a C++ name for every variable, each different, and says the real one", () => {
    const names = ["speed", "my speed", "my-speed", "loop", "আলো", "2nd", "index", "LED", "é", "i"];
    const variables = Object.fromEntries(names.map((name, i) => [`v${i}`, name]));
    const used = names.map((_, i) => b("variable_change", { VAR: { id: `v${i}` }, BY: n(1) }));
    const code = codeOf(program(used, [], variables));
    const declared = [...code.matchAll(/^long (\w+) = 0;(?: {2}\/\/ (.*))?$/gm)];
    expect(declared.map(([, name]) => name)).toEqual([
      ...["speed", "my_speed", "my_speed_2", "my_loop", "value"],
      ...["value_2nd", "my_index", "my_LED", "e", "my_i"],
    ]);
    expect(declared.map(([, , said]) => said)).toEqual([undefined, ...names.slice(1)]);
  });

  it("repeats, also one repeat in another, and waits", () => {
    const inner = b("repeat", { TIMES: n(3), DO: b("wait_ms", { MS: n(20) }) });
    const outer = b("repeat", {
      TIMES: read(),
      DO: chain(inner, b("wait_seconds", { SECONDS: n(1.5) })),
    });
    const slow = b("wait_seconds", { SECONDS: calc(read(), "DIV", n(100)) });
    const until = b("repeat_while", {
      IF: b("pin_read"),
      DO: b("wait_seconds", { SECONDS: read() }),
    });
    expect(loop(program([outer, slow, until]))).toEqual([
      "for (int i = 0; i < analogRead(A0); i++) {",
      "  for (int j = 0; j < 3; j++) {",
      "    delay(20);",
      "  }",
      "  delay(1500);",
      "}",
      "delay(analogRead(A0) / 100.0 * 1000);",
      "while (digitalRead(2)) {",
      "  delay((long)analogRead(A0) * 1000);",
      "}",
    ]);
  });

  it("maps, takes remainders, reads the clock, and writes a curve for the plotter", () => {
    const args = { VALUE: read(), FROM1: n(0), FROM2: n(1023), TO1: n(0), TO2: n(255) };
    expect(valueOf(b("map", args))).toBe("map(analogRead(A0), 0, 1023, 0, 255)");
    expect(valueOf(b("remainder", { A: read(), B: n(10) }))).toBe("analogRead(A0) % 10");
    expect(valueOf(b("remainder", { A: n(7.5), B: n(2) }))).toBe("fmod(7.5, 2)");
    expect(valueOf(calc(b("seconds"), "MUL", n(2)))).toBe("millis() / 1000.0 * 2");
    expect(loop(program([b("serial_value", { NAME: "light", VALUE: read() })]))).toEqual([
      'Serial.print("light:");',
      "Serial.println(analogRead(A0));",
    ]);
  });

  it("a button needs no resistor, a servo and a buzzer only their pin", () => {
    const press = b("if", { IF: b("not", { A: b("button", { PIN: "4" }) }), DO: b("stop_tone") });
    const made = program([
      press,
      b("servo_write", { PIN: "9", ANGLE: b("random", { FROM: n(0), TO: n(180) }) }),
      b("servo_write", { PIN: "A2", ANGLE: read() }),
      b("servo_write", { PIN: "9", ANGLE: n(0) }),
      b("play_note", { NOTE: "440", SECONDS: n(0.25) }),
      b("play_tone", { HZ: calc(read(), "ADD", n(100)) }),
    ]);
    expect(codeOf(made)).toBe(`// Made with blocks in RoboSim Studio.

#include <Servo.h>

Servo servo9;
Servo servoA2;

void setup() {
  pinMode(4, INPUT_PULLUP);
  servo9.attach(9, 544, 2400);
  servoA2.attach(A2, 544, 2400);
}

void loop() {
  if (!(digitalRead(4) == LOW)) {
    noTone(8);
  }
  servo9.write(random(0, 181));
  servoA2.write(analogRead(A0));
  servo9.write(0);
  tone(8, 440);
  delay(250);
  noTone(8);
  tone(8, analogRead(A0) + 100);
}
`);
    expect(valueOf(b("random", { FROM: n(1), TO: read() }))).toBe("random(1, analogRead(A0) + 1)");
  });

  it("an empty place counts as 0, off or false, and loose blocks do nothing", () => {
    const made = program([b("wait_seconds"), b("board_led"), b("if"), b("serial_print")]);
    expect(loop(made)).toEqual([
      ...[
        "delay(0);",
        "digitalWrite(LED_BUILTIN, LOW);",
        "if (false) {",
        "}",
        "Serial.println(0);",
      ],
    ]);
    const loose = { ...made, blocks: [...made.blocks, b("pin_write", { PIN: "7" }), n(3)] };
    expect(codeOf(loose)).toBe(codeOf(made));
    expect(looseBlocks(loose)).toBe(2);
  });

  it("knows the block of every line", () => {
    const { code, lines } = generateSketch(NEW_BLOCK_PROGRAM);
    const text = code.trimEnd().split("\n");
    expect(lines).toHaveLength(text.length);
    expect(lines[text.indexOf("  digitalWrite(LED_BUILTIN, LOW);")]).toBe("led-off");
    expect(lines[0]).toBeNull();
  });
});

describe("the blocks", () => {
  it("each has its own name, a tooltip, and as many places as its text says", () => {
    expect(new Set(BLOCKS.map((block) => block.type)).size).toBe(BLOCKS.length);
    for (const block of BLOCKS) {
      expect(block.tooltip, block.type).toMatch(/\.$/);
      for (const [text, args] of [
        [block.message0, block.args0],
        [block.message1, block.args1],
        [block.message2, block.args2],
        [block.message3, block.args3],
      ] as const) {
        const places = [...(text ?? "").matchAll(/%\d/g)].length;
        expect(places, block.type).toBe(args?.length ?? 0);
      }
      const names = blockArgs(block).map((arg) => arg.name);
      expect(new Set(names).size, block.type).toBe(names.length);
    }
  });

  it("every one of them makes code", () => {
    for (const block of BLOCKS) {
      if (block.type === ROOT_BLOCK) continue;
      const variables = { x: "value" };
      const made = b(block.type, { VAR: { id: "x" } });
      const code = codeOf(
        block.output === "Boolean"
          ? program([b("if", { IF: made })], [], variables)
          : block.output
            ? program([b("serial_print", { VALUE: made })], [], variables)
            : program([made], [], variables),
      );
      expect(code.length, block.type).toBeGreaterThan(codeOf(program([])).length);
    }
  });

  it("offers the pins of the board", () => {
    const of = (board: string, use: "digital" | "pwm" | "analog") =>
      pinChoices(boardById(board)!, use).map(({ value, label }) => `${value}:${label}`);
    expect(of("arduino-uno", "pwm")).toEqual(["3:3", "5:5", "6:6", "9:9", "10:10", "11:11"]);
    expect(of("arduino-uno", "digital")).toHaveLength(20);
    expect(of("arduino-nano", "analog").at(-1)).toBe("A7:A7");
    expect(of("arduino-mega-2560", "digital")).toHaveLength(70);
    expect(of("raspberry-pi-pico", "analog")).toEqual(["A0:GP26", "A1:GP27", "A2:GP28"]);
    expect(of("raspberry-pi-pico", "digital")).toContain("15:GP15");
    expect(of("raspberry-pi-pico", "digital")).not.toContain("25:GP25");
    const esp32 = of("esp32-devkit", "digital");
    expect(esp32).toContain("4:IO4");
    expect(esp32).not.toContain("6:IO6"); // its flash memory
    const dims = of("esp32-devkit", "pwm");
    expect(dims).toEqual(esp32.filter((pin) => !/IO3[4-9]$/.test(pin)));
  });
});

describe("hints on the blocks (ADR 043 §7)", () => {
  const hintsOf = (forever: BlockNode[], board = "arduino-uno") =>
    blockHints(program(forever), boardById(board)!).map(({ text }) => text);
  it("knows the ESP32's special pins", () => {
    const write = (PIN: string) => hintsOf([b("pin_write", { PIN, STATE: on() })], "esp32-devkit");
    expect(write("4")).toEqual([]);
    expect(write("34")).toEqual(["Pin IO34 can only be read, not switched."]);
    expect(write("6")[0]).toMatch(/^Pin 6 belongs to the flash memory of the ESP32 DevKit\./);
    expect(hintsOf([dim("9")], "esp32-devkit")[0]).toMatch(/flash memory/);
    expect(hintsOf([dim("4"), b("servo_write", { PIN: "18" })], "esp32-devkit")).toEqual([]);
    expect(hintsOf([dim("34")], "esp32-devkit")[0]).toMatch(/^Pin IO34 can only be on or off|only/);
  });
  const dim = (PIN: string) => b("analog_write", { PIN, VALUE: n(9) });

  it("says nothing about a program that is right, or about loose blocks", () => {
    const fine = [b("servo_write"), dim("3"), b("pin_write"), b("button"), read()].slice(0, 4);
    expect(hintsOf(fine)).toEqual([]);
    const loose = { ...program([]), blocks: [...program([]).blocks, dim("8")] };
    expect(blockHints(loose, boardById("arduino-uno")!)).toEqual([]);
  });

  it("knows what the pins of each board can do", () => {
    expect(hintsOf([dim("8")])).toEqual([
      "Pin 8 can only be on or off, not dimmed. These can: 3, 5, 6, 9, 10, 11.",
    ]);
    expect(hintsOf([b("pin_write", { PIN: "30" })])[0]).toBe(
      "The Arduino Uno R3 has no pin 30. Choose one of these: 0, 1, 2, 3, 4, 5, 6 ….",
    );
    expect(hintsOf([b("pin_write", { PIN: "30" })], "arduino-mega-2560")).toEqual([]);
    expect(hintsOf([b("serial_print", { VALUE: read("A5") })], "raspberry-pi-pico")).toEqual([
      "The Raspberry Pi Pico has no pin A5. Choose one of these: GP26, GP27, GP28.",
    ]);
    expect(hintsOf([dim("8")], "raspberry-pi-pico")).toEqual([]);
  });

  it("finds two blocks that want the same pin, port or timer", () => {
    const button = b("if", { IF: b("button", { PIN: "13" }) });
    expect(hintsOf([b("pin_write", { PIN: "13" }), button])[0]).toMatch(/^Pin 13 is switched by/);
    const print = b("serial_print");
    expect(hintsOf([print, b("pin_write", { PIN: "1" })])[0]).toMatch(/^Pins 0 and 1/);
    expect(hintsOf([print, b("pin_write", { PIN: "1" })], "raspberry-pi-pico")).toEqual([]);
    expect(hintsOf([b("servo_write", { PIN: "4" }), dim("9")])).toEqual([
      "A servo in the program needs the timer that dims pin 9. These still dim: 3, 5, 6, 11.",
    ]);
    expect(hintsOf([b("servo_write", { PIN: "4" }), dim("9")], "arduino-mega-2560")).toEqual([]);
    expect(hintsOf([b("play_tone"), dim("3")])[0]).toMatch(
      /dims pin 3\. These still dim: 5, 6, 9, 10\./,
    );
  });
});

describe("a block program from a file is not trusted (ADR 043 §3)", () => {
  const root = NEW_BLOCK_PROGRAM.blocks[0]!;
  const withRoot = (change: object) => ({ ...NEW_BLOCK_PROGRAM, blocks: [{ ...root, ...change }] });
  const deep = (levels: number): BlockNode => {
    let block = b("wait_ms");
    for (let i = 1; i < levels; i++) block = b("if", { DO: block });
    return block;
  };
  it.each<[string, unknown, RegExp]>([
    ["no object", 7, /must be an object/],
    ["no program block", { blocks: [], variables: [] }, /0 program blocks/],
    ["two of them", { blocks: [root, b(ROOT_BLOCK)], variables: [] }, /2 program blocks/],
    [
      "an unknown block",
      { blocks: [root, { type: "evil", id: "x" }], variables: [] },
      /unknown block/,
    ],
    [
      "a name from Object",
      { blocks: [root, { type: "toString", id: "x" }], variables: [] },
      /unknown/,
    ],
    ["the same id twice", { blocks: [root, { ...n(1), id: "program" }], variables: [] }, /own id/],
    ["an unknown entry", withRoot({ extraState: "<b>" }), /unknown entry "extraState"/],
    [
      "code for a pin",
      { blocks: [root, b("pin_write", { PIN: "13);evil(" })], variables: [] },
      /PIN/,
    ],
    ["code for a choice", { blocks: [root, b("state", { STATE: "x" })], variables: [] }, /STATE/],
    ["a number that is none", { blocks: [root, n(NaN)], variables: [] }, /NUM/],
    ["text for a number", { blocks: [root, b("number", { NUM: "1;" })], variables: [] }, /NUM/],
    [
      "a line break in a text",
      { blocks: [root, b("text", { TEXT: "a\nb" })], variables: [] },
      /TEXT/,
    ],
    ["a variable nobody has", { blocks: [root, v("gone")], variables: [] }, /VAR/],
    [
      "two variables of one name",
      { blocks: [root], variables: ["a", "A"].map((name) => ({ id: name, name })) },
      /two variables/,
    ],
    [
      "a value where a step goes",
      { ...program([]), blocks: [b(ROOT_BLOCK, { START: n(1) })] },
      /fit/,
    ],
    ["a text to calculate with", program([b("wait_ms", { MS: b("text") })]), /does not fit in MS/],
    ["a step after a value", { blocks: [root, chain(n(1), n(2))], variables: [] }, /follow/],
    [
      "too many blocks",
      program(Array.from({ length: MAX_BLOCKS }, () => b("wait_ms"))),
      /more than/,
    ],
    ["blocks nested without end", program([deep(5000)]), /more than/],
  ])("%s", (_, value, why) => {
    expect(blockProgramProblem(value)).toMatch(why);
  });

  it("a project keeps blocks and their C++, refuses damaged ones, and says why", () => {
    const store = createProjectStore(withBoard());
    store.getState().apply(projectEdits.setBlocks("a1", "Blink", NEW_BLOCK_PROGRAM));
    const { project } = store.getState();
    const read = loadProject(JSON.parse(JSON.stringify(project)));
    expect(read.ok && read.project.sketches).toEqual(project.sketches);
    const damaged = JSON.parse(JSON.stringify(project)) as Project & {
      sketches: { blocks: { blocks: { type: string }[] } }[];
    };
    damaged.sketches[0]!.blocks.blocks[0]!.type = "evil";
    const refused = loadProject(damaged);
    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).toContain('unknown block \\"evil\\"');
    const python = {
      part: "a1",
      files: [{ name: "main.py", content: "" }],
      blocks: NEW_BLOCK_PROGRAM,
    };
    expect(sketchSchema.safeParse(python).success).toBe(false);
  });
});

function withBoard(): Project {
  const project = createProject({ name: "Blocks", now: new Date("2026-12-31T00:00:00Z") });
  const board = {
    id: "a1",
    type: "board.arduino-uno",
    name: "A1",
    x: 0,
    y: 0,
    rotation: 0 as const,
  };
  return { ...project, parts: [{ ...board, flip: false, props: {} }] };
}

it("a servo on an ESP32 uses its own library, with the same lines", () => {
  const servo = program([b("servo_write", { PIN: "18" })]);
  const uno = generateSketch(servo, "board.arduino-uno").code;
  expect(uno).toContain("#include <Servo.h>");
  expect(generateSketch(servo, "board.esp32-devkit").code).toBe(
    uno.replace("<Servo.h>", "<ESP32Servo.h>"),
  );
  const project = withBoard();
  const store = createProjectStore({
    ...project,
    parts: project.parts.map((part) => ({ ...part, type: "board.esp32-devkit" })),
  });
  store.getState().apply(projectEdits.setBlocks("a1", "Servo", servo));
  expect(store.getState().project.sketches?.[0]?.files[0]?.content).toContain("<ESP32Servo.h>");
});

describe("editing blocks in a project", () => {
  const start = () => {
    const store = createProjectStore(withBoard());
    const sketch = () => store.getState().project.sketches?.[0];
    return { store, sketch, apply: store.getState().apply };
  };

  it("the sketch is what the blocks say, and every change is one step to undo", () => {
    const { store, sketch, apply } = start();
    apply(projectEdits.setBlocks("a1", "Blink", NEW_BLOCK_PROGRAM));
    expect(sketch()?.files).toEqual([
      { name: "Blink.ino", content: generateSketch(NEW_BLOCK_PROGRAM).code },
    ]);
    apply(projectEdits.setBlocks("a1", "Blink", program([b("wait_ms", { MS: n(7) })])));
    expect(sketch()?.files[0]?.content).toContain("delay(7);");
    store.getState().undo();
    expect(sketch()?.files[0]?.content).toContain("delay(500);");
    expect(apply(projectEdits.setBlocks("a1", "Blink", NEW_BLOCK_PROGRAM))).toBe(false);
  });

  it("typing and new files wait until it is an ordinary sketch; Undo brings the blocks back", () => {
    const { store, sketch, apply } = start();
    apply(projectEdits.setBlocks("a1", "Blink", NEW_BLOCK_PROGRAM));
    expect(() => apply(projectEdits.setSketchText("a1", "Blink.ino", "x"))).toThrow(
      /Edit as C\+\+/,
    );
    expect(() => apply(projectEdits.addSketchFile("a1", "a.h"))).toThrow(/Edit as C\+\+/);
    const { content } = sketch()!.files[0]!;
    apply(projectEdits.dropBlocks("a1"));
    expect(sketch()).toEqual({ part: "a1", files: [{ name: "Blink.ino", content }] });
    apply(projectEdits.setSketchText("a1", "Blink.ino", "// mine"));
    store.getState().undo();
    store.getState().undo();
    expect(sketch()?.blocks).toEqual(NEW_BLOCK_PROGRAM);
  });

  it("replaces a typed sketch but keeps its name and what the board runs", () => {
    const { store, sketch, apply } = start();
    apply(projectEdits.addSketch("a1", "Old", "void setup() {} void loop() {}"));
    apply(projectEdits.addSketchFile("a1", "more.h"));
    const source = sketchSourceKey(sketch()!.files);
    apply(projectEdits.uploadSketch("a1", { hex: ":00000001FF", source, bytes: 0 }));
    apply(projectEdits.setBlocks("a1", "New", NEW_BLOCK_PROGRAM));
    expect(sketch()?.files.map((file) => file.name)).toEqual(["Old.ino"]);
    expect(isBuildCurrent(sketch()!)).toBe(false);
    store.getState().undo();
    expect(sketch()?.files.map((file) => file.name)).toEqual(["Old.ino", "more.h"]);
  });
});
