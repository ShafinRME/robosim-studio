// HTTP front of the compile service (ADR 031 §2, §6): node:http only, two routes, every request
// checked in a fixed order — origin, request rate, media type, size, shape, source guard — before
// the cache, the compile rate, and the one-at-a-time queue.
//
//   GET  /health   → 200 { status, toolchain }
//   POST /compile  → 200 CompileResponse (ok) · 422 CompileResponse (sketch errors) · 4xx/5xx error

import http, { type IncomingMessage, type ServerResponse } from "node:http";

import { cacheKey, ResultCache } from "./cache.ts";
import type { ServiceConfig } from "./config.ts";
import type { CompileOutcome, CompileResponse, ErrorResponse } from "./protocol.ts";
import { BusyError, JobQueue } from "./queue.ts";
import { RateLimiter } from "./rate-limit.ts";
import { LIMITS, parseCompileRequest, RequestError, WASM_BOARD } from "./request.ts";
import { CompileTimeoutError, type Compiler } from "./runner.ts";
import { checkSources, UnsafeSourceError } from "./source-guard.ts";

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

export interface ServiceDeps {
  readonly config: ServiceConfig;
  readonly compiler: Compiler;
  readonly now?: () => number;
  /** One line per request (no IP, no source). Default: stdout as JSON. */
  readonly log?: (entry: Record<string, unknown>) => void;
  /** Compile a tiny sketch at start with each compiler, through the queue, so the first visitor's
   * compile does not pay for reading the toolchain from disk (measured at 0.1 CPU: Uno 15 s, then
   * 4.5 s; the Pico over a minute on a slow disk, then 14 s). */
  readonly warmUp?: boolean;
}

const warmUpFor = (board: string) =>
  parseCompileRequest({
    board,
    files: [
      {
        name: "warmup.ino",
        content: "void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); }\n",
      },
    ],
  });
/** The Arduinos share one compiler; the Pico and the ESP32 have their own (ADR 042, 045). */
const WARM_UPS = ["arduino-uno", "raspberry-pi-pico", WASM_BOARD].map((board) => ({
  board,
  request: warmUpFor(board),
}));

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers: Readonly<Record<string, string>>;

  constructor(status: number, code: string, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

/** The client address: the socket, or the entry the trusted proxies added to X-Forwarded-For. */
export function clientAddress(request: IncomingMessage, trustProxyHops: number): string {
  const socket = request.socket.remoteAddress ?? "unknown";
  if (trustProxyHops === 0) return socket;
  const header = request.headers["x-forwarded-for"];
  const list = (Array.isArray(header) ? header.join(",") : (header ?? ""))
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  // Each trusted proxy appends the address it saw; anything further left the client wrote itself.
  return list[list.length - trustProxyHops] ?? socket;
}

/** An upload up to this many times the limit is read to its end before it is refused. */
const DRAIN_FACTOR = 4;

// Connection: close: the rest of an oversized upload is not read, the socket goes after the answer.
const tooLarge = (limit: number) =>
  new HttpError(413, "too_large", `The request is larger than ${limit} bytes.`, {
    Connection: "close",
  });

function readBody(request: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const declared = Number(request.headers["content-length"] ?? "0");
    if (declared > limit) {
      request.resume(); // thrown away as it comes, never kept
      // A little too large: let it arrive first. Closing on a client that is still sending can
      // reset the connection, and the answer with it (seen on Windows). Far too large: at once.
      if (declared > DRAIN_FACTOR * limit) reject(tooLarge(limit));
      else {
        request.on("end", () => reject(tooLarge(limit)));
        request.on("error", () => reject(tooLarge(limit)));
      }
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(tooLarge(limit));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", () =>
      reject(new HttpError(400, "bad_request", "The request was cut off.")),
    );
  });
}

