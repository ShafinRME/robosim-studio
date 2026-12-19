/**
 * Compiler messages as editor marks (ADR 032): 1-based line and column to text offsets.
 */
import type { Diagnostic } from "@codemirror/lint";
import type { Text } from "@codemirror/state";

/** A compiler message on a line of the file shown (1-based line and column). */
export type EditorMark = {
  readonly line: number;
  readonly column: number;
  readonly severity: "error" | "warning";
  readonly message: string;
};

/** Where a 1-based line and column are in the text (clamped into it). */
export function offsetOf(doc: Text, line: number, column: number): number {
  const at = doc.line(Math.min(Math.max(1, line), doc.lines));
  return at.from + Math.min(Math.max(0, column - 1), at.length);
}

/** Marks as editor diagnostics: from the column to the end of the word there (one character at least). */
export function diagnosticsOf(doc: Text, marks: readonly EditorMark[]): Diagnostic[] {
  return marks.map((mark) => {
    const from = offsetOf(doc, mark.line, mark.column);
    const lineEnd = doc.lineAt(from).to;
    let to = from;
    while (to < lineEnd && /\w/.test(doc.sliceString(to, to + 1))) to++;
    if (to === from) to = Math.min(lineEnd, from + 1);
    return { from, to, severity: mark.severity, message: mark.message, source: "compiler" };
  });
}
