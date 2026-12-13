import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { powerRail, rsimFile, transistorSwitch } from "./circuit-file";

/** SPICE netlist export (ADR 024 §3): File ▸ Export SPICE netlist writes a standard deck. */

const status = (page: Page) =>
  page.getByRole("contentinfo", { name: "Status bar" }).getByRole("status");

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, file: ReturnType<typeof rsimFile>) {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(file);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
}

async function exportDeck(page: Page) {
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export SPICE netlist" }).click();
  const file = await download;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
}

test("the transistor switch exports as a SPICE deck that names every part", async ({ page }) => {
  await open(page, rsimFile(transistorSwitch()));
  const { name, text } = await exportDeck(page);
  expect(name).toBe("transistor-switch.cir");
  const lines = text.trim().split("\n");
  expect(lines[0]).toBe("Transistor switch");
  expect(text).toMatch(/^V1 \S+ 0 DC 5$/m);
  expect(text).toMatch(/^RB \S+ \S+ 10000$/m);
  expect(text).toMatch(/^Q1 \S+ \S+ 0 Q_Q1$/m);
  expect(text).toContain(".model Q_Q1 NPN(IS=6.734e-15 BF=200 BR=0.7371 VAF=74.03)");
  expect(lines.slice(-2)).toEqual([".op", ".end"]);
  await expect(status(page)).toHaveText(
    "Exported “Transistor switch” as transistor-switch.cir (SPICE netlist).",
  );
});

test("parts with no SPICE equivalent are left out and named", async ({ page }) => {
  await open(page, rsimFile(powerRail()));
  const { text } = await exportDeck(page);
  expect(text).toMatch(/^\* U1 \(regulator\.7805\): behavioural model with no SPICE equivalent/m);
  await expect(status(page)).toContainText("Left out (no SPICE equivalent): U1, U2.");
});
