/** For tests only: sketches compiled by a real compile service, at COMPILE_SERVICE_URL (CI starts one). */
import { readCompileResponse, type SketchFile } from "@robosim/core";

export const SERVICE = process.env.COMPILE_SERVICE_URL;
/** On 0.1 CPU a library takes 5-15 s, the first one longer. */
export const TIMEOUT_MS = 180_000;

/** The program (Intel HEX) of a sketch for a board; waits while the service is busy. */
export async function build(
  id: string,
  files: readonly SketchFile[],
  board: string,
): Promise<string> {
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
    const result = readCompileResponse(response.status, await response.json(), null);
    if (result?.kind !== "compiled")
      throw new Error(`${id} for ${board}: ${JSON.stringify(result)}`);
    return result.hex;
  }
}
