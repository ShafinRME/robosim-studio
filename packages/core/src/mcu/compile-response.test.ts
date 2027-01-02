import { describe, expect, it } from "vitest";

import { formatDiagnostic, readCompileResponse, readEsp32Response } from "./compile-response";

const HEX = ":00000001FF\n";
const ok = {
  ok: true,
  hex: HEX,
  memory: { flash: 924, flashMax: 32256, ram: 9, ramMax: 2048 },
  diagnostics: [],
  board: "arduino-uno",
  toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
  cached: true,
  compileMs: 0,
};
const error = {
  severity: "error",
  file: "blink.ino",
  line: 4,
  column: 1,
  message: "expected ';' before '}' token",
  detail: " }\n ^",
} as const;

describe("readCompileResponse", () => {
  it("reads a compiled program", () => {
    expect(readCompileResponse(200, ok, null)).toEqual({
      kind: "compiled",
      hex: HEX,
      memory: { flash: 924, flashMax: 32256, ram: 9, ramMax: 2048 },
      diagnostics: [],
      cached: true,
      compileMs: 0,
    });
  });

  it("reads an ESP32 program, and only for the ESP32", () => {
    const { hex: _, memory: __, ...rest } = ok;
    const esp32 = { ...rest, wasm: "AGFzbQEAAAD7/w==" };
    expect(readEsp32Response(200, esp32, null)).toEqual({
      kind: "compiled",
      program: new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 0xfb, 0xff]),
      text: esp32.wasm,
      diagnostics: [],
      cached: true,
      compileMs: 0,
    });
    expect(readEsp32Response(200, ok, null).kind).toBe("failed");
    expect(readCompileResponse(200, esp32, null).kind).toBe("failed");
    expect(readEsp32Response(200, { ...esp32, wasm: "<script>" }, null).kind).toBe("failed");
    expect(readEsp32Response(503, { error: { code: "busy", message: "Busy." } }, "5")).toEqual({
      kind: "failed",
      message: "Busy.",
      retryAfterS: 5,
    });
  });

  it("reads sketch errors with their lines", () => {
    const body = { ok: false, diagnostics: [error], log: "…", cached: false, compileMs: 3094 };
    expect(readCompileResponse(422, body, null)).toEqual({
      kind: "errors",
      diagnostics: [error],
      log: "…",
    });
    expect(formatDiagnostic(error)).toBe("blink.ino:4:1: error: expected ';' before '}' token");
    expect(formatDiagnostic({ ...error, file: null, line: null, column: null })).toBe(
      "error: expected ';' before '}' token",
    );
  });

  it("passes the service's message and a valid Retry-After", () => {
    const body = { error: { code: "busy", message: "The compile service is busy." } };
    expect(readCompileResponse(503, body, "5")).toEqual({
      kind: "failed",
      message: "The compile service is busy.",
      retryAfterS: 5,
    });
    expect(readCompileResponse(503, body, "soon")).toEqual({
      kind: "failed",
      message: "The compile service is busy.",
    });
  });

  it.each([
    ["a wrong field type", 200, { ...ok, hex: 5 }],
    ["a HEX over 1 MB", 200, { ...ok, hex: "x".repeat(1024 * 1024 + 1) }],
    ["a success body with 422", 422, ok],
    ["an error body with 200", 200, { error: { code: "x", message: "y" } }],
    [
      "a negative line",
      422,
      { ok: false, diagnostics: [{ ...error, line: -1 }], log: "", cached: false, compileMs: 0 },
    ],
  ])("does not trust %s", (_what, status, body) => {
    expect(readCompileResponse(status, body, null)).toEqual({
      kind: "failed",
      message: "The compile service sent an answer we cannot read.",
    });
  });

  it("names the status when the body is not JSON or not ours", () => {
    expect(readCompileResponse(502, undefined, null)).toEqual({
      kind: "failed",
      message: "The compile service answered with 502.",
    });
    expect(readCompileResponse(500, { nope: 1 }, null)).toEqual({
      kind: "failed",
      message: "The compile service answered with 500.",
    });
  });
});
