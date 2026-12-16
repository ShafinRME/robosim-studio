import { describe, expect, it } from "vitest";
import { DEFAULT_EXPORT_PREFS, parseExportPrefs } from "./export-prefs";

describe("parseExportPrefs", () => {
  it("reads stored choices", () => {
    expect(
      parseExportPrefs(
        '{"format":"png","theme":"dark","background":false,"symbols":"ansi","dpi":600}',
      ),
    ).toEqual({ format: "png", theme: "dark", background: false, symbols: "ansi", dpi: 600 });
  });

  it("falls back per field for anything unexpected", () => {
    expect(parseExportPrefs('{"format":"pdf","theme":"dark","dpi":72,"background":"no"}')).toEqual({
      ...DEFAULT_EXPORT_PREFS,
      theme: "dark",
    });
    expect(parseExportPrefs('{"dpi":"300"}').dpi).toBe(300);
    expect(parseExportPrefs('{"dpi":150}').dpi).toBe(150);
    for (const text of [null, "", "{broken", "[]", "42", '"png"', "x".repeat(500)]) {
      expect(parseExportPrefs(text)).toEqual(DEFAULT_EXPORT_PREFS);
    }
  });

  it("never picks up inherited keys", () => {
    expect(parseExportPrefs('{"__proto__":{"format":"png"}}')).toEqual(DEFAULT_EXPORT_PREFS);
  });
});
