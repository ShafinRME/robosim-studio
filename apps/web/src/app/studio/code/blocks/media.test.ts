import { readFileSync, readdirSync } from "node:fs";
import { BLOCKS, ROOT_BLOCK } from "@robosim/core";
import { expect, it } from "vitest";

const file = (path: string) => readFileSync(new URL(path, import.meta.url));
const SERVED = "../../../../../public/blockly/";
const PACKAGE = "../../../../../node_modules/blockly/";

it("serves Blockly's own pictures, those of the installed version, with its licence", () => {
  const names = readdirSync(new URL(SERVED, import.meta.url));
  expect(names).toContain("sprites.svg");
  for (const name of names) {
    const original = name === "LICENSE" ? name : `media/${name}`;
    expect(file(SERVED + name).equals(file(PACKAGE + original)), name).toBe(true);
  }
});

it("offers every block in the toolbox but the program itself", () => {
  // Read as text: Blockly itself needs a browser.
  const setup = file("./blockly-setup.ts").toString();
  for (const { type } of BLOCKS) {
    if (type === ROOT_BLOCK) continue;
    expect(setup.includes(`item("${type}"`) || setup.includes(`"${type}"`), type).toBe(true);
  }
});
