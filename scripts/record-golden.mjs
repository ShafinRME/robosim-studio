// Records the golden traces anew (ADR 044 §4): pnpm golden [part of a sketch's name]
// Needs a compile service (default http://localhost:3200). Then look at the difference in git: every
// changed line must be wanted, and the commit says why.
import { spawnSync } from "node:child_process";

const only = process.argv[2];
const env = {
  ...process.env,
  UPDATE_GOLDEN: "1",
  COMPILE_SERVICE_URL: process.env.COMPILE_SERVICE_URL ?? "http://localhost:3200",
};
if (only && !/^[a-z0-9-]+$/.test(only)) {
  console.error("The name of a sketch is letters, digits and hyphens, like arduino-blink.");
  process.exit(1);
}
const run = (args) => {
  const { status } = spawnSync("pnpm", ["exec", ...args], { stdio: "inherit", env, shell: true });
  if (status !== 0) process.exit(status ?? 1);
};
const name = only ?? "arduino";
run([
  "vitest",
  "run",
  "--project",
  "unit",
  "golden-traces.compile",
  "-t",
  `"golden traces.*${name}"`,
]);
run(["prettier", "--write", "apps/web/src/app/studio/code/golden"]);
