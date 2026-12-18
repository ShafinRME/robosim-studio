// Service settings, read once from the environment (ADR 031 §6). Every value has a safe default
// and hard bounds: a typo in the Render dashboard fails the start, it never opens the service up.

import os from "node:os";
import path from "node:path";

export interface ServiceConfig {
  readonly port: number;
  readonly host: string;
  /** Exact origins allowed to call POST /compile from a browser (CORS). */
  readonly allowedOrigins: readonly string[];
  /** Reverse proxies in front of the service (Render: 1). 0 = use the socket address. */
  readonly trustProxyHops: number;
  /** The arduino-cli executable (env COMPILER_CLI). */
  readonly arduinoCli: string;
  /** Extra `--build-property` values (the Docker image points the compiler at its limit wrappers). */
  readonly buildProperties: readonly string[];
  /** Where arduino-cli keeps the build folders of sketches (only folders inside it are removed). */
  readonly sketchBuildRoot: string;
  /** arduino-cli's data folder (cores, tools): shortened to "<arduino>/" in messages. */
  readonly dataDir: string;
  /** Parent folder of the per-job sketch folders. */
  readonly workDir: string;
  /** Toolchain label: part of every cache key and of /health. */
  readonly toolchain: { readonly cli: string; readonly core: string };
  readonly compileTimeoutMs: number;
  /** Jobs waiting behind the one that runs; more → 503 Busy. */
  readonly maxQueue: number;
  readonly cacheMaxBytes: number;
  /** Requests of any kind, per client: burst and per-minute refill. */
  readonly requestRate: RateSetting;
  /** Compiles that miss the cache, per client: burst and per-minute refill. */
  readonly compileRate: RateSetting;
}

export interface RateSetting {
  readonly burst: number;
  readonly perMinute: number;
}

type Env = Readonly<Record<string, string | undefined>>;

function int(env: Env, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  if (!/^\d+$/.test(raw.trim())) throw new Error(`${name} must be a whole number, not "${raw}".`);
  const value = Number(raw.trim());
  if (value < min || value > max) {
    throw new Error(`${name} must be between ${min} and ${max}, not ${value}.`);
  }
  return value;
}

function origins(raw: string | undefined): string[] {
  const list = (raw ?? "http://localhost:3100")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  for (const origin of list) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`ALLOWED_ORIGINS: "${origin}" is not a URL.`);
    }
    // An origin is scheme + host + port only; "*" or a path would widen or break the check.
    if (url.origin !== origin || (url.protocol !== "https:" && url.protocol !== "http:")) {
      throw new Error(
        `ALLOWED_ORIGINS: "${origin}" must be an exact origin such as https://example.com.`,
      );
    }
  }
  return list;
}

export function readConfig(env: Env = process.env): ServiceConfig {
  const home = env.HOME ?? os.homedir();
  return {
    port: int(env, "PORT", 3200, 1, 65535),
    host: env.HOST?.trim() || "0.0.0.0",
    allowedOrigins: origins(env.ALLOWED_ORIGINS),
    trustProxyHops: int(env, "TRUST_PROXY_HOPS", 0, 0, 4),
    arduinoCli: env.COMPILER_CLI?.trim() || "arduino-cli",
    buildProperties: (env.COMPILER_BUILD_PROPERTIES ?? "")
      .split("\n")
      .map((item) => item.trim())
      .filter((item) => item !== ""),
    sketchBuildRoot: path.resolve(
      env.COMPILER_SKETCH_BUILD_ROOT?.trim() || path.join(home, ".cache", "arduino", "sketches"),
    ),
    dataDir: path.resolve(env.ARDUINO_DIRECTORIES_DATA?.trim() || path.join(home, ".arduino15")),
    workDir: path.resolve(env.COMPILE_WORK_DIR?.trim() || os.tmpdir()),
    toolchain: {
      cli: env.TOOLCHAIN_CLI_VERSION?.trim() || "unknown",
      core: env.TOOLCHAIN_AVR_CORE?.trim() || "unknown",
    },
    compileTimeoutMs: int(env, "COMPILE_TIMEOUT_MS", 60_000, 5_000, 300_000),
    maxQueue: int(env, "COMPILE_MAX_QUEUE", 4, 0, 64),
    cacheMaxBytes: int(env, "CACHE_MAX_BYTES", 32 * 1024 * 1024, 0, 512 * 1024 * 1024),
    requestRate: {
      burst: int(env, "RATE_REQUESTS_BURST", 30, 1, 10_000),
      perMinute: int(env, "RATE_REQUESTS_PER_MINUTE", 60, 1, 100_000),
    },
    compileRate: {
      burst: int(env, "RATE_COMPILES_BURST", 6, 1, 1_000),
      perMinute: int(env, "RATE_COMPILES_PER_MINUTE", 6, 1, 10_000),
    },
  };
}
