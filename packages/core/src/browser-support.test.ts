import { describe, expect, it } from "vitest";
import { SUPPORTED_BROWSERS, checkBrowserSupport } from "./browser-support";

const all = {
  popover: true,
  modernColors: true,
  cascadeLayers: true,
  structuredClone: true,
  compressionStream: true,
  resizeObserver: true,
};

describe("checkBrowserSupport (Day 31, ADR 027 §1)", () => {
  it("a current browser has everything", () => {
    expect(checkBrowserSupport(all)).toEqual({ supported: true, missing: [] });
  });

  it("names what an older browser lacks, in plain words", () => {
    const result = checkBrowserSupport({ ...all, popover: false, modernColors: false });
    expect(result.supported).toBe(false);
    expect(result.missing).toEqual([
      "menus and tooltips (Popover API)",
      "modern CSS colours (oklch, color-mix)",
    ]);
  });

  it("treats a feature it could not check as missing", () => {
    expect(checkBrowserSupport({}).missing).toHaveLength(6);
  });

  it("names the supported browsers", () => {
    expect(SUPPORTED_BROWSERS).toBe("Chrome or Edge 114+, Firefox 128+ or Safari 17+");
  });
});
