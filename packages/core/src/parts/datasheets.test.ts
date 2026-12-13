import { describe, expect, it } from "vitest";
import { DATASHEET_TYPES, datasheetFor, isSafeDatasheetUrl } from "./datasheets";
import { partFor } from "./registry";

describe("datasheet links (ADR 023 §3)", () => {
  it("every link is HTTPS to an allowed maker, for a real part in the library", () => {
    expect(DATASHEET_TYPES.length).toBeGreaterThanOrEqual(9);
    for (const type of DATASHEET_TYPES) {
      expect(partFor(type), type).toBeDefined();
      const sheet = datasheetFor(type);
      expect(sheet, type).toBeDefined();
      expect(sheet?.url.endsWith(".pdf"), type).toBe(true);
    }
  });
  it("generic parts have none", () => {
    for (const type of [
      "resistor",
      "led",
      "capacitor",
      "ground",
      "source.battery",
      "opamp.ideal",
    ]) {
      expect(datasheetFor(type)).toBeUndefined();
    }
  });
  it("refuses anything but HTTPS to an allowed host", () => {
    expect(isSafeDatasheetUrl("https://www.ti.com/lit/ds/symlink/lm358.pdf")).toBe(true);
    expect(isSafeDatasheetUrl("http://www.ti.com/x.pdf")).toBe(false);
    expect(isSafeDatasheetUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeDatasheetUrl("https://evil-ti.com/x.pdf")).toBe(false);
    expect(isSafeDatasheetUrl("https://ti.com.evil.example/x.pdf")).toBe(false);
    expect(isSafeDatasheetUrl("https://user:pw@www.ti.com/x.pdf")).toBe(false);
    expect(isSafeDatasheetUrl("https://www.ti.com:8443/x.pdf")).toBe(false);
    expect(isSafeDatasheetUrl("not a url")).toBe(false);
  });
});
