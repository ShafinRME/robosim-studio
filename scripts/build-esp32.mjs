/**
 * `pnpm esp32:build` — compiles the ESP32 test sketches (apps/compile/esp32/sketches) to
 * apps/web/public/esp32/*.wasm, and the ESP32 board's built-in programs (apps/compile/esp32/programs) to
 * packages/core/src/mcu/esp32/built-in.ts (ADR 045), with the compile service's own image (`pnpm compile:image`
 * first). The results are committed: they contain only our own core and permissively licensed C library code.
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sketches = path.join(root, "apps/compile/esp32/sketches");
const programs = path.join(root, "apps/compile/esp32/programs");
const out = path.join(root, "apps/web/public/esp32");
const image = process.env.COMPILE_IMAGE ?? "robosim-compile";

// The same call as the service's (apps/compile/src/runner.ts).
const script = `set -e
mkdir -p /tmp/out/sketches /tmp/out/programs
for file in /sketches/*.ino /programs/*.ino; do
  name=$(basename "$file" .ino)
  kind=$(basename "$(dirname "$file")")
  mkdir -p "/tmp/s/$name"
  cp "$file" "/tmp/s/$name/"
  arduino-cli compile --fqbn robosim:esp32:devkit --warnings default \\
    --build-property compiler.path=/opt/robosim/limits/ "/tmp/s/$name" > /tmp/log 2>&1 || { cat /tmp/log; exit 1; }
  cp /home/compiler/.cache/arduino/sketches/*/"$name.ino.wasm" "/tmp/out/$kind/$name.wasm"
  rm -rf /home/compiler/.cache/arduino/sketches
  echo "$kind/$name.wasm $(wc -c < "/tmp/out/$kind/$name.wasm") bytes"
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
  ...[
    "--volume",
    `${sketches}:/sketches:ro`,
    "--volume",
    `${programs}:/programs:ro`,
    image,
    "-c",
    script,
  ],
]);
docker(["cp", "--quiet", `${name}:/tmp/out/sketches/.`, out]);

// The built-in programs are part of the code: a board has one to run before anything was compiled.
const built = mkdtempSync(path.join(tmpdir(), "robosim-esp32-"));
docker(["cp", "--quiet", `${name}:/tmp/out/programs/.`, built]);
const entries = readdirSync(programs).map((file) => {
  const id = path.basename(file, ".ino");
  const sketch = readFileSync(path.join(programs, file), "utf8").replaceAll("\r\n", "\n");
  const wasm = readFileSync(path.join(built, `${id}.wasm`)).toString("base64");
  return `  ${id}: {\n    sketch: ${JSON.stringify(sketch)},\n    wasm: ${JSON.stringify(wasm)},\n  },\n`;
});
rmSync(built, { recursive: true });
const target = path.join(root, "packages/core/src/mcu/esp32/built-in.ts");
writeFileSync(
  target,
  `/** Made by \`pnpm esp32:build\` from apps/compile/esp32/programs: do not edit. */\nexport const ESP32_BUILT_IN = {\n${entries.join("")}} as const;\n`,
);
spawnSync("pnpm", ["exec", "prettier", "--write", target], {
  stdio: "ignore",
  shell: true,
  cwd: root,
});

// The page shows each sketch beside what it prints.
for (const file of readdirSync(sketches)) {
  copyFileSync(path.join(sketches, file), path.join(out, file));
}
