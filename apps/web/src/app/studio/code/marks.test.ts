import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { diagnosticsOf, offsetOf } from "./marks";

const doc = Text.of(["void setup() {", "  pinMode(LED, OUTPUT); oops", "}"]);

describe("compiler marks", () => {
  it("turns a 1-based line and column into an offset, clamped into the text", () => {
    expect(offsetOf(doc, 1, 1)).toBe(0);
    expect(doc.sliceString(offsetOf(doc, 2, 25), offsetOf(doc, 2, 29))).toBe("oops");
    expect(offsetOf(doc, 99, 1)).toBe(doc.line(3).from); // past the end: last line
    expect(offsetOf(doc, 2, 999)).toBe(doc.line(2).to); // past the line: its end
    expect(offsetOf(doc, 0, 0)).toBe(0);
  });

  it("marks the word at the column, or one character, with the message and its notes", () => {
    const [word, brace] = diagnosticsOf(doc, [
      { line: 2, column: 25, severity: "error", message: "'oops' was not declared" },
      { line: 3, column: 1, severity: "warning", message: "expected ';'" },
    ]);
    expect(doc.sliceString(word!.from, word!.to)).toBe("oops");
    expect(word).toMatchObject({ severity: "error", message: "'oops' was not declared" });
    expect(doc.sliceString(brace!.from, brace!.to)).toBe("}");
  });
});