export function createService(deps: ServiceDeps): http.Server {
  const { config, compiler } = deps;
  const now = deps.now ?? Date.now;
  const log =
    deps.log ??
    ((entry: Record<string, unknown>) => process.stdout.write(JSON.stringify(entry) + "\n"));
  const cache = new ResultCache(config.cacheMaxBytes);
  const queue = new JobQueue(config.maxQueue);
  const requestRate = new RateLimiter(config.requestRate, now);
  const compileRate = new RateLimiter(config.compileRate, now);

  function send(
    response: ServerResponse,
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
  ): void {
    const text = JSON.stringify(body);
    response.writeHead(status, {
      ...SECURITY_HEADERS,
      ...headers,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(text)),
    });
    response.end(text);
  }

  function corsHeaders(origin: string | undefined): Record<string, string> {
    if (origin === undefined || !config.allowedOrigins.includes(origin)) return { Vary: "Origin" };
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Expose-Headers": "Retry-After",
      Vary: "Origin",
    };
  }

  async function compileRoute(request: IncomingMessage, client: string) {
    const type = (request.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase();
    if (type !== "application/json") {
      throw new HttpError(415, "unsupported_media_type", "Send the sketch as application/json.");
    }
    const text = await readBody(request, LIMITS.bodyBytes);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new HttpError(400, "bad_json", "The request is not valid JSON.");
    }
    const job = parseCompileRequest(json);
    checkSources(job.files);

    const key = cacheKey(job, config.toolchain);
    const hit = cache.get(key);
    const base = { board: job.board, toolchain: config.toolchain };
    if (hit) return { outcome: hit, response: { ...hit, ...base, cached: true, compileMs: 0 } };

    const allowed = compileRate.take(client);
    if (!allowed.allowed) {
      throw new HttpError(
        429,
        "too_many_compiles",
        `Too many compiles in a short time. Please wait ${allowed.retryAfterS} s.`,
        { "Retry-After": String(allowed.retryAfterS) },
      );
    }
    const started = now();
    const outcome: CompileOutcome = await queue.run(() => compiler.compile(job));
    const compileMs = Math.round(now() - started);
    cache.set(key, outcome);
    return { outcome, response: { ...outcome, ...base, cached: false, compileMs } };
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const started = now();
    const url = new URL(request.url ?? "/", "http://service.invalid");
    const origin = request.headers.origin;
    const cors = corsHeaders(origin);
    const entry: Record<string, unknown> = { method: request.method, path: url.pathname };
    try {
      if (url.pathname === "/health") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          throw new HttpError(405, "method_not_allowed", "Use GET.", { Allow: "GET, HEAD" });
        }
        send(response, 200, { status: "ok", toolchain: config.toolchain }, cors);
        entry.status = 200;
        return;
      }
      if (url.pathname !== "/compile") throw new HttpError(404, "not_found", "Not found.");

      if (origin !== undefined && !config.allowedOrigins.includes(origin)) {
        throw new HttpError(
          403,
          "origin_not_allowed",
          "This site may not use the compile service.",
        );
      }
      if (request.method === "OPTIONS") {
        response.writeHead(204, {
          ...SECURITY_HEADERS,
          ...cors,
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "600",
        });
        response.end();
        entry.status = 204;
        return;
      }
      if (request.method !== "POST") {
        throw new HttpError(405, "method_not_allowed", "Use POST.", { Allow: "POST, OPTIONS" });
      }
      const client = clientAddress(request, config.trustProxyHops);
      const limit = requestRate.take(client);
      if (!limit.allowed) {
        throw new HttpError(429, "too_many_requests", "Too many requests. Please wait a moment.", {
          "Retry-After": String(limit.retryAfterS),
        });
      }
      const { outcome, response: body } = await compileRoute(request, client);
      const status = outcome.ok ? 200 : 422;
      send(response, status, body satisfies CompileResponse, cors);
      Object.assign(entry, { status, cached: body.cached, compileMs: body.compileMs });
    } catch (error) {
      const failure =
        error instanceof HttpError
          ? error
          : error instanceof RequestError
            ? new HttpError(400, "invalid_request", error.message)
            : error instanceof UnsafeSourceError
              ? new HttpError(400, "unsafe_source", error.message)
              : error instanceof BusyError
                ? new HttpError(503, "busy", error.message, { "Retry-After": "5" })
                : error instanceof CompileTimeoutError
                  ? new HttpError(504, "compile_timeout", error.message)
                  : new HttpError(500, "internal", "The compile service failed. Please try again.");
      if (failure.status >= 500) entry.reason = (error as Error).message?.slice(0, 300);
      entry.status = failure.status;
      if (!response.headersSent) {
        const body: ErrorResponse = { error: { code: failure.code, message: failure.message } };
        send(response, failure.status, body, { ...cors, ...failure.headers });
      }
    } finally {
      entry.ms = Math.round(now() - started);
      log(entry);
    }
  }

  if (deps.warmUp) {
    void (async () => {
      for (const { board, request } of WARM_UPS) {
        // A visitor who is waiting already goes first, and warms it up as well.
        if (queue.length > 0) return;
        const started = now();
        try {
          const { ok } = await queue.run(() => compiler.compile(request));
          log({ event: "warm-up", board, ok, ms: Math.round(now() - started) });
        } catch (error) {
          const reason = (error as Error).message?.slice(0, 300);
          log({ event: "warm-up", board, ok: false, reason });
        }
      }
    })();
  }

  const server = http.createServer((request, response) => {
    void handle(request, response);
  });
  server.headersTimeout = 20_000;
  server.requestTimeout = 30_000; // the whole request body must arrive within 30 s
  server.keepAliveTimeout = 75_000; // longer than the proxy's idle timeout, so no 502 on reuse
  return server;
}
