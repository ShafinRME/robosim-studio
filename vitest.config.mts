import { defineConfig } from "vitest/config";

// Unit tests for all workspace packages. Run with `pnpm test` (or `pnpm test:watch`).
//
// Two groups: the normal tests first, then the heavy random-circuit tests (`*.fuzz.test.ts`, ~15 s
// of CPU) on their own, so the speed checks in the normal tests never share the CPU with them.
const include = ["packages/*/src/**/*.test.{ts,tsx}", "apps/*/src/**/*.test.{ts,tsx}"];
const fuzz = ["packages/*/src/**/*.fuzz.test.{ts,tsx}"];

export default defineConfig({
  test: {
    environment: "node",
    passWithNoTests: false,
    projects: [
      {
        extends: true,
        test: { name: "unit", include, exclude: fuzz, sequence: { groupOrder: 0 } },
      },
      {
        extends: true,
        test: { name: "fuzz", include: fuzz, sequence: { groupOrder: 1 } },
      },
    ],
  },
});
