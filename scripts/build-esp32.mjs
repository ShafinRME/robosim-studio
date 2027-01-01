/**
 * `pnpm esp32:build` — compiles the ESP32 test sketches (apps/compile/esp32/sketches) to
 * apps/web/public/esp32/*.wasm with the pinned toolchain in Docker (ADR 045). The results are committed:
 * they contain only our own core and permissively licensed C library code.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, "apps/compile/esp32");
const out = path.join(root, "apps/web/public/esp32");

function docker(...args) {
  const { status, error } = spawnSync("docker", args, { stdio: "inherit" });
  if (error) console.error(`Docker could not be started: ${error.message}`);
  if (status !== 0) process.exit(status ?? 1);
}

docker("build", "--quiet", "--tag", "robosim-esp32-toolchain", source);
docker(
  ...["run", "--rm", "--network", "none"],
  ...["--volume", `${source}:/src:ro`, "--volume", `${out}:/out`],
  "robosim-esp32-toolchain",
);

// The page shows each sketch beside what it prints.
for (const file of readdirSync(path.join(source, "sketches"))) {
  copyFileSync(path.join(source, "sketches", file), path.join(out, file));
}
