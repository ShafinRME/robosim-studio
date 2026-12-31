import { describe, expect, it } from "vitest";

import { compileServiceUrl, compileSketch } from "./compile-client";

const FILES = [{ name: "blink.ino", content: "void setup(){}\nvoid loop(){}\n" }];
const HEX = ":00000001FF\n";

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fake = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ...headers },
    });
  }) as typeof fetch;
  return { fake, calls };
}

const run = (fake: typeof fetch) =>
  compileSketch({
    url: "https://compile.example",
    board: "arduino-uno",
    files: FILES,
    fetch: fake,
  });

describe("compileSketch", () => {
  it("posts the sketch without credentials and returns the HEX", async () => {
    const { fake, calls } = reply(200, {
      ok: true,
      hex: HEX,
      memory: { flash: 924, flashMax: 32256, ram: 9, ramMax: 2048 },
      diagnostics: [],
      board: "arduino-uno",
      toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
      cached: false,
      compileMs: 4598,
    });
    expect(await run(fake)).toMatchObject({ kind: "compiled", hex: HEX, compileMs: 4598 });
    expect(calls[0]?.url).toBe("https://compile.example/compile");
    expect(calls[0]?.init?.credentials).toBe("omit");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      board: "arduino-uno",
      files: FILES,
    });
  });

  it("passes the service's refusal with Retry-After", async () => {
    const { fake } = reply(
      429,
      { error: { code: "too_many_compiles", message: "Too many compiles. Please wait 10 s." } },
      { "Retry-After": "10" },
    );
    expect(await run(fake)).toEqual({
      kind: "failed",
      message: "Too many compiles. Please wait 10 s.",
      retryAfterS: 10,
    });
  });

  it("says plainly when the service cannot be reached, answers non-JSON, or is cancelled", async () => {
    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect(await run(offline)).toEqual({
      kind: "failed",
      message:
        "The compile service cannot be reached. Check the internet connection and try again.",
    });
    expect(await run(reply(502, "<html>bad gateway</html>").fake)).toEqual({
      kind: "failed",
      message: "The compile service answered with 502.",
    });
    const controller = new AbortController();
    controller.abort();
    const cancelled = await compileSketch({
      url: "https://compile.example",
      board: "arduino-uno",
      files: FILES,
      signal: controller.signal,
      fetch: (async (_url: unknown, init?: RequestInit) => {
        init?.signal?.throwIfAborted();
        return new Response("{}");
      }) as typeof fetch,
    });
    expect(cancelled).toEqual({ kind: "failed", message: "Compiling was cancelled." });
  });
});

describe("compileServiceUrl", () => {
  it.each([
    ["https://robosim-compile.onrender.com", "https://robosim-compile.onrender.com"],
    ["https://robosim-compile.onrender.com/", "https://robosim-compile.onrender.com"],
    ["http://localhost:3200", "http://localhost:3200"],
    ["javascript:alert(1)", null],
    ["not a url", null],
    ["", null],
    [undefined, null],
  ])("%j → %j", (raw, url) => {
    expect(compileServiceUrl(raw)).toBe(url);
  });
});
