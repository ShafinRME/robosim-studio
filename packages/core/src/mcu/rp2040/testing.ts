/** For tests only: the MicroPython file the studio serves, read from the repository. */
import { MICROPYTHON } from "./micropython";

let file: Promise<Uint8Array> | null = null;

export function firmwareForTests(): Promise<Uint8Array> {
  file ??= (async () => {
    // Not a plain import: this package is typed without Node, which only runs its tests.
    const name: string = "node:fs/promises";
    const fs = (await import(/* @vite-ignore */ name)) as {
      readFile(path: string): Promise<Uint8Array>;
    };
    // Vitest runs from the repository's root.
    return new Uint8Array(await fs.readFile(`apps/web/public/firmware/${MICROPYTHON.file}`));
  })();
  return file;
}
