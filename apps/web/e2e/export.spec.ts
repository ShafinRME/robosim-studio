import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { ledIndicator, rsimFile, zenerRegulator } from "./circuit-file";

/** Schematic image and BOM export (ADR 025): File ▸ Export schematic as SVG / PNG, BOM CSV. */

const status = (page: Page) =>
  page.getByRole("contentinfo", { name: "Status bar" }).getByRole("status");

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, project = zenerRegulator()) {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(project));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
}

async function exportFile(page: Page, item: string) {
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: item }).click();
  const file = await download;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

test("the schematic exports as a standalone SVG that a browser can show", async ({ page }) => {
  await open(page);
  const { name, bytes } = await exportFile(page, "Export schematic as SVG");
  expect(name).toBe("zener-regulator.svg");
  const svg = bytes.toString("utf8");
  expect(svg).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<svg xmlns=/);
  for (const text of ["V1", "R1", "DZ1", "RL", "12 V", "470 Ω", "5.1 V", "1 kΩ"]) {
    expect(svg).toContain(`>${text}</text>`);
  }
  expect(svg).not.toMatch(/var\(|oklch|<script|<style/);
  await expect(status(page)).toHaveText(
    "Exported the schematic of “Zener regulator” as zener-regulator.svg.",
  );
  // The file renders on its own (no app styles): load it as an image.
  const size = await page.evaluate(async (text) => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, svg);
  expect(size[0]).toBeGreaterThan(100);
  expect(size[1]).toBeGreaterThan(100);
});

test("PNG export: a real PNG at 300 dpi", async ({ page }) => {
  await open(page);
  const { name, bytes } = await exportFile(page, "Export schematic as PNG");
  expect(name).toBe("zener-regulator.png");
  // PNG signature, then the IHDR width and height (big-endian).
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  await expect(status(page)).toHaveText(
    `Exported the schematic of “Zener regulator” as zener-regulator.png, ${width} × ${height} px.`,
  );
  expect(width).toBeGreaterThan(height);
  expect(width).toBeGreaterThan(500);
});

test("BOM export: one line per part value, Excel-ready CSV", async ({ page }) => {
  await open(page);
  const { name, bytes } = await exportFile(page, "Export bill of materials");
  expect(name).toBe("zener-regulator-bom.csv");
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.toString("utf8").slice(1).split("\r\n");
  expect(lines[0]).toBe("Item,Quantity,Designators,Part,Value,Details,Datasheet");
  expect(lines).toContain("2,1,R1,Resistor,470 Ω,,");
  expect(lines).toContain("3,1,RL,Resistor,1 kΩ,,");
  expect(lines[1]).toMatch(/^1,1,DZ1,Zener diode,5\.1 V,,https:\/\/www\.vishay\.com\//);
  await expect(status(page)).toHaveText(
    "Exported the bill of materials of “Zener regulator” as zener-regulator-bom.csv: 4 lines, 4 items.",
  );
});

test("BOM groups equal parts on one line; an LED's value is its colour", async ({ page }) => {
  await open(page, ledIndicator());
  const { bytes } = await exportFile(page, "Export bill of materials");
  expect(bytes.toString("utf8").slice(1).split("\r\n")).toEqual([
    "Item,Quantity,Designators,Part,Value,Details,Datasheet",
    "1,1,LED1,LED,red,,",
    "2,1,R1,Resistor,470 Ω,,",
    '3,2,"R2, R3",Resistor,10 kΩ,,',
    "4,1,V1,DC voltage source,9 V,,",
    "",
  ]);
});

test("an empty project explains that there is nothing to export", async ({ page }) => {
  await page.goto("/studio");
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export schematic as SVG" }).click();
  await expect(status(page)).toHaveText(
    "Nothing to export: the schematic has no parts, wires or labels yet.",
  );
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export bill of materials" }).click();
  await expect(status(page)).toHaveText("Nothing to export: the project has no components yet.");
});
