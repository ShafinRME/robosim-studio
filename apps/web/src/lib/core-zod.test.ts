import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../../../../packages/core/src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });

describe("zod in @robosim/core", () => {
  it("is imported only through zod.ts, so no schema is built before eval is turned off", () => {
    const all = files(root);
    expect(all.length).toBeGreaterThan(100);
    expect(all.some((file) => file.endsWith("zod.ts"))).toBe(true);
    const direct = all
      .filter((file) => !file.endsWith("zod.ts") && !/\.test\.tsx?$/.test(file))
      .filter((file) => /from "zod"/.test(readFileSync(file, "utf8")))
      .map((file) => relative(root, file));
    expect(direct).toEqual([]);
  });
});
