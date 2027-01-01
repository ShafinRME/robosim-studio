/** The compiled test sketches (`pnpm esp32:build`), for unit tests in Node. */
export async function esp32Sketch(name: string): Promise<Uint8Array> {
  const moduleName = "node:fs/promises";
  const fs = (await import(/* @vite-ignore */ moduleName)) as {
    readFile(path: string): Promise<Uint8Array>;
  };
  return new Uint8Array(await fs.readFile(`apps/web/public/esp32/${name}.wasm`));
}
