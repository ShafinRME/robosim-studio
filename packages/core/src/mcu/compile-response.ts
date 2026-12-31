/**
 * The compile service's answers (ADR 031), read as untrusted input: checked with zod here, and the
 * HEX is checked again by the strict loader before it runs (`parseIntelHex`). The network call
 * itself lives in the studio (apps/web compile-client.ts): core stays free of I/O.
 */
import { z, type Infer } from "../zod";

/** A source file sent to the compile service (as saved in the sketch, ADR 032). */
export type { SketchFile } from "./sketch";

const diagnostic = z.object({
  severity: z.enum(["error", "warning", "note"]),
  file: z.string().max(300).nullable(),
  line: z.number().int().min(0).nullable(),
  column: z.number().int().min(0).nullable(),
  message: z.string().max(2000),
  detail: z.string().max(5000),
});

export type CompileDiagnostic = Infer<typeof diagnostic>;

const common = {
  diagnostics: z.array(diagnostic).max(200),
  cached: z.boolean(),
  compileMs: z.number().min(0),
};

const success = z.object({
  ok: z.literal(true),
  hex: z.string().max(1024 * 1024),
  memory: z.object({
    flash: z.number().int().min(0),
    flashMax: z.number().int().min(0),
    ram: z.number().int().min(0),
    ramMax: z.number().int().min(0),
  }),
  ...common,
});

const failure = z.object({ ok: z.literal(false), log: z.string().max(20_000), ...common });

const errorBody = z.object({ error: z.object({ code: z.string(), message: z.string().max(500) }) });

export type CompileResult =
  | {
      readonly kind: "compiled";
      readonly hex: string;
      readonly memory: Infer<typeof success>["memory"];
      readonly diagnostics: readonly CompileDiagnostic[];
      readonly cached: boolean;
      readonly compileMs: number;
    }
  | {
      /** The sketch has errors: show them on their lines. */
      readonly kind: "errors";
      readonly diagnostics: readonly CompileDiagnostic[];
      readonly log: string;
    }
  | {
      /** Nothing was compiled: no connection, refused, busy, too slow. */
      readonly kind: "failed";
      readonly message: string;
      readonly retryAfterS?: number;
    };

/** One diagnostic as a compiler line: "blink.ino:4:1: error: expected ';'". */
export function formatDiagnostic(d: CompileDiagnostic): string {
  const where = [d.file, d.line, d.column].filter((part) => part !== null).join(":");
  return `${where ? `${where}: ` : ""}${d.severity}: ${d.message}`;
}

/**
 * Reads one answer of POST /compile: its status, its parsed JSON body (`undefined` when it was not
 * JSON) and its Retry-After header.
 */
export function readCompileResponse(
  status: number,
  json: unknown,
  retryAfter: string | null,
): CompileResult {
  if (json === undefined) {
    return { kind: "failed", message: `The compile service answered with ${status}.` };
  }
  if (status === 200 || status === 422) {
    const ok = success.safeParse(json);
    if (ok.success && status === 200) {
      const { hex, memory, diagnostics, cached, compileMs } = ok.data;
      return { kind: "compiled", hex, memory, diagnostics, cached, compileMs };
    }
    const bad = failure.safeParse(json);
    if (bad.success && status === 422) {
      return { kind: "errors", diagnostics: bad.data.diagnostics, log: bad.data.log };
    }
    return { kind: "failed", message: "The compile service sent an answer we cannot read." };
  }
  const error = errorBody.safeParse(json);
  const retry = Number(retryAfter);
  const retryAfterS =
    retryAfter !== null && Number.isFinite(retry) && retry > 0 ? retry : undefined;
  return {
    kind: "failed",
    message: error.success
      ? error.data.error.message
      : `The compile service answered with ${status}.`,
    ...(retryAfterS !== undefined ? { retryAfterS } : {}),
  };
}
