#!/usr/bin/env node
/**
 * ngspice reference results (ADR 024 §2). ngspice is a TEST REFERENCE only: it runs here and in CI,
 * never in the app.
 *
 *   node scripts/spice-reference.mjs          regenerate packages/core/src/spice/reference/*.json
 *   node scripts/spice-reference.mjs --check  fail if ngspice no longer gives the stored results
 *
 * Needs Docker. The image is built from tools/ngspice/Dockerfile (official ngspice-47, SHA-256
 * checked) unless it exists already.
 *
 * dc.json:        operating point of every reference circuit (`op`, "v(node) = value" lines).
 * analyses.json:  DC sweeps (`dc`) and AC analyses (`ac dec`), read from ngspice's print tables.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const IMAGE = "robosim-ngspice:47";
const root = resolve(import.meta.dirname, "..");
const refDir = join(root, "packages/core/src/spice/reference");
const opFile = join(refDir, "dc.json");
const analysesFile = join(refDir, "analyses.json");
const check = process.argv.includes("--check");
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });

// 1. The image.
try {
  run("docker", ["image", "inspect", IMAGE]);
} catch {
  console.log(`Building ${IMAGE} (ngspice-47 from source, a few minutes)…`);
  execFileSync("docker", ["build", "-t", IMAGE, join(root, "tools/ngspice")], { stdio: "inherit" });
}

/** A print table's rows: column name (lowercase) → values, in index order. */
function readTables(text) {
  const columns = new Map();
  let header = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (/^Index\s/.test(line)) {
      header = line
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((name) => name.toLowerCase());
      continue;
    }
    const m = /^(\d+)\t(.*)$/.exec(line);
    if (!m || !header) continue;
    const index = Number(m[1]);
    const cells = m[2].split("\t").filter((c) => c.trim() !== "");
    header.forEach((name, i) => {
      const value = Number(cells[i]);
      if (!Number.isFinite(value)) return;
      if (!columns.has(name)) columns.set(name, []);
      columns.get(name)[index] = value;
    });
  }
  return columns;
}

const sorted = (obj) =>
  Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));

const dir = mkdtempSync(join(tmpdir(), "spice-decks-"));
// The container runs ngspice as a non-root user: on Linux it must be able to read the decks
// (mkdtemp makes the folder owner-only). The decks are not secret; the mount is read-only.
chmodSync(dir, 0o755);
try {
  // 2. The decks, written by our exporter (printed by a skipped-by-default Vitest file).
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

  // 3. ngspice on each deck.
  const version = run("docker", ["run", "--rm", "--network", "none", IMAGE, "-v"]).match(
    /ngspice-\d+/,
  )?.[0];
  const ngspice = (file) =>
    run("docker", [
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

  const op = {};
  const dcSweep = {};
  const ac = {};
  for (const deck of [...decks].sort((a, b) => a.id.localeCompare(b.id))) {
    const file = `${deck.id}.cir`;
    writeFileSync(join(dir, file), deck.text, { mode: 0o644 });
    const text = ngspice(file);
    const byLower = new Map(Object.entries(deck.netOf).map(([n, net]) => [n.toLowerCase(), net]));

    if (deck.kind === "op") {
      const nodes = {};
      for (const l of text.split("\n")) {
        const m = /^\s*v\(([A-Za-z0-9_#]+)\)\s*=\s*([-+0-9.eE]+)\s*$/.exec(l);
        if (!m) continue;
        const net = byLower.get(m[1].toLowerCase());
        if (net && net !== "GND") nodes[net] = Number(m[2]);
      }
      if (Object.keys(nodes).length === 0) {
        throw new Error(`no node voltages for ${deck.id}:\n${text}`);
      }
      op[deck.id] = sorted(nodes);
      continue;
    }

    const tables = readTables(text);
    const nets = {};
    if (deck.kind === "dc") {
      const sweep = tables.get("v-sweep") ?? tables.get("i-sweep");
      if (!sweep) throw new Error(`no sweep column for ${deck.id}:\n${text}`);
      for (const [name, values] of tables) {
        const m = /^v\((.+)\)$/.exec(name);
        const net = m && byLower.get(m[1]);
        if (net && net !== "GND") nets[net] = values;
      }
      dcSweep[deck.id] = { sweep, nets: sorted(nets) };
    } else {
      const frequencies = tables.get("frequency");
      if (!frequencies) throw new Error(`no frequency column for ${deck.id}:\n${text}`);
      for (const [name, values] of tables) {
        const m = /^v([ri])\((.+)\)$/.exec(name);
        const net = m && byLower.get(m[2]);
        if (!net || net === "GND") continue;
        nets[net] ??= {};
        nets[net][m[1] === "r" ? "re" : "im"] = values;
      }
      ac[deck.id] = { frequencies, nets: sorted(nets) };
    }
    if (Object.keys(nets).length === 0) throw new Error(`no vectors for ${deck.id}:\n${text}`);
  }

  const generatedBy = version ?? "ngspice-47";
  if (check) {
    const problems = [];
    const close = (a, b) => Math.abs(a - b) <= 1e-12 + 1e-6 * Math.abs(b);
    /** Every number in `fresh` must match `stored` at the same path. */
    const compare = (path, stored, fresh) => {
      if (typeof fresh === "number") {
        if (typeof stored !== "number" || !close(stored, fresh)) {
          problems.push(`${path}: stored ${stored}, ngspice ${fresh}`);
        }
        return;
      }
      if (fresh && typeof fresh === "object") {
        for (const key of Object.keys(fresh)) compare(`${path}.${key}`, stored?.[key], fresh[key]);
        for (const key of Object.keys(stored ?? {})) {
          if (!(key in fresh)) problems.push(`${path}.${key}: stored but no longer produced`);
        }
      }
    };
    compare("dc.json", JSON.parse(readFileSync(opFile, "utf8")).circuits, op);
    const stored = JSON.parse(readFileSync(analysesFile, "utf8"));
    compare("analyses.json dcSweep", stored.dcSweep, dcSweep);
    compare("analyses.json ac", stored.ac, ac);
    if (problems.length) {
      console.error(
        `The stored ngspice references are out of date:\n  ${problems.slice(0, 50).join("\n  ")}`,
      );
      console.error("Run: node scripts/spice-reference.mjs");
      process.exit(1);
    }
    console.log(
      `ngspice references match (${Object.keys(op).length} operating points, ${Object.keys(dcSweep).length} DC sweeps, ${Object.keys(ac).length} AC analyses).`,
    );
  } else {
    writeFileSync(
      opFile,
      `${JSON.stringify({ generatedBy, analysis: "op", circuits: op }, null, 2)}\n`,
    );
    writeFileSync(analysesFile, `${JSON.stringify({ generatedBy, dcSweep, ac })}\n`);
    console.log(
      `Wrote dc.json (${Object.keys(op).length} circuits) and analyses.json (${Object.keys(dcSweep).length} sweeps, ${Object.keys(ac).length} AC) from ${generatedBy}.`,
    );
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
