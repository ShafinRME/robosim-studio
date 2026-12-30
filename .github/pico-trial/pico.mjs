import fs from "node:fs";
import zlib from "node:zlib";
const sketches = Object.fromEntries(
  fs.readdirSync(".github/pico-trial/sketches").map((n) => [n, fs.readFileSync(`.github/pico-trial/sketches/${n}/${n}.ino`, "utf8")]),
);
for (const [name, content] of Object.entries(sketches)) {
  const t = Date.now();
  const r = await fetch(process.argv[2] + "/compile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ board: "raspberry-pi-pico", files: [{ name: name + ".ino", content }] }) });
  const b = await r.json();
  console.log(name, r.status, Date.now() - t, "ms", JSON.stringify(b.memory), b.hex ? "" : JSON.stringify(b).slice(0, 1500), JSON.stringify(b.diagnostics ?? []).slice(0, 600));
  if (b.hex) console.log("BEGIN out/" + name + ".hex\n" + zlib.gzipSync(b.hex, { level: 9 }).toString("base64") + "\nEND");
}
