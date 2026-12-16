import { defineConfig, devices } from "@playwright/test";

// E2E_PORT: run against another server, e.g. a production build started by hand on 3101 for the
// frame-budget test while the dev server keeps 3100 (ADR 027 §3).
const PORT = Number(process.env.E2E_PORT ?? 3100);
const isCI = !!process.env.CI;

// Which browser engines run the functional tests (ADR 027). Default: Chromium only, so a local
// `pnpm test:e2e` stays fast; CI sets E2E_BROWSERS per job ("chromium,firefox,webkit").
const ENGINES = {
  chromium: devices["Desktop Chrome"],
  firefox: devices["Desktop Firefox"],
  webkit: devices["Desktop Safari"],
} as const;
type Engine = keyof typeof ENGINES;
const engines = (process.env.E2E_BROWSERS ?? "chromium")
  .split(",")
  .map((name) => name.trim())
  .filter((name): name is Engine => name in ENGINES);

// Browser smoke tests. Locally they reuse the running dev server on port 3100;
// in CI they build the app and run the production server.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
    // Test browsers draw graphics without a GPU, so the studio would switch Low-end mode on by
    // itself. Start like a normal computer (Low-end off); low-end-auto tests clear this.
    // The origin follows PORT, so a run against another server (E2E_PORT) starts the same way.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://localhost:${PORT}`,
          localStorage: [{ name: "robosim-low-end", value: "off" }],
        },
      ],
    },
  },
  projects: [
    ...engines.map((name) => ({
      name,
      use: { ...ENGINES[name] },
      testIgnore: /.isolated.spec.ts$/,
    })),
    {
      // Tests that measure real time (simulation speed, frame rate) run alone, after all the
      // others, one at a time: parallel browsers would compete for the CPU and skew the numbers.
      // Chromium only: the editing frame budget uses its CPU throttling (ADR 027).
      name: "isolated",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /.isolated.spec.ts$/,
      dependencies: engines,
      fullyParallel: false,
    },
  ],
  webServer: {
    command: isCI ? "pnpm start" : "pnpm dev",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
