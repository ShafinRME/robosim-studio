import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { readConfig, type ServiceConfig } from "./config.ts";
import type { CompileOutcome, CompileResponse, ErrorResponse } from "./protocol.ts";
import type { CompileRequest } from "./request.ts";
import { CompileTimeoutError, type Compiler } from "./runner.ts";
import { createService } from "./server.ts";

const ORIGIN = "http://localhost:3100";
const BLINK = {
  board: "arduino-uno",
  files: [{ name: "blink.ino", content: "void setup(){}\nvoid loop(){}\n" }],
};
const HEX = ":00000001FF\n";

type Fake = Compiler & { calls: CompileRequest[] };

function fakeCompiler(answer: (request: CompileRequest) => Promise<CompileOutcome>): Fake {
  const calls: CompileRequest[] = [];
  return {
    calls,
    compile(request) {
      calls.push(request);
      return answer(request);
    },
  };
}

const success = async (): Promise<CompileOutcome> => ({
  ok: true,
  hex: HEX,
  memory: { flash: 924, flashMax: 32256, ram: 9, ramMax: 2048 },
  diagnostics: [],
});

/** Ports above 1023 that fetch() refuses (Fetch standard, "port blocking"); the system may hand one out. */
const BLOCKED_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669,
  6679, 6697, 10080,
]);

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

