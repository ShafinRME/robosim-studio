// The compile runner (ADR 031 §4): one sketch → arduino-cli → Intel HEX, in a fresh folder per job,
// with a wall-clock limit (the whole process group is killed), capped output, a clean environment,
// and every folder removed afterwards. arduino-cli's default build folder is kept on purpose: only
// then does it reuse the precompiled core (measured: ≈ 4 s instead of 25.6 s at 0.1 CPU).

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, open, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ServiceConfig } from "./config.ts";
import { readCliOutput } from "./diagnostics.ts";
import { explainEsp32 } from "./esp32-hints.ts";
import type { CompileOutcome } from "./protocol.ts";
import { sketchName, WASM_BOARD, type CompileRequest } from "./request.ts";

export interface Compiler {
  compile(request: CompileRequest): Promise<CompileOutcome>;
}

export class CompileTimeoutError extends Error {
  override readonly name = "CompileTimeoutError";
}

export class CompileInternalError extends Error {
  override readonly name = "CompileInternalError";
}

const STDOUT_BYTES = 8 * 1024 * 1024;
const STDERR_BYTES = 64 * 1024;
const PROGRAM_BYTES = 1024 * 1024;

interface RunResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

/** The environment the toolchain sees: no service settings, no secrets. */
export function toolchainEnv(env: Readonly<Record<string, string | undefined>>): NodeJS.ProcessEnv {
  // GOMAXPROCS=1: on a throttled CPU (Render free: 0.1 CPU) arduino-cli's parallel garbage
  // collector used the quota in bursts; one thread cut its CPU time from 506 to 382 ms (median of 6)
  // and made it steady.
  const out: NodeJS.ProcessEnv = { LANG: "C.UTF-8", LC_ALL: "C.UTF-8", GOMAXPROCS: "1" };
  for (const key of ["PATH", "HOME", "TMPDIR", "SystemRoot", "LOCALAPPDATA", "USERPROFILE"]) {
    const value = env[key];
    if (value !== undefined) out[key] = value;
  }
  for (const [key, value] of Object.entries(env)) {
    if (/^ARDUINO_(DIRECTORIES|BUILD_CACHE)_[A-Z_]+$/.test(key) && value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

function run(
  command: string,
  args: readonly string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number },
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const group = process.platform !== "win32";
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: group, // own process group, so a timeout kills gcc and ctags too
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let overflow = false;
    const kill = () => {
      try {
        if (group && child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        // already gone
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, options.timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > STDOUT_BYTES && !overflow) {
        overflow = true;
        kill();
      }
    });
    child.stderr.on("data", (chunk: string) => {
      if (stderr.length < STDERR_BYTES) stderr += chunk.slice(0, STDERR_BYTES - stderr.length);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new CompileInternalError(`The compiler could not be started (${error.message}).`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (overflow) {
        reject(new CompileInternalError("The compiler wrote more output than allowed."));
        return;
      }
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

function inside(root: string, candidate: string): boolean {
  const relative = path.relative(root, path.resolve(candidate));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Removes build folders left by jobs that never reported their folder (a timeout, a crash). */
async function sweepBuildRoot(root: string, olderThanMs: number): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    return;
  }
  const limit = Date.now() - olderThanMs;
  for (const entry of entries) {
    const full = path.join(root, entry);
    try {
      if ((await stat(full)).mtimeMs < limit) await rm(full, { recursive: true, force: true });
    } catch {
      // removed meanwhile
    }
  }
}

async function readProgram(file: string): Promise<Buffer> {
  // One handle for the size check and the read: the file cannot change in between.
  const handle = await open(file, "r").catch(() => null);
  if (handle === null) throw new CompileInternalError("The compiled program is missing.");
  try {
    if ((await handle.stat()).size > PROGRAM_BYTES) {
      throw new CompileInternalError("The compiled program is too large.");
    }
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

export function createArduinoCompiler(config: ServiceConfig): Compiler {
  const env = toolchainEnv(process.env);
  return {
    async compile(request) {
      const name = sketchName(request);
      const jobDir = await mkdtemp(path.join(config.workDir, "robosim-job-"));
      const sketchDir = path.join(jobDir, name);
      let buildPath: string | null = null;
      try {
        await mkdir(sketchDir);
        for (const file of request.files) {
          await writeFile(path.join(sketchDir, file.name), file.content, { flag: "wx" });
        }
        const args = [
          "compile",
          "--fqbn",
          request.fqbn,
          "--format",
          "json",
          "--warnings",
          "default",
          ...config.buildProperties.flatMap((property) => ["--build-property", property]),
          sketchDir,
        ];
        const result = await run(config.arduinoCli, args, {
          cwd: jobDir,
          env,
          timeoutMs: config.compileTimeoutMs,
        });
        if (result.timedOut) {
          throw new CompileTimeoutError(
            `Compiling took longer than ${Math.round(config.compileTimeoutMs / 1000)} s and was stopped.`,
          );
        }
        let output;
        try {
          output = readCliOutput(result.stdout, { sketchDir, dataDir: config.dataDir });
        } catch (error) {
          const why = result.stderr.trim().split("\n")[0] ?? "";
          throw new CompileInternalError(
            `${(error as Error).message}${why ? ` (${why.slice(0, 200)})` : ""}`,
          );
        }
        buildPath = output.buildPath;
        if (output.success) {
          const { diagnostics, memory } = output;
          const isWasm = request.board === WASM_BOARD;
          if (buildPath === null || (memory === null && !isWasm)) {
            throw new CompileInternalError("arduino-cli did not report the build folder or sizes.");
          }
          if (isWasm) {
            const program = await readProgram(path.join(buildPath, `${name}.ino.wasm`));
            return { ok: true, wasm: program.toString("base64"), diagnostics };
          }
          const program = await readProgram(path.join(buildPath, `${name}.ino.hex`));
          return { ok: true, hex: program.toString("utf8"), memory: memory!, diagnostics };
        }
        if (output.sketchFault) {
          const diagnostics =
            request.board === WASM_BOARD
              ? explainEsp32(
                  output.diagnostics,
                  request.files.map((file) => file.name),
                )
              : output.diagnostics;
          return { ok: false, diagnostics, log: output.log };
        }
        throw new CompileInternalError(
          output.log.trim().split("\n")[0] || "arduino-cli failed without a message.",
        );
      } finally {
        await rm(jobDir, { recursive: true, force: true });
        if (buildPath !== null && inside(config.sketchBuildRoot, buildPath)) {
          await rm(buildPath, { recursive: true, force: true });
        }
        await sweepBuildRoot(config.sketchBuildRoot, config.compileTimeoutMs + 60_000);
      }
    },
  };
}
