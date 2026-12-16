"use client";

/**
 * A clear notice when this browser is too old for the studio (ADR 027 §1, Day 31), instead of a
 * page that looks broken. Checked once in the browser; shows nothing in a supported browser.
 */
import { SUPPORTED_BROWSERS, checkBrowserSupport, type BrowserFeatures } from "@robosim/core";
import { useEffect, useState } from "react";

function readFeatures(): BrowserFeatures {
  const css = (property: string, value: string) =>
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports(property, value);
  return {
    popover: typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype,
    modernColors:
      css("color", "oklch(0.5 0.1 200)") && css("color", "color-mix(in oklch, red, blue)"),
    cascadeLayers: typeof window !== "undefined" && "CSSLayerBlockRule" in window,
    structuredClone: typeof structuredClone === "function",
    compressionStream: typeof CompressionStream === "function",
    resizeObserver: typeof ResizeObserver === "function",
  };
}

export function BrowserSupportNotice() {
  const [missing, setMissing] = useState<string[]>([]);
  useEffect(() => {
    // Read after hydration: the server cannot know the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMissing(checkBrowserSupport(readFeatures()).missing);
  }, []);
  if (missing.length === 0) return null;
  return (
    <div
      role="alert"
      data-testid="browser-support-notice"
      className="fixed inset-x-0 top-0 z-[100] border-b border-warning/40 bg-surface-1 px-4 py-3 text-sm text-foreground shadow-panel"
    >
      <p className="font-medium">This browser is too old for RoboSim Studio.</p>
      <p className="text-muted-foreground">
        Please use {SUPPORTED_BROWSERS}. Missing here: {missing.join(", ")}.
      </p>
    </div>
  );
}
