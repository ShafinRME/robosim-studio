import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import { ledIndicator, rsimFile, zenerRegulator } from "./circuit-file";

/** Schematic image and BOM export (ADR 025): File ▸ Export schematic image… (window), BOM CSV. */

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

async function saved(download: Promise<Download>) {
  const file = await download;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

async function exportFile(page: Page, item: string) {
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: item }).click();
  return saved(download);
}

/** File ▸ Export schematic image…, pick the choices (group → option), then Export. */
async function exportImage(page: Page, choices: Record<string, string>) {
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export schematic image…" }).click();
  const dialog = page.getByRole("dialog", { name: "Export schematic image" });
  for (const [group, option] of Object.entries(choices)) {
    await dialog
      .getByRole("radiogroup", { name: group })
      .getByRole("radio", { name: option })
      .click();
  }
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /^Export (SVG|PNG)$/ }).click();
  await expect(dialog).toBeHidden();
  return saved(download);
}

test("the schematic exports as a standalone SVG that a browser can show", async ({ page }) => {
  await open(page);
  const { name, bytes } = await exportImage(page, { Format: "SVG" });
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
  const { name, bytes } = await exportImage(page, { Format: "PNG" });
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
  await page.getByRole("menuitem", { name: "Export schematic image…" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(status(page)).toHaveText(
    "Nothing to export: the schematic has no parts, wires or labels yet.",
  );
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export bill of materials" }).click();
  await expect(status(page)).toHaveText("Nothing to export: the project has no components yet.");
});

test("the export window: live preview, choices change the file and are remembered", async ({
  page,
}) => {
  test.setTimeout(90_000); // three visits to the window: about 16 s in WebKit on a fast PC
  await open(page, ledIndicator());
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export schematic image…" }).click();
  const dialog = page.getByRole("dialog", { name: "Export schematic image" });
  // Defaults: SVG, light, solid, symbols as on the canvas (IEC); the resolution is for PNG only.
  for (const name of ["SVG", "Light", "Solid", "As canvas (IEC)", "300 dpi"]) {
    await expect(dialog.getByRole("radio", { name })).toBeChecked();
  }
  await expect(dialog.getByRole("radio", { name: "600 dpi" })).toBeDisabled();
  await expect(
    dialog.getByRole("img", { name: "Preview of led-indicator-day-29.svg" }),
  ).toBeVisible();
  await expect(dialog.getByTestId("export-size")).toHaveText("77.6 × 55.2 mm");
  await dialog.getByRole("radio", { name: "PNG" }).click();
  await expect(dialog.getByTestId("export-size")).toHaveText("917 × 653 px · 300 dpi");
  await dialog.getByRole("radio", { name: "600 dpi" }).click();
  await expect(dialog.getByTestId("export-size")).toHaveText("1833 × 1305 px · 600 dpi");
  // Escape closes without a file.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Dark, transparent, ANSI at 600 dpi: an RGBA PNG twice the 300 dpi size.
  const png = await exportImage(page, {
    Format: "PNG",
    Theme: "Dark",
    Background: "Transparent",
    Symbols: "ANSI",
    "PNG resolution": "600 dpi",
  });
  expect(png.name).toBe("led-indicator-day-29.png");
  expect([png.bytes.readUInt32BE(16), png.bytes.readUInt32BE(20)]).toEqual([1833, 1305]);
  expect(png.bytes[25]).toBe(6); // colour type 6: RGBA
  await expect(status(page)).toHaveText(
    "Exported the schematic of “LED indicator (Day 29)” as led-indicator-day-29.png, 1833 × 1305 px.",
  );

  // The window reopens with those choices; the SVG keeps the dark theme and no background.
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export schematic image…" }).click();
  for (const name of ["PNG", "Dark", "Transparent", "ANSI", "600 dpi"]) {
    await expect(dialog.getByRole("radio", { name })).toBeChecked();
  }
  await page.keyboard.press("Escape");
  const svg = (await exportImage(page, { Format: "SVG" })).bytes.toString("utf8");
  expect(svg).toContain('stroke="#d8e2ea"');
  expect(svg).not.toContain('fill="#10151c"');
  expect(svg).not.toContain('fill="#ffffff"');
});