async function start(compiler: Compiler, env: Record<string, string> = {}) {
  const config: ServiceConfig = readConfig({
    HOME: "/home/c",
    TOOLCHAIN_CLI_VERSION: "1.6.0",
    TOOLCHAIN_CORES: "arduino:avr@1.8.8",
    ...env,
  });
  const logs: Record<string, unknown>[] = [];
  const server = createService({ config, compiler, log: (entry) => logs.push(entry) });
  const listen = () =>
    new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  await listen();
  while (BLOCKED_PORTS.has((server.address() as AddressInfo).port)) {
    await new Promise((resolve) => server.close(resolve));
    await listen();
  }
  close = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/compile`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { base, post, logs };
}

describe("compile service HTTP", () => {
  it("answers /health with the toolchain and the security headers", async () => {
    const { base } = await start(fakeCompiler(success));
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
    });
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("compiles once, then serves the same sketch from the cache", async () => {
    const compiler = fakeCompiler(success);
    const { post } = await start(compiler);
    const first = await post(BLINK);
    expect(first.status).toBe(200);
    expect(first.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const body = (await first.json()) as CompileResponse & { memory?: unknown };
    expect(body).toMatchObject({ ok: true, hex: HEX, board: "arduino-uno", cached: false });
    expect(body.memory).toEqual({ flash: 924, flashMax: 32256, ram: 9, ramMax: 2048 });
    const second = await (await post(BLINK)).json();
    expect(second).toMatchObject({ ok: true, hex: HEX, cached: true, compileMs: 0 });
    expect(compiler.calls).toHaveLength(1);
    expect(compiler.calls[0]?.fqbn).toBe("arduino:avr:uno");
  });

  it("answers sketch errors with 422 and diagnostics, cached too", async () => {
    const compiler = fakeCompiler(async () => ({
      ok: false,
      diagnostics: [
        {
          severity: "error",
          file: "blink.ino",
          line: 3,
          column: 1,
          message: "expected ';'",
          detail: "",
        },
      ],
      log: "blink.ino:3:1: error: expected ';'",
    }));
    const { post } = await start(compiler);
    const response = await post(BLINK);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      ok: false,
      diagnostics: [{ line: 3, column: 1 }],
    });
    expect((await post(BLINK)).status).toBe(422);
    expect(compiler.calls).toHaveLength(1);
  });

  it("answers CORS preflight only for allowed origins", async () => {
    const { base } = await start(fakeCompiler(success));
    const allowed = await fetch(`${base}/compile`, {
      method: "OPTIONS",
      headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" },
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(allowed.headers.get("access-control-allow-headers")).toBe("Content-Type");
    const other = await fetch(`${base}/compile`, {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
    });
    expect(other.status).toBe(403);
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  it.each([
    [{ Origin: "https://evil.example" }, BLINK, 403, "origin_not_allowed"],
    [{ "Content-Type": "text/plain" }, BLINK, 415, "unsupported_media_type"],
    [{}, "{not json", 400, "bad_json"],
    [{}, { board: "arduino-uno", files: [] }, 400, "invalid_request"],
    [
      {},
      { board: "arduino-uno", files: [{ name: "x.ino", content: "#include </etc/passwd>" }] },
      400,
      "unsafe_source",
    ],
    [{}, "x".repeat(600 * 1024), 413, "too_large"],
  ])("refuses bad request %# with its status and code", async (headers, body, status, code) => {
    const compiler = fakeCompiler(success);
    const { post } = await start(compiler);
    const response = await post(body, headers);
    expect(response.status).toBe(status);
    expect(((await response.json()) as ErrorResponse).error.code).toBe(code);
    expect(compiler.calls).toHaveLength(0);
  });

  it("refuses other paths and methods", async () => {
    const { base } = await start(fakeCompiler(success));
    expect((await fetch(`${base}/nothing`)).status).toBe(404);
    const get = await fetch(`${base}/compile`);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST, OPTIONS");
  });

  it("limits compiles per client with 429 and Retry-After; cache hits still work", async () => {
    const compiler = fakeCompiler(success);
    const { post } = await start(compiler, {
      RATE_COMPILES_BURST: "2",
      RATE_COMPILES_PER_MINUTE: "2",
    });
    const sketch = (n: number) => ({
      board: "arduino-uno",
      files: [{ name: "a.ino", content: `// ${n}` }],
    });
    expect((await post(sketch(1))).status).toBe(200);
    expect((await post(sketch(2))).status).toBe(200);
    const limited = await post(sketch(3));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("30");
    expect(limited.headers.get("access-control-expose-headers")).toBe("Retry-After");
    expect((await post(sketch(1))).status).toBe(200); // cached: no compile token needed
    expect(compiler.calls).toHaveLength(2);
  });

  it("limits all requests per client", async () => {
    const { post } = await start(fakeCompiler(success), {
      RATE_REQUESTS_BURST: "2",
      RATE_REQUESTS_PER_MINUTE: "1",
    });
    await post(BLINK);
    await post(BLINK);
    const third = await post(BLINK);
    expect(third.status).toBe(429);
    expect(((await third.json()) as ErrorResponse).error.code).toBe("too_many_requests");
  });

  it("uses the proxy's X-Forwarded-For entry, not one the client wrote", async () => {
    const { post } = await start(fakeCompiler(success), {
      RATE_REQUESTS_BURST: "1",
      RATE_REQUESTS_PER_MINUTE: "1",
      TRUST_PROXY_HOPS: "1",
    });
    expect((await post(BLINK, { "X-Forwarded-For": "1.1.1.1, 10.0.0.1" })).status).toBe(200);
    // A forged left entry does not make a new client: the proxy's entry is the same.
    expect((await post(BLINK, { "X-Forwarded-For": "9.9.9.9, 10.0.0.1" })).status).toBe(429);
    expect((await post(BLINK, { "X-Forwarded-For": "10.0.0.2" })).status).toBe(200);
  });

  it("maps a timeout to 504 and an internal fault to 500 without details, and caches neither", async () => {
    let fail: Error = new CompileTimeoutError("Compiling took longer than 60 s and was stopped.");
    const compiler = fakeCompiler(async () => Promise.reject(fail));
    const { post, logs } = await start(compiler);
    const timeout = await post(BLINK);
    expect(timeout.status).toBe(504);
    expect(((await timeout.json()) as ErrorResponse).error.message).toContain("longer than 60 s");
    fail = new Error("ENOENT /home/compiler/secret/path");
    const internal = await post(BLINK);
    expect(internal.status).toBe(500);
    const text = await internal.text();
    expect(text).not.toContain("secret");
    expect(compiler.calls).toHaveLength(2);
    expect(logs.at(-1)).toMatchObject({ status: 500, reason: "ENOENT /home/compiler/secret/path" });
  });

  it("answers 503 Busy when the waiting line is full", async () => {
    let release: () => void = () => {};
    const compiler = fakeCompiler(
      () =>
        new Promise((resolve) => {
          release = () => void success().then(resolve);
        }),
    );
    const { post } = await start(compiler, { COMPILE_MAX_QUEUE: "0" });
    const sketch = (n: number) => ({
      board: "arduino-uno",
      files: [{ name: "a.ino", content: `// ${n}` }],
    });
    const first = post(sketch(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    const busy = await post(sketch(2));
    expect(busy.status).toBe(503);
    expect(busy.headers.get("retry-after")).toBe("5");
    release();
    expect((await first).status).toBe(200);
  });

  it("warms up each compiler through the queue when asked", async () => {
    const compiler = fakeCompiler(success);
    const config = readConfig({ HOME: "/home/c" });
    const logs: Record<string, unknown>[] = [];
    const server = createService({ config, compiler, log: (e) => logs.push(e), warmUp: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    server.close();
    expect(compiler.calls.map((c) => [c.fqbn, c.files[0]?.name])).toEqual([
      ["arduino:avr:uno", "warmup.ino"],
      ["rp2040:rp2040:rpipico:freq=125", "warmup.ino"],
      ["robosim:esp32:devkit", "warmup.ino"],
    ]);
    expect(logs).toMatchObject([
      { event: "warm-up", board: "arduino-uno", ok: true },
      { event: "warm-up", board: "raspberry-pi-pico", ok: true },
      { event: "warm-up", board: "esp32-devkit", ok: true },
    ]);
  });

  it("logs status and timing, never the source or the address", async () => {
    const { post, logs } = await start(fakeCompiler(success));
    await post(BLINK);
    expect(logs).toHaveLength(1);
    const text = JSON.stringify(logs[0]);
    expect(text).not.toContain("void setup");
    expect(text).not.toContain("127.0.0.1");
    expect(logs[0]).toMatchObject({ method: "POST", path: "/compile", status: 200, cached: false });
  });
});
