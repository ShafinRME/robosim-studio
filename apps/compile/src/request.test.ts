import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  BOARDS,
  LIMITS,
  parseCompileRequest,
  RequestError,
  sketchName,
  WASM_BOARD,
} from "./request.ts";

const blink = { name: "blink.ino", content: "void setup(){}\nvoid loop(){}\n" };

it("compiles for every board the studio has (ADR 039 §8, 042)", () => {
  const folder = new URL("../../../packages/core/src/mcu/boards/", import.meta.url);
  const studio = readdirSync(folder).filter((name) => name.endsWith(".json"));
  // The ESP32 comes into the studio on Day 53; until then it is on the preview page only.
  const all = new Set([...studio.map((name) => name.slice(0, -5)), WASM_BOARD]);
  expect(Object.keys(BOARDS).sort()).toEqual([...all].sort());
});

it("names the Pico as the image builds its core", () => {
  const image = readFileSync(new URL("../Dockerfile", import.meta.url), "utf8");
  expect(image).toContain(`ENV PICO_FQBN=${BOARDS["raspberry-pi-pico"]}\n`);
});

describe("parseCompileRequest", () => {
  it("accepts a board id and the main .ino with helper files", () => {
    const request = parseCompileRequest({
      board: "arduino-uno",
      files: [
        blink,
        { name: "motor.h", content: "#pragma once\n" },
        { name: "motor.cpp", content: "" },
      ],
    });
    expect(request.fqbn).toBe("arduino:avr:uno");
    expect(request.files.map((f) => f.name)).toEqual(["blink.ino", "motor.h", "motor.cpp"]);
    expect(sketchName(request)).toBe("blink");
  });

  it.each([
    [null, "JSON object"],
    [[], "JSON object"],
    [{ board: "arduino-uno", files: [blink], extra: 1 }, 'unknown field "extra"'],
    [{ board: "esp32", files: [blink] }, 'board "esp32" is not supported'],
    [{ board: "constructor", files: [blink] }, "is not supported"],
    [{ board: 5, files: [blink] }, "board id"],
    [{ board: "arduino-uno", files: [] }, "at least the main .ino"],
    [{ board: "arduino-uno", files: [{ name: "a.h", content: "" }] }, "must end in .ino"],
    [{ board: "arduino-uno", files: [blink, { name: "BLINK.ino", content: "" }] }, "used twice"],
    [{ board: "arduino-uno", files: [{ name: "blink.ino", content: 3 }] }, "must be text"],
    [{ board: "arduino-uno", files: [{ name: "b.ino", content: "a\u0000b" }] }, "NUL"],
    [
      { board: "arduino-uno", files: [{ name: "b.ino", content: "", mode: 1 }] },
      'unknown field "mode"',
    ],
  ])("refuses %j", (body, message) => {
    expect(() => parseCompileRequest(body)).toThrow(RequestError);
    expect(() => parseCompileRequest(body)).toThrow(message);
  });

  it.each([
    "../x.ino",
    "/etc/x.ino",
    "a/b.ino",
    ".hidden.ino",
    "a.b.ino",
    "x.exe",
    "x.ino ",
    "x.S",
    "-x.ino",
    "",
  ])("refuses the file name %j", (name) => {
    expect(() =>
      parseCompileRequest({ board: "arduino-uno", files: [{ name, content: "" }] }),
    ).toThrow("A file name starts with");
  });

  it("enforces the file count and size limits", () => {
    const many = Array.from({ length: LIMITS.files + 1 }, (_, i) => ({
      name: `f${i}.ino`,
      content: "",
    }));
    expect(() => parseCompileRequest({ board: "arduino-uno", files: many })).toThrow(
      "at most 16 files",
    );
    const big = { name: "big.ino", content: "x".repeat(LIMITS.fileChars + 1) };
    expect(() => parseCompileRequest({ board: "arduino-uno", files: [big] })).toThrow(
      "longer than",
    );
    const parts = Array.from({ length: 3 }, (_, i) => ({
      name: `p${i}.ino`,
      content: "x".repeat(90_000),
    }));
    expect(() => parseCompileRequest({ board: "arduino-uno", files: parts })).toThrow("in all");
  });
});
