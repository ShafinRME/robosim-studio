/**
 * Whether this browser can run RoboSim Studio (ADR 027 §1, Day 31). The web app reads the
 * features from the browser; the decision is here so it is unit-tested.
 */

/** The browsers the studio is tested in (ADR 027 §1). */
export const SUPPORTED_BROWSERS = "Chrome or Edge 114+, Firefox 128+ or Safari 17+";

/** The web features the studio needs, as the browser reports them. */
export type BrowserFeatures = {
  /** Menus and tooltips (Popover API). */
  popover: boolean;
  /** The colour system (CSS oklch() and color-mix()). */
  modernColors: boolean;
  /** Style ordering (CSS cascade layers). */
  cascadeLayers: boolean;
  /** Copying projects between the page and its workers. */
  structuredClone: boolean;
  /** Share links (CompressionStream). */
  compressionStream: boolean;
  /** Canvas sizes (ResizeObserver). */
  resizeObserver: boolean;
};

const NAMES: Record<keyof BrowserFeatures, string> = {
  popover: "menus and tooltips (Popover API)",
  modernColors: "modern CSS colours (oklch, color-mix)",
  cascadeLayers: "CSS cascade layers",
  structuredClone: "structuredClone",
  compressionStream: "CompressionStream (share links)",
  resizeObserver: "ResizeObserver",
};

export type BrowserSupport = {
  supported: boolean;
  /** Plain-language names of what is missing, in a fixed order. */
  missing: string[];
};

export function checkBrowserSupport(features: Partial<BrowserFeatures>): BrowserSupport {
  const missing = (Object.keys(NAMES) as (keyof BrowserFeatures)[])
    .filter((key) => features[key] !== true)
    .map((key) => NAMES[key]);
  return { supported: missing.length === 0, missing };
}
