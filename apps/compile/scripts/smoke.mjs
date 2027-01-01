// Smoke test of a running compile service (CI, local Docker, Render).
//   node apps/compile/scripts/smoke.mjs [base-url] [--max-warm-ms=10000] [--max-cached-ms=1000]
//   [--max-library-ms=30000] [--max-pico-ms=30000] [--max-esp32-ms=15000]
// Every run uses a fresh comment in the sketches, so the first compile is never a cache hit.
// "Warm" is the median of three fresh Blink compiles: one compile on a 0.1-CPU instance varies by
// ±30 %, and the target (ADR 031) is the typical time, not the luckiest or unluckiest one.

const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith("--")) ?? "http://localhost:3200").replace(/\/$/, "");
const option = (name, fallback) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? Number(found.split("=")[1]) : fallback;
};
const maxWarm = option("max-warm-ms", 10_000);
const maxLibrary = option("max-library-ms", 30_000);
const maxPico = option("max-pico-ms", 30_000);
const maxEsp32 = option("max-esp32-ms", 15_000);
const maxCached = option("max-cached-ms", 1_000);
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const blinkFor = (n) => `// smoke ${stamp} ${n}
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`;
const serial = `// smoke ${stamp}
String text;
void setup() {
  Serial.begin(9600);
  text = String("Hello ") + 42 + " " + 3.14;
}

void loop() {
  Serial.println(text);
  Serial.println(analogRead(A0) * 5.0 / 1023.0, 3);
  delay(100);
}
`;
const library = `// smoke ${stamp}
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 display(128, 64, &SPI, 9, 8, 10);
void setup() {
  display.begin(SSD1306_SWITCHCAPVCC);
  display.print("smoke");
  display.display();
}
void loop() {}
`;
const broken = `// smoke ${stamp}
void setup() {
  pinMode(13, OUTPUT)
}
void loop() { blinkk(); }
`;

let failures = 0;
const rows = [];
function check(name, condition, detail) {
  rows.push(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!condition) failures++;
}

async function compile(files, board = "arduino-uno") {
  const started = performance.now();
  const response = await fetch(`${base}/compile`, {
    method: "POST",
    // No Origin header: like curl. Browsers send one and only listed sites pass (unit tests).
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ board, files }),
  });
  const ms = Math.round(performance.now() - started);
  if (response.status === 429) {
    console.error(
      `The service refused with 429 (rate limit: 6 new compiles per minute). Wait ${response.headers.get("retry-after")} s and run the smoke test again.`,
    );
    process.exit(1);
  }
  return { status: response.status, body: await response.json(), ms };
}

const health = await fetch(`${base}/health`);
const toolchain = (await health.json()).toolchain;
check("GET /health", health.status === 200, `${toolchain?.cli} · ${toolchain?.core}`);

const blink = blinkFor(0);
const runs = [];
for (let n = 0; n < 3; n++) runs.push(await compile([{ name: "blink.ino", content: blinkFor(n) }]));
const first = runs[0];
const median = runs.map((r) => r.ms).sort((a, b) => a - b)[1];
check(
  "Blink compiles (warm, not cached; median of 3)",
  runs.every((r) => r.status === 200 && r.body.ok && !r.body.cached) && median < maxWarm,
  `${runs.map((r) => r.ms).join(" / ")} ms → median ${median} ms, limit ${maxWarm} ms`,
);
check(
  "Blink HEX and memory use",
  typeof first.body.hex === "string" &&
    first.body.hex.startsWith(":") &&
    first.body.hex.includes(":00000001FF"),
  first.body.memory
    ? `flash ${first.body.memory.flash}/${first.body.memory.flashMax} B, RAM ${first.body.memory.ram}/${first.body.memory.ramMax} B`
    : "no memory",
);

const again = await compile([{ name: "blink.ino", content: blink }]);
check(
  "Blink again comes from the cache",
  again.status === 200 && again.body.cached && again.ms < maxCached,
  `${again.ms} ms, limit ${maxCached} ms`,
);

const big = await compile([{ name: "serial.ino", content: serial }]);
check(
  "Serial + String + float sketch compiles",
  big.status === 200 && big.body.ok,
  `${big.ms} ms, flash ${big.body.memory?.flash} B`,
);

// Precompiled in the image: without that it takes 40-49 s at 0.1 CPU.
const display = await compile([{ name: "display.ino", content: library }]);
check(
  "Adafruit display library compiles",
  display.status === 200 && display.body.ok && display.ms < maxLibrary,
  `${display.ms} ms, limit ${maxLibrary} ms, flash ${display.body.memory?.flash} B`,
);

