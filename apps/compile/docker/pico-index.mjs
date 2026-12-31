// Cuts the arduino-pico package index down to what a compile for the Pico needs (ADR 042 §2): one
// version of the core and its Arm compiler. arduino-cli reads the index on every compile, and
// installs every tool it names: the RISC-V compiler, OpenOCD and the file-system tools stay out.
//   node pico-index.mjs <index.json> <core version>
import { readFileSync, writeFileSync } from "node:fs";

const [file, version] = process.argv.slice(2);
const index = JSON.parse(readFileSync(file, "utf8"));
const pack = index.packages.find((p) => p.name === "rp2040");
const core = pack?.platforms.find((p) => p.architecture === "rp2040" && p.version === version);
const gcc = core?.toolsDependencies.find((t) => t.name === "pqt-gcc");
const tool = pack?.tools.find((t) => t.name === gcc?.name && t.version === gcc?.version);
if (!core || !gcc || !tool) throw new Error(`no arduino-pico ${version} with pqt-gcc in ${file}`);

core.boards = core.boards.slice(0, 1);
core.toolsDependencies = [gcc];
tool.systems = tool.systems.filter((s) => /^x86_64-.*linux/.test(s.host));
if (tool.systems.length !== 1) throw new Error("pqt-gcc has no Linux build");
writeFileSync(file, JSON.stringify({ packages: [{ ...pack, platforms: [core], tools: [tool] }] }));
