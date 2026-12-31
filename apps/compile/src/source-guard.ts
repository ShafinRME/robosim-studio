// Source guard (ADR 031 §3): refuses the preprocessor and assembler features that read a file
// the sketch does not own. The compiler would otherwise copy any readable file into the error log
// or the HEX (`#include "/etc/passwd"`, `.incbin`). This is defence in depth: the container holds
// no secrets and the compiler runs with a clean environment, so a bypass leaks nothing private.

import type { SketchFile } from "./request.ts";

export class UnsafeSourceError extends Error {
  override readonly name = "UnsafeSourceError";
}

/** Joins `\`-newline continuations and replaces comments by a space, as translation phases 2–3
 * do, keeping string and character literals intact. Line breaks inside comments are kept. */
export function stripComments(source: string): string {
  // A continued line becomes one logical line followed by the newlines it swallowed, so every
  // later line keeps its number in the messages.
  const text = source.replace(/(?:[^\n]*\\\r?\n)+[^\n]*/g, (lines) => {
    const joins = (lines.match(/\\\r?\n/g) ?? []).length;
    return lines.replace(/\\\r?\n/g, "") + "\n".repeat(joins);
  });
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += " ";
    } else if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      const body = end < 0 ? text.slice(i + 2) : text.slice(i + 2, end);
      out += " " + "\n".repeat((body.match(/\n/g) ?? []).length);
      i = end < 0 ? text.length : end + 2;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** A header name the sketch may include: relative, forward slashes, no `..` step. */
function safeHeader(name: string): boolean {
  if (name === "" || name.length > 200) return false;
  if (name.startsWith("/") || name.includes("\\") || /^[A-Za-z]:/.test(name)) return false;
  return !name.split("/").some((step) => step === ".." || step === "");
}

const DIRECTIVE = /^\s*(?:#|%:)\s*(include_next|include|import|embed)\b(.*)$/;
const HEADER = /^\s*(?:<([^<>\n]*)>|"([^"\n]*)")/;

export function checkSource(file: SketchFile): void {
  const where = (line: number) => `${file.name}, line ${line}`;
  // `.incbin` / `.include` reach the assembler through asm() strings, which the preprocessor
  // does not see; there is no sketch use for them, so they are refused wherever they appear.
  const raw = file.content.split("\n");
  raw.forEach((line, index) => {
    if (/\.\s*incbin\b|\.\s*include\b/i.test(line)) {
      throw new UnsafeSourceError(
        `${where(index + 1)}: the assembler directives .incbin and .include are not allowed here.`,
      );
    }
  });

  const lines = stripComments(file.content).split("\n");
  lines.forEach((line, index) => {
    const directive = DIRECTIVE.exec(line);
    if (directive) {
      const header = HEADER.exec(directive[2] ?? "");
      const name = header ? (header[1] ?? header[2] ?? "") : null;
      if (name === null) {
        throw new UnsafeSourceError(
          `${where(index + 1)}: #${directive[1]} must name a header in <...> or "...".`,
        );
      }
      if (!safeHeader(name)) {
        throw new UnsafeSourceError(
          `${where(index + 1)}: #${directive[1]} "${name.slice(0, 80)}" is not allowed. Include a ` +
            `sketch file or a library header by its name, without "/" at the start or "..".`,
        );
      }
    }
    for (const has of line.matchAll(/__has_include(?:_next)?\s*\(\s*([^)]*)\)/g)) {
      const header = HEADER.exec(has[1] ?? "");
      const name = header ? (header[1] ?? header[2] ?? "") : null;
      if (name === null || !safeHeader(name)) {
        throw new UnsafeSourceError(
          `${where(index + 1)}: __has_include may only test a relative header name.`,
        );
      }
    }
    if (/^\s*(?:#|%:)\s*pragma\s+GCC\s+dependency\b/.test(line) || /\b_Pragma\b/.test(line)) {
      throw new UnsafeSourceError(
        `${where(index + 1)}: #pragma GCC dependency and _Pragma are not allowed here.`,
      );
    }
  });
}

export function checkSources(files: readonly SketchFile[]): void {
  for (const file of files) checkSource(file);
}
