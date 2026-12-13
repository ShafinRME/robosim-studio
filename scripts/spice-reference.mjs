#!/usr/bin/env node
/**
 * ngspice reference results (ADR 024 §2). ngspice is a TEST REFERENCE only: it runs here and in CI,
 * never in the app.
 *
 *   node scripts/spice-reference.mjs          regenerate packages/core/src/spice/reference/dc.json
 *   node scripts/spice-reference.mjs --check  fail if ngspice no longer gives the stored results
 *
 * Needs Docker. The image is built from tools/ngspice/Dockerfile (official ngspice-47, SHA-256
 * checked) unless it exists already.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const IMAGE = "robosim-ngspice:47";
const root = resolve(import.meta.dirname, "..");
const out = join(root, "packages/core/src/spice/reference/dc.json");
const check = process.argv.includes("--check");
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });

// 1. The image.
try {
  run("docker", ["image", "inspect", IMAGE]);
} catch {
  console.log(`Building ${IMAGE} (ngspice-47 from source, a few minutes)…`);
  execFileSync("docker", ["build", "-t", IMAGE, join(root, "tools/ngspice")], { stdio: "inherit" });
}

// 2. The decks, written by our exporter (printed by a skipped-by-default Vitest file).
const dir = mkdtempSync(join(tmpdir(), "spice-decks-"));
try {
  const printed = execFileSync(
    "pnpm",
    [
      "--filter",
      "@robosim/core",
      "exec",
      "vitest",
      "run",
      "src/spice/write-decks.test.ts",
      "--silent=false",
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, SPICE_DECKS: "1" },
      shell: true,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const line = printed.split("\n").find((l) => l.includes("SPICE_DECKS_JSON:"));
  if (!line) throw new Error(`No decks printed:\n${printed}`);
  const decks = JSON.parse(
    line.slice(line.indexOf("SPICE_DECKS_JSON:") + "SPICE_DECKS_JSON:".length),
  );
  for (const deck of decks) {
    writeFileSync(join(dir, `${deck.id}.cir`), deck.text);
    writeFileSync(join(dir, `${deck.id}.nodes.json`), JSON.stringify(deck.netOf));
  }

  // 3. ngspice on each deck: "v(node) = value" lines from `print v(node)`.
  const circuits = {};
  const version = run("docker", ["run", "--rm", "--network", "none", IMAGE, "-v"]).match(
    /ngspice-\d+/,
  )?.[0];
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith(".cir"))
    .sort()) {
    const id = file.replace(/\.cir$/, "");
    const text = run("docker", [
      "run",
      "--rm",
      "--network",
      "none",
      "--read-only",
      "--tmpfs",
      "/tmp",
      "-v",
      `${dir}:/work:ro`,
      IMAGE,
      "-b",
      `/work/${file}`,
    ]);
    const netOf = JSON.parse(readFileSync(join(dir, `${id}.nodes.json`), "utf8"));
    const byLower = new Map(Object.entries(netOf).map(([node, net]) => [node.toLowerCase(), net]));
    const nodes = {};
    for (const line of text.split("\n")) {
      const m = /^\s*v\(([A-Za-z0-9_#]+)\)\s*=\s*([-+0-9.eE]+)\s*$/.exec(line);
      if (!m) continue;
      const net = byLower.get(m[1].toLowerCase());
      if (net && net !== "GND") nodes[net] = Number(m[2]);
    }
    if (Object.keys(nodes).length === 0) {
      throw new Error(`ngspice gave no node voltages for ${id}:\n${text}`);
    }
    circuits[id] = Object.fromEntries(Object.entries(nodes).sort(([a], [b]) => a.localeCompare(b)));
  }
  const result = { generatedBy: version ?? "ngspice-47", analysis: "op", circuits };

  if (check) {
    const stored = JSON.parse(readFileSync(out, "utf8"));
    const problems = [];
    for (const [id, nodes] of Object.entries(circuits)) {
      for (const [net, v] of Object.entries(nodes)) {
        const old = stored.circuits?.[id]?.[net];
        if (old === undefined || Math.abs(old - v) > 1e-9 + 1e-6 * Math.abs(v)) {
          problems.push(`${id} ${net}: stored ${old}, ngspice ${v}`);
        }
      }
    }
    for (const id of Object.keys(stored.circuits ?? {})) {
      if (!circuits[id]) problems.push(`${id}: stored but no longer exported`);
    }
    if (problems.length) {
      console.error(`The stored ngspice references are out of date:\n  ${problems.join("\n  ")}`);
      console.error("Run: node scripts/spice-reference.mjs");
      process.exit(1);
    }
    console.log(`ngspice references match (${Object.keys(circuits).length} circuits).`);
  } else {
    writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`Wrote ${out} (${Object.keys(circuits).length} circuits, ${result.generatedBy}).`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
