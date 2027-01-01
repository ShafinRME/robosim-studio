import { describe, expect, it } from "vitest";

import { readCliOutput, scrubPaths } from "./diagnostics.ts";

// Recorded from arduino-cli 1.6.0 + arduino:avr 1.8.8 (Day 36), paths as in the Docker image.
const names = { sketchDir: "/tmp/robosim-job-x1/bad", dataDir: "/home/compiler/.arduino15" };
const failed = JSON.stringify({
  compiler_out: "",
  compiler_err:
    "/tmp/robosim-job-x1/bad/bad.ino: In function 'void setup()':\n" +
    "/tmp/robosim-job-x1/bad/bad.ino:3:1: error: expected ';' before '}' token\n }\n ^\n",
  builder_result: {
    build_path: "/home/compiler/.cache/arduino/sketches/ABC123",
    diagnostics: [
      {
        severity: "ERROR",
        message: "expected ';' before '}' token\n }\n ^",
        file: "/tmp/robosim-job-x1/bad/bad.ino",
        line: 3,
        column: 1,
        context: [
          { message: "In function 'void setup()':", file: "/tmp/robosim-job-x1/bad/bad.ino" },
        ],
      },
      {
        severity: "ERROR",
        message: "'foo' was not declared in this scope\n void loop(){ foo(); }\n              ^~~",
        file: "/tmp/robosim-job-x1/bad/bad.ino",
        line: 4,
        column: 14,
        notes: [
          {
            message: "suggested alternative: 'feof'",
            file: "/tmp/robosim-job-x1/bad/bad.ino",
            line: 4,
            column: 14,
          },
        ],
      },
    ],
  },
  success: false,
});

const succeeded = JSON.stringify({
  compiler_out: "Sketch uses 924 bytes (2%) of program storage space.",
  compiler_err: "",
  builder_result: {
    build_path: "/home/compiler/.cache/arduino/sketches/DEF456",
    executable_sections_size: [
      { name: "text", size: 924, max_size: 32256 },
      { name: "data", size: 9, max_size: 2048 },
    ],
  },
  success: true,
});

describe("readCliOutput", () => {
  it("reads errors with file, line, column, and notes, without server paths", () => {
    const out = readCliOutput(failed, names);
    expect(out.success).toBe(false);
    expect(out.sketchFault).toBe(true);
    expect(out.diagnostics).toEqual([
      {
        severity: "error",
        file: "bad.ino",
        line: 3,
        column: 1,
        message: "expected ';' before '}' token",
        detail: " }\n ^",
      },
      {
        severity: "error",
        file: "bad.ino",
        line: 4,
        column: 14,
        message: "'foo' was not declared in this scope",
        detail: " void loop(){ foo(); }\n              ^~~",
      },
      {
        severity: "note",
        file: "bad.ino",
        line: 4,
        column: 14,
        message: "suggested alternative: 'feof'",
        detail: "",
      },
    ]);
    expect(out.log).toContain("bad.ino:3:1: error");
    expect(out.log).not.toContain("/tmp/");
  });

  it("reads the memory use of a successful build", () => {
    const out = readCliOutput(succeeded, names);
    expect(out).toMatchObject({
      success: true,
      buildPath: "/home/compiler/.cache/arduino/sketches/DEF456",
      memory: { flash: 924, flashMax: 32256, ram: 9, ramMax: 2048 },
      diagnostics: [],
    });
  });

  it("does not throw on odd JSON and refuses non-JSON", () => {
    expect(
      readCliOutput('{"builder_result":{"diagnostics":[1,{"line":-2}]}}', names).diagnostics,
    ).toEqual([
      { severity: "note", file: null, line: null, column: null, message: "", detail: "" },
    ]);
    expect(() => readCliOutput("Error: platform not installed", names)).toThrow(
      "did not answer with JSON",
    );
  });
});

describe("resource limits", () => {
  it.each([
    ["cc1plus: out of memory allocating 65536 bytes after a total of 0 bytes", "ran out of memory"],
    ["Error during build: signal: aborted (core dumped)", "very long function"],
    ["wasm-ld: error: initial memory too small, 2102272 bytes needed", "do not fit into the ESP32"],
    ["virtual memory exhausted: Cannot allocate memory", "ran out of memory"],
    ["avr-g++: fatal error: Killed signal terminated program cc1plus", "more than 60 s"],
    ["CPU time limit exceeded", "more than 60 s"],
    ["File size limit exceeded", "larger than 64 MB"],
  ])("turns %j into a plain sketch error", (compilerErr, message) => {
    const out = readCliOutput(JSON.stringify({ compiler_err: compilerErr, success: false }), names);
    expect(out.sketchFault).toBe(true);
    expect(out.diagnostics[0]).toMatchObject({ severity: "error", file: null });
    expect(out.diagnostics[0]?.message).toContain(message);
  });
});

describe("scrubPaths", () => {
  it("shortens toolchain and unknown absolute paths", () => {
    const text =
      "/home/compiler/.arduino15/packages/arduino/hardware/avr/1.8.8/cores/arduino/Arduino.h:5: note\n" +
      "In file included from /var/tmp/other/place/thing.h:2";
    expect(scrubPaths(text, names)).toBe(
      "<arduino>/packages/arduino/hardware/avr/1.8.8/cores/arduino/Arduino.h:5: note\n" +
        "In file included from thing.h:2",
    );
  });
});