const bad = await compile([{ name: "broken.ino", content: broken }]);
const lines = (bad.body.diagnostics ?? [])
  .filter((d) => d.severity === "error")
  .map((d) => `${d.file}:${d.line}:${d.column}`);
check(
  "Errors come back with file and line",
  bad.status === 422 &&
    lines.includes("broken.ino:4:1") &&
    lines.some((l) => l.startsWith("broken.ino:5:")),
  lines.join(", "),
);
check(
  "Error log hides server paths",
  !/\/tmp\/|\/home\//.test(bad.body.log ?? ""),
  (bad.body.log ?? "").split("\n")[1],
);

// A compiler and a core of its own (ADR 042).
const pico = await compile([{ name: "blink.ino", content: blinkFor("pico") }], "raspberry-pi-pico");
check(
  "Blink compiles for the Raspberry Pi Pico",
  pico.status === 200 &&
    pico.body.ok &&
    // The first record says where the Pico's flash begins: 0x10000000.
    pico.body.hex.startsWith(":020000041000EA") &&
    pico.ms < maxPico,
  `${pico.ms} ms, limit ${maxPico} ms, flash ${pico.body.memory?.flash}/${pico.body.memory?.flashMax} B, RAM ${pico.body.memory?.ram}/${pico.body.memory?.ramMax} B`,
);
const badPico = await compile([{ name: "broken.ino", content: broken }], "raspberry-pi-pico");
check(
  "Its errors have file and line too, and hide server paths",
  badPico.status === 422 &&
    // Its newer compiler marks the end of line 3, where the ";" is missing.
    (badPico.body.diagnostics ?? []).some((d) => d.file === "broken.ino" && d.line === 3) &&
    (badPico.body.diagnostics ?? []).some((d) => d.file === "broken.ino" && d.line === 5) &&
    !/\/tmp\/|\/home\//.test(badPico.body.log ?? ""),
  `${badPico.ms} ms, ${(badPico.body.log ?? "").split("\n")[1]}`,
);

// The virtual ESP32: our own core, and a WebAssembly module as the program (ADR 045).
const esp32Runs = [];
for (let n = 0; n < 3; n++) {
  esp32Runs.push(
    await compile([{ name: "blink.ino", content: blinkFor(`esp32 ${n}`) }], "esp32-devkit"),
  );
}
const esp32Median = esp32Runs.map((r) => r.ms).sort((a, b) => a - b)[1];
const wasmFile = Buffer.from(esp32Runs[0].body.wasm ?? "", "base64");
check(
  "Blink compiles for the ESP32 (median of 3)",
  esp32Runs.every((r) => r.status === 200 && r.body.ok && !r.body.cached) &&
    wasmFile.subarray(0, 4).toString("latin1") === "\0asm" &&
    esp32Median < maxEsp32,
  `${esp32Runs.map((r) => r.ms).join(" / ")} ms → median ${esp32Median} ms, limit ${maxEsp32} ms, ${wasmFile.length} B`,
);
const badEsp32 = await compile([{ name: "broken.ino", content: broken }], "esp32-devkit");
check(
  "Its errors have file and line too, and hide server paths",
  badEsp32.status === 422 &&
    (badEsp32.body.diagnostics ?? []).some((d) => d.file === "broken.ino" && d.line === 3) &&
    (badEsp32.body.diagnostics ?? []).some((d) => d.file === "broken.ino" && d.line === 5) &&
    !/\/tmp\/|\/home\/|\/opt\//.test(badEsp32.body.log ?? ""),
  `${badEsp32.ms} ms, ${(badEsp32.body.log ?? "").split("\n")[0]}`,
);

const old = await compile(
  [
    {
      name: "old.ino",
      content: `// ${stamp}\nvoid setup() {\n  ledcSetup(0, 5000, 8);\n}\nvoid loop() {}\n`,
    },
  ],
  "esp32-devkit",
);
const advice = (old.body.diagnostics ?? [])[0];
check(
  "A removed ESP32 function: the error says what to write instead",
  old.status === 422 && advice?.line === 3 && /write ledcAttach\(/.test(advice.message),
  advice?.message,
);

const unsafe = await compile([
  {
    name: "x.ino",
    content: `// ${stamp}\n#include </etc/passwd>\nvoid setup(){}\nvoid loop(){}\n`,
  },
]);
check(
  "Unsafe #include is refused",
  unsafe.status === 400 && unsafe.body.error?.code === "unsafe_source",
  unsafe.body.error?.message,
);

process.stdout.write(`Compile service at ${base}\n${rows.join("\n")}\n`);
if (failures > 0) {
  console.error(`${failures} check(s) failed.`);
  process.exit(1);
}
