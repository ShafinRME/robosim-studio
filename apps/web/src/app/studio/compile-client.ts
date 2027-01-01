/**
 * The studio's call to the compile service (ADR 031): an Arduino sketch → Intel HEX, or for the ESP32 a
 * WebAssembly module (ADR 045). The answer is read by core (untrusted input, checked with zod).
 */
import {
  readCompileResponse,
  readEsp32Response,
  type CompileResult,
  type Esp32CompileResult,
  type SketchFile,
} from "@robosim/core";

/** A sleeping free instance needs up to a minute to wake, then the compile itself (at most 120 s there). */
export const COMPILE_TIMEOUT_MS = 210_000;

export type CompileOptions = {
  /** Service origin, e.g. "https://robosim-compile.onrender.com". */
  readonly url: string;
  /** Our board id ("arduino-uno"). */
  readonly board: string;
  /** The main .ino first. */
  readonly files: readonly SketchFile[];
  readonly signal?: AbortSignal;
  /** Injected in tests. */
  readonly fetch?: typeof fetch;
};

/** The service origin, or null when the value is not a plain http(s) URL. */
export function compileServiceUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export const compileSketch = (options: CompileOptions): Promise<CompileResult> =>
  request(options, readCompileResponse);

export const compileEsp32Sketch = (
  options: Omit<CompileOptions, "board">,
): Promise<Esp32CompileResult> => request({ ...options, board: "esp32-devkit" }, readEsp32Response);

async function request<Result>(
  options: CompileOptions,
  read: (status: number, json: unknown, retryAfter: string | null) => Result,
): Promise<Result | Extract<CompileResult, { kind: "failed" }>> {
  const doFetch = options.fetch ?? fetch;
  const timeout = AbortSignal.timeout(COMPILE_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await doFetch(`${options.url}/compile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board: options.board, files: options.files }),
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    if (options.signal?.aborted) return { kind: "failed", message: "Compiling was cancelled." };
    if (timeout.aborted) {
      return {
        kind: "failed",
        message: `The compile service did not answer within ${COMPILE_TIMEOUT_MS / 1000} s. Please try again.`,
      };
    }
    return {
      kind: "failed",
      message:
        "The compile service cannot be reached. Check the internet connection and try again.",
    };
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    json = undefined;
  }
  return read(response.status, json, response.headers.get("retry-after"));
}
