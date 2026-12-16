#!/usr/bin/env node
/**
 * Start-up speed and quality gate (Day 32): Lighthouse desktop on the home page and the studio,
 * several runs each, judged by the median (single runs vary by ±10 points).
 *
 *   node scripts/lighthouse-check.mjs [baseUrl] [runs]
 *
 * Fails when a page's median Performance is below LIGHTHOUSE_MIN_PERF (default 90) or when
 * Accessibility, Best practices or SEO are below 100. Needs Chrome or Chromium installed.
 * Lighthouse is run with an exact version (supply chain: no floating range).
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const LIGHTHOUSE = "lighthouse@12.8.2";
const base = (process.argv[2] ?? "http://localhost:3100").replace(/\/$/, "");
const runs = Math.max(1, Math.min(9, Number(process.argv[3] ?? 5)));
const minPerf = Number(process.env.LIGHTHOUSE_MIN_PERF ?? 90);
const pages = ["/", "/studio"];
const dir = mkdtempSync(path.join(tmpdir(), "lighthouse-"));
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

let failed = false;
for (const page of pages) {
  const results = [];
  for (let i = 0; i < runs; i++) {
    const out = path.join(dir, `${page === "/" ? "home" : page.slice(1)}-${i}.json`);
    const run = spawnSync(
      npx,
      [
        "-y",
        LIGHTHOUSE,
        `${base}${page}`,
        "--preset=desktop",
        "--quiet",
        // Quoted for the Windows shell (npx is a .cmd there); a plain argument elsewhere.
        process.platform === "win32"
          ? '"--chrome-flags=--headless=new --no-sandbox"'
          : "--chrome-flags=--headless=new --no-sandbox",
        "--output=json",
        `--output-path=${out}`,
      ],
      { stdio: "inherit", shell: process.platform === "win32" },
    );
    if (run.status !== 0) continue; // a crashed run is left out of the median
    const report = JSON.parse(readFileSync(out, "utf8"));
    const score = (id) => Math.round((report.categories[id]?.score ?? 0) * 100);
    results.push({
      performance: score("performance"),
      accessibility: score("accessibility"),
      bestPractices: score("best-practices"),
      seo: score("seo"),
      tbt: Math.round(report.audits["total-blocking-time"].numericValue),
      lcp: Math.round(report.audits["largest-contentful-paint"].numericValue),
    });
  }
  if (results.length === 0) {
    console.error(`${page}: no Lighthouse run finished`);
    failed = true;
    continue;
  }
  const m = (key) => median(results.map((r) => r[key]));
  const summary = {
    performance: m("performance"),
    accessibility: m("accessibility"),
    bestPractices: m("bestPractices"),
    seo: m("seo"),
    tbt: m("tbt"),
    lcp: m("lcp"),
  };
  console.log(
    `${page}: median of ${results.length} — Performance ${summary.performance} (runs ${results
      .map((r) => r.performance)
      .join(", ")}), TBT ${summary.tbt} ms, LCP ${summary.lcp} ms, Accessibility ${
      summary.accessibility
    }, Best practices ${summary.bestPractices}, SEO ${summary.seo}`,
  );
  if (summary.performance < minPerf) {
    console.error(`${page}: Performance ${summary.performance} is below ${minPerf}`);
    failed = true;
  }
  for (const key of ["accessibility", "bestPractices", "seo"]) {
    if (summary[key] < 100) {
      console.error(`${page}: ${key} ${summary[key]} is below 100`);
      failed = true;
    }
  }
}
process.exit(failed ? 1 : 0);
