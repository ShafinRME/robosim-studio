import { CompletionContext } from "@codemirror/autocomplete";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { arduinoCompletions, arduinoLanguage, snippetOf } from "./arduino-language";

/** Completions at the "|" in `text`. */
function complete(text: string, explicit = false) {
  const pos = text.indexOf("|");
  const doc = text.slice(0, pos) + text.slice(pos + 1);
  const state = EditorState.create({ doc, extensions: arduinoLanguage() });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return arduinoCompletions(new CompletionContext(state, pos, explicit));
}

const labels = (result: ReturnType<typeof complete>) => result?.options.map((o) => o.label) ?? [];

describe("Arduino completion", () => {
  it("offers Arduino words with their explanation, and C++ keywords", () => {
    const result = complete("void setup() {\n  digi|\n}");
    expect(result?.from).toBe("void setup() {\n  ".length);
    expect(labels(result)).toEqual(expect.arrayContaining(["digitalWrite", "HIGH", "for"]));
    const write = result?.options.find((o) => o.label === "digitalWrite");
    expect(write).toMatchObject({ type: "function", detail: "(pin, value)" });
    expect(write?.info).toBe("Sets an output pin HIGH (5 V) or LOW (0 V).");
  });

  it("offers Serial's members after 'Serial.'", () => {
    const result = complete("void setup() { Serial.pr| }");
    expect(result?.from).toBe("void setup() { Serial.".length);
    expect(labels(result)).toEqual(expect.arrayContaining(["print", "println", "begin"]));
    expect(labels(result)).not.toContain("digitalWrite");
  });

  it("stays quiet in comments and strings, and with nothing typed unless asked", () => {
    expect(complete("// digi|")).toBeNull();
    expect(complete('const char *s = "digi|";')).toBeNull();
    expect(complete("void setup() { | }")).toBeNull();
    expect(labels(complete("void setup() { | }", true))).toContain("pinMode");
  });

  it("fills the parameters in as fields, and ends after the closing bracket", () => {
    expect(snippetOf("digitalWrite(pin, value)")).toBe("digitalWrite(${pin}, ${value})${}");
    expect(snippetOf("millis()")).toBe("millis()${}");
    const write = complete("digi|")?.options.find((o) => o.label === "digitalWrite");
    expect(typeof write?.apply).toBe("function"); // a snippet, not plain text
  });
});
