import { describe, expect, it } from "vitest";
import { exampleById } from "../examples/examples";
import { libraryExampleById } from "../examples/library-examples";
import { ARDUINO_LIBRARIES, addIncludes, includedHeaders } from "./libraries";
import { NEW_SKETCH_TEXT } from "./sketch";

describe("the library list", () => {
  it("names each library once, with an example that includes its headers", () => {
    expect(new Set(ARDUINO_LIBRARIES.map((l) => l.name)).size).toBe(ARDUINO_LIBRARIES.length);
    for (const library of ARDUINO_LIBRARIES) {
      const example = exampleById(library.example) ?? libraryExampleById(library.example);
      const text = example?.sketches?.[0]?.files[0]?.content ?? "";
      const own = library.headers.at(-1) ?? "";
      expect(includedHeaders(text), `${library.name}: ${library.example}`).toContain(own);
      for (const sentence of [library.doc, library.studio]) expect(sentence).toMatch(/^[A-Z].*\.$/);
    }
  });
});

describe("includedHeaders", () => {
  it("reads both forms and leaves comments out", () => {
    const text = [
      "#include <Servo.h> // yes",
      '  # include "motor.h"',
      "// #include <No1.h>",
      "/* about",
      "#include <No2.h>",
      "*/",
      'const char* s = "/*"; // not told apart from a comment',
    ].join("\n");
    expect([...includedHeaders(text)]).toEqual(["Servo.h", "motor.h"]);
  });
});

it("reads a hostile line in no time", () => {
  const started = Date.now();
  expect(includedHeaders(`#include "!${" ".repeat(100_000)}`).size).toBe(0);
  expect(includedHeaders(`#${" ".repeat(100_000)}`).size).toBe(0);
  expect(Date.now() - started).toBeLessThan(500);
});

describe("addIncludes", () => {
  it("puts the lines after the last #include", () => {
    const text = "// A\n#include <Wire.h>\n\nvoid setup() {}\n";
    expect(addIncludes(text, ["Wire.h", "Servo.h"])).toBe(
      "// A\n#include <Wire.h>\n#include <Servo.h>\n\nvoid setup() {}\n",
    );
  });

  it("starts an empty sketch with them", () => {
    expect(addIncludes(NEW_SKETCH_TEXT, ["Servo.h"])).toBe(
      `#include <Servo.h>\n\n${NEW_SKETCH_TEXT}`,
    );
    expect(addIncludes("", ["Servo.h"])).toBe("#include <Servo.h>\n");
  });

  it("goes below the comment at the top, also a block, and #pragma once", () => {
    expect(addIncludes("// My robot\nint a;\n", ["Servo.h"])).toBe(
      "// My robot\n\n#include <Servo.h>\n\nint a;\n",
    );
    expect(addIncludes("/* My\n   robot */\n\nint a;", ["Servo.h"])).toBe(
      "/* My\n   robot */\n\n#include <Servo.h>\n\nint a;",
    );
    expect(addIncludes("#pragma once\n\nint a;", ["Servo.h"])).toBe(
      "#pragma once\n\n#include <Servo.h>\n\nint a;",
    );
  });

  it("changes nothing when all are there, and keeps Windows line ends", () => {
    const text = '#include "Servo.h"\r\nint a;\r\n';
    expect(addIncludes(text, ["Servo.h"])).toBe(text);
    expect(addIncludes(text, ["Wire.h"])).toBe(
      '#include "Servo.h"\r\n#include <Wire.h>\r\nint a;\r\n',
    );
  });
});
