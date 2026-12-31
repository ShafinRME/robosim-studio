// Result cache by source hash (ADR 031 §5). The key is SHA-256 over the toolchain, the board and
// every file name and text in order, so a toolchain upgrade can never serve an old HEX. Both
// successes and sketch errors are cached (the compiler is deterministic); timeouts and internal
// faults are not. Least recently used entries go first once the byte budget is full.

import { createHash } from "node:crypto";

import type { CompileOutcome } from "./protocol.ts";
import type { CompileRequest } from "./request.ts";

export function cacheKey(
  request: CompileRequest,
  toolchain: { readonly cli: string; readonly core: string },
): string {
  const canonical = JSON.stringify([
    "robosim.compile/1",
    toolchain.cli,
    toolchain.core,
    request.fqbn,
    request.files.map((file) => [file.name, file.content]),
  ]);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

interface Entry {
  readonly outcome: CompileOutcome;
  readonly bytes: number;
}

export class ResultCache {
  private readonly entries = new Map<string, Entry>();
  private used = 0;
  private readonly maxBytes: number;

  constructor(maxBytes: number) {
    this.maxBytes = maxBytes;
  }

  get size(): number {
    return this.entries.size;
  }

  get bytes(): number {
    return this.used;
  }

  get(key: string): CompileOutcome | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    // Re-insert: Map keeps insertion order, so the first key is always the least recently used.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.outcome;
  }

  set(key: string, outcome: CompileOutcome): void {
    // JS strings are UTF-16: two bytes per character is the honest memory estimate.
    const bytes = JSON.stringify(outcome).length * 2 + 200;
    if (bytes > this.maxBytes / 4) return; // one huge entry must not flush the whole cache
    const old = this.entries.get(key);
    if (old) {
      this.entries.delete(key);
      this.used -= old.bytes;
    }
    this.entries.set(key, { outcome, bytes });
    this.used += bytes;
    while (this.used > this.maxBytes) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      const entry = this.entries.get(oldest.value);
      this.entries.delete(oldest.value);
      this.used -= entry?.bytes ?? 0;
    }
  }
}
