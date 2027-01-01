/**
 * `pnpm esp32:build` — compiles the ESP32 test sketches (apps/compile/esp32/sketches) to
 * apps/web/public/esp32/*.wasm (ADR 045), with the compile service's own image (`pnpm compile:image`
 * first). The results are committed: they contain only our own core and permissively licensed C library code.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sketches = path.join(root, "apps/compile/esp32/sketches");
const out = path.join(root, "apps/web/public/esp32");
const image = process.env.COMPILE_IMAGE ?? "robosim-compile";

// The same call as the service's (apps/compile/src/runner.ts).
const script = `set -e
mkdir /tmp/out
for file in /sketches/*.ino; do
  name=$(basename "$file" .ino)
  mkdir -p "/tmp/s/$name"
  cp "$file" "/tmp/s/$name/"
  arduino-cli compile --fqbn robosim:esp32:devkit --warnings default \\
    --build-property compiler.path=/opt/robosim/limits/ "/tmp/s/$name" > /tmp/log 2>&1 || { cat /tmp/log; exit 1; }
  cp /home/compiler/.cache/arduino/sketches/*/"$name.ino.wasm" "/tmp/out/$name.wasm"
  rm -rf /home/compiler/.cache/arduino/sketches
  echo "$name.wasm $(wc -c < "/tmp/out/$name.wasm") bytes"
done`;

/** Runs docker; ends this script when it fails. */
function docker(args, options = {}) {
  const { status, error } = spawnSync("docker", args, { stdio: "inherit", ...options });
  if (error) console.error(`Docker could not be started: ${error.message}`);
  if (status !== 0 && !options.ignoreFailure) process.exit(status ?? 1);
}

// The results are copied out, not written into a shared folder: the image's user has no rights there.
const name = `robosim-esp32-build-${process.pid}`;
process.on("exit", () => docker(["rm", "--force", name], { stdio: "ignore", ignoreFailure: true }));
docker([
  ...["run", "--name", name, "--network", "none", "--entrypoint", "sh"],
  ...["--volume", `${sketches}:/sketches:ro`, image, "-c", script],
]);
docker(["cp", "--quiet", `${name}:/tmp/out/.`, out]);

// The page shows each sketch beside what it prints.
for (const file of readdirSync(sketches)) {
  copyFileSync(path.join(sketches, file), path.join(out, file));
}
