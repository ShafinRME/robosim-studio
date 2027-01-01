/** For tests only: sketches compiled by a real compile service, at COMPILE_SERVICE_URL (CI starts one). */
import {
  readCompileResponse,
  readEsp32Response,
  type Esp32CompileResult,
  type SketchFile,
} from "@robosim/core";

export const SERVICE = process.env.COMPILE_SERVICE_URL;
/** On 0.1 CPU a library takes 5-15 s, the first one longer. */
export const TIMEOUT_MS = 180_000;

/** One answer of the service; waits while it is busy. */
async function ask(files: readonly SketchFile[], board: string) {
  for (;;) {
    const response = await fetch(`${SERVICE}/compile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board, files }),
    });
    if (response.status === 429) {
      const wait = Number(response.headers.get("retry-after") ?? 10);
      await new Promise((done) => setTimeout(done, wait * 1000));
      continue;
    }
    return { status: response.status, json: (await response.json()) as unknown };
  }
}

/** The program (Intel HEX) of a sketch for a board. */
export async function build(
  id: string,
  files: readonly SketchFile[],
  board: string,
): Promise<string> {
  const { status, json } = await ask(files, board);
  const result = readCompileResponse(status, json, null);
  if (result.kind !== "compiled") throw new Error(`${id} for ${board}: ${JSON.stringify(result)}`);
  return result.hex;
}

/** What the service says about a sketch for the virtual ESP32 (ADR 045). */
export async function buildEsp32(files: readonly SketchFile[]): Promise<Esp32CompileResult> {
  const { status, json } = await ask(files, "esp32-devkit");
  return readEsp32Response(status, json, null);
}
