// The service's response format (ADR 031 §2). The web app checks every response again as
// untrusted input (packages/core mcu/compile-client.ts).

export type Severity = "error" | "warning" | "note";

export interface Diagnostic {
  readonly severity: Severity;
  /** Sketch file name ("blink.ino"), a toolchain file ("<arduino>/…"), or null. */
  readonly file: string | null;
  readonly line: number | null;
  readonly column: number | null;
  /** First line of the compiler's message. */
  readonly message: string;
  /** The rest (source excerpt with the caret), possibly "". */
  readonly detail: string;
}

export interface MemoryUse {
  /** Program memory used / available, bytes. */
  readonly flash: number;
  readonly flashMax: number;
  /** Static RAM used by globals / available, bytes. */
  readonly ram: number;
  readonly ramMax: number;
}

export interface HexSuccess {
  readonly ok: true;
  readonly hex: string;
  readonly memory: MemoryUse;
  readonly diagnostics: readonly Diagnostic[];
}

/** An ESP32 program (ADR 045). No memory use: that of a real ESP32 is not known from a WebAssembly module. */
export interface WasmSuccess {
  readonly ok: true;
  /** The module, base64. */
  readonly wasm: string;
  readonly diagnostics: readonly Diagnostic[];
}

export type CompileSuccess = HexSuccess | WasmSuccess;

export interface CompileFailure {
  readonly ok: false;
  readonly diagnostics: readonly Diagnostic[];
  /** The compiler's error output, paths shortened, at most LOG_CHARS characters. */
  readonly log: string;
}

export type CompileOutcome = CompileSuccess | CompileFailure;

/** What POST /compile answers (200 = ok, 422 = the sketch has errors). */
export type CompileResponse = CompileOutcome & {
  readonly board: string;
  readonly toolchain: { readonly cli: string; readonly core: string };
  /** True when the answer came from the cache. */
  readonly cached: boolean;
  /** Time spent compiling (0 for a cache hit), ms. */
  readonly compileMs: number;
};

export interface ErrorResponse {
  readonly error: { readonly code: string; readonly message: string };
}

export const LOG_CHARS = 16_000;
export const MAX_DIAGNOSTICS = 100;
