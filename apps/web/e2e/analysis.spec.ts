import { expect, test, type Page } from "@playwright/test";
import { rcFilter, rsimFile, zenerRegulator } from "./circuit-file";

/** The Analysis panel (ADR 024 §5): DC sweep and AC · Bode, solved by our engine in the worker. */

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, file: ReturnType<typeof rsimFile>) {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(file);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Analysis" }).click();
  return page.getByTestId("analysis-panel");
}

test("AC · Bode of an RC low-pass shows its −3 dB corner at 1/(2πRC)", async ({ page }) => {
  const panel = await open(page, rsimFile(rcFilter()));
  await panel.getByRole("radio", { name: "AC · Bode" }).click();
  await panel.getByRole("button", { name: "Run" }).click();
  const summary = panel.getByTestId("analysis-summary");
  await expect(summary).toContainText("AC from V1: 10 Hz → 100 kHz, 81 points.");
  await expect(summary).toContainText("N_C1_1: peak 0.00 dB at 10 Hz; −3 dB at 1.59 kHz.");
  await expect(panel.getByTestId("bode-gain").locator("canvas")).toBeVisible();
  await expect(panel.getByTestId("bode-phase").locator("canvas")).toBeVisible();

  // The plot follows the drawing: a 10× larger capacitor moves the corner 10× lower.
  await page.getByRole("tab", { name: "Canvas" }).click();
  await page.getByTestId("studio-canvas").locator(`[data-part="c1"]`).click();
  const field = page.getByRole("textbox", { name: "Capacitance" });
  await field.fill("1u");
  await field.press("Enter");
  await page.getByRole("tab", { name: "Analysis" }).click();
  // (−3 dB from the peak in range, already −0.02 dB at 10 Hz: 160 Hz, not 159.)
  await expect(summary).toContainText("−3 dB at 160 Hz.");
});

test("DC sweep of a Zener regulator: the output stops rising at about 5.1 V", async ({ page }) => {
  const panel = await open(page, rsimFile(zenerRegulator()));
  await expect(panel.getByRole("radio", { name: "DC sweep" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await panel.getByRole("textbox", { name: "Stop" }).fill("15");
  await panel.getByRole("textbox", { name: "Points" }).fill("31");
  await panel.getByRole("button", { name: "Run" }).click();
  await expect(panel.getByTestId("analysis-summary")).toHaveText(
    "DC sweep of V1: 0 V → 15 V, 31 points.",
  );
  await expect(panel.getByTestId("sweep-chart").locator("canvas")).toBeVisible();
  // The readout names every net, with its value at the last step (15 V in, clamped near 5.1 V).
  const readout = panel.getByTestId("analysis-readout");
  await expect(readout).toContainText("V1 =15 V");
  await expect(readout).toContainText(/N_DZ1_k5\.\d+ V/);
  await expect(readout).toContainText("N_R1_115 V");
});

test("a wrong field is explained, nothing is run", async ({ page }) => {
  const panel = await open(page, rsimFile(rcFilter()));
  await panel.getByRole("textbox", { name: "Points" }).fill("1");
  await panel.getByRole("button", { name: "Run" }).click();
  await expect(panel.getByTestId("analysis-summary")).toHaveText(
    "Points must be a whole number from 2 to 1001.",
  );
});
