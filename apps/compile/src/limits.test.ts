import { describe, expect, it } from "vitest";

import { cacheKey, ResultCache } from "./cache.ts";
import { readConfig } from "./config.ts";
import type { CompileOutcome } from "./protocol.ts";
import { BusyError, JobQueue } from "./queue.ts";
import { RateLimiter } from "./rate-limit.ts";
import { parseCompileRequest } from "./request.ts";

const request = (content: string) =>
  parseCompileRequest({ board: "arduino-uno", files: [{ name: "a.ino", content }] });
const tool = { cli: "1.6.0", core: "arduino:avr@1.8.8" };
const ok = (hex: string): CompileOutcome => ({
  ok: true,
  hex,
  memory: { flash: 1, flashMax: 2, ram: 1, ramMax: 2 },
  diagnostics: [],
});

describe("cacheKey", () => {
  it("changes with the source, the file names and the toolchain", () => {
    const a = cacheKey(request("x"), tool);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(cacheKey(request("x"), tool)).toBe(a);
    expect(cacheKey(request("y"), tool)).not.toBe(a);
    expect(cacheKey(request("x"), { ...tool, core: "arduino:avr@1.8.9" })).not.toBe(a);
    const renamed = parseCompileRequest({
      board: "arduino-uno",
      files: [{ name: "b.ino", content: "x" }],
    });
    expect(cacheKey(renamed, tool)).not.toBe(a);
  });
});

describe("ResultCache", () => {
  it("evicts the least recently used entry when the budget is full", () => {
    const entry = JSON.stringify(ok("x".repeat(1000))).length * 2 + 200;
    const cache = new ResultCache(entry * 4 + 10);
    for (const name of ["a", "b", "c", "d"]) cache.set(name, ok(name.repeat(1000)));
    expect(cache.get("a")).toBeDefined(); // a is now the most recent
    cache.set("e", ok("e".repeat(1000)));
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBeDefined();
    expect(cache.size).toBe(4);
    expect(cache.bytes).toBeLessThanOrEqual(entry * 4 + 10);
  });

  it("never stores an entry larger than a quarter of the budget", () => {
    const cache = new ResultCache(10_000);
    cache.set("big", ok("x".repeat(5_000)));
    expect(cache.size).toBe(0);
  });
});

describe("RateLimiter", () => {
  it("allows the burst, then one per refill interval, with Retry-After", () => {
    let t = 0;
    const limiter = new RateLimiter({ burst: 3, perMinute: 6 }, () => t);
    expect([1, 2, 3].map(() => limiter.take("ip").allowed)).toEqual([true, true, true]);
    expect(limiter.take("ip")).toEqual({ allowed: false, retryAfterS: 10 });
    expect(limiter.take("other").allowed).toBe(true);
    t = 9_000;
    expect(limiter.take("ip")).toEqual({ allowed: false, retryAfterS: 1 });
    t = 10_000;
    expect(limiter.take("ip").allowed).toBe(true);
  });

  it("tracks a bounded number of clients", () => {
    let t = 0;
    const limiter = new RateLimiter({ burst: 2, perMinute: 60 }, () => t, 100);
    for (let i = 0; i < 1000; i++) {
      t += 1;
      limiter.take(`ip${i}`);
    }
    expect(limiter.tracked).toBeLessThanOrEqual(100);
  });
});

describe("JobQueue", () => {
  it("runs one job at a time and refuses beyond the waiting line", async () => {
    const queue = new JobQueue(1);
    const order: string[] = [];
    let release: () => void = () => {};
    const first = queue.run(
      () =>
        new Promise<void>((resolve) => {
          order.push("first start");
          release = () => {
            order.push("first end");
            resolve();
          };
        }),
    );
    const second = queue.run(async () => {
      order.push("second");
    });
    await expect(queue.run(async () => {})).rejects.toBeInstanceOf(BusyError);
    expect(queue.length).toBe(2);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(["first start", "first end", "second"]);
    expect(queue.length).toBe(0);
  });

  it("goes on after a failed job", async () => {
    const queue = new JobQueue(2);
    await expect(queue.run(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    await expect(queue.run(async () => 5)).resolves.toBe(5);
  });
});

describe("readConfig", () => {
  it("has safe defaults", () => {
    const config = readConfig({ HOME: "/home/c" });
    expect(config).toMatchObject({
      port: 3200,
      allowedOrigins: ["http://localhost:3100"],
      trustProxyHops: 0,
      compileTimeoutMs: 120_000,
      maxQueue: 4,
    });
  });

  it.each([
    [{ PORT: "abc" }, "PORT must be a whole number"],
    [{ COMPILE_TIMEOUT_MS: "1" }, "between 5000 and 300000"],
    [{ ALLOWED_ORIGINS: "*" }, "is not a URL"],
    [{ ALLOWED_ORIGINS: "https://a.com/path" }, "exact origin"],
    [{ ALLOWED_ORIGINS: "ftp://a.com" }, "exact origin"],
  ])("refuses %j", (env, message) => {
    expect(() => readConfig(env)).toThrow(message);
  });

  it("reads a list of origins and the proxy count", () => {
    const config = readConfig({
      ALLOWED_ORIGINS: "https://robosim.app, https://develop.robosim.app",
      TRUST_PROXY_HOPS: "1",
    });
    expect(config.allowedOrigins).toEqual(["https://robosim.app", "https://develop.robosim.app"]);
    expect(config.trustProxyHops).toBe(1);
  });
});
