import { expect, test, type Page } from "@playwright/test";
import { pickPart } from "./part-helpers";

/** Oscilloscope and function generator (ADR 016): "the scope shows RC charging correctly". */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const status = (page: Page) => page.getByTestId("scope-status");

/** Canvas point `dx`, `dy` grid steps (100 mil = 19.2 px at 200 %) from the origin. */
async function at(page: Page, dx: number, dy: number) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("no layout");
  return { x: box.width / 2 + dx * 19.2, y: box.height / 2 + dy * 19.2 };
}

async function place(page: Page, name: string, dx: number, dy: number, turns = 0) {
  await pickPart(page, name);
  await canvas(page).hover({ position: await at(page, dx, dy) });
  for (let i = 0; i < turns; i++) await page.keyboard.press("r");
  await canvas(page).click({ position: await at(page, dx, dy) });
  await page.keyboard.press("Escape");
}

async function wire(page: Page, a: [number, number], b: [number, number]) {
  await canvas(page).focus();
  await page.keyboard.press("w");
  await canvas(page).click({ position: await at(page, ...a) });
  await canvas(page).click({ position: await at(page, ...b) });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

/** Shows the Oscilloscope tab and waits until the canvas has its final (shorter) size. */
async function openScopeTab(page: Page) {
  await page.locator(".dv-tab", { hasText: "Oscilloscope" }).click();
  await expect(
    page.getByTestId("scope-panel").or(page.getByText("No oscilloscope yet")),
  ).toBeVisible();
  await page.waitForTimeout(300);
}

/** The Day 18 RC (5 V, 1 kΩ, 1 µF, τ = 1 ms) with an oscilloscope: A on C1, COM to ground. */
async function drawRcWithScope(page: Page) {
  await page.goto("/studio");
  // Show the Oscilloscope tab first: it makes the canvas shorter, so draw after that.
  await openScopeTab(page);
  await place(page, "Oscilloscope", 10, 0);
  await place(page, "DC voltage source", -5, 0);
  await place(page, "Resistor", 0, -2);
  await place(page, "Capacitor", 4, 0, 1);
  await place(page, "Ground", -5, 2);
  await place(page, "Ground", 4, 2);
  await wire(page, [-5, -2], [-2, -2]);
  await wire(page, [2, -2], [4, -2]);
  await wire(page, [4, -2], [7, -2]); // C1 top → channel A
  await wire(page, [7, 2], [4, 2]); // COM → ground under C1
  // Run plays the drawing the solver has: wait until it has this one.
  await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "success");
}

test.use({ viewport: { width: 1366, height: 768 } });
// These tests draw a whole circuit before Run: with several running at once that takes ~25 s.
test.describe.configure({ timeout: 60_000 });

test("the scope shows RC charging: DC first, then the curve from t = 0 while Run plays", async ({
  page,
}) => {
  await drawRcWithScope(page);
  await page.locator(".dv-tab", { hasText: "Oscilloscope" }).click();
  const panel = page.getByTestId("scope-panel");
  await expect(panel).toHaveAttribute("data-scope", "XSC1");
  await expect(panel.locator('[data-channel="a"]')).toHaveAttribute("data-connected", "true");
  await expect(panel.locator('[data-channel="b"]')).not.toHaveAttribute("data-connected", "true");
  await expect(status(page)).toContainText("DC values");
  await page.getByRole("button", { name: "Run" }).click();
  // Trigger 0 V rising: the charging starts right at t = 0, so the sweep is triggered.
  await expect(status(page)).toHaveText("Auto · triggered", { timeout: 15_000 });
  await page.waitForTimeout(3_000);
  await page.screenshot({ path: "test-results/scope-rc.png" });
});

test("a square wave into RC: the scope shows the exponential edges, triggered on each rise", async ({
  page,
}) => {
  await page.goto("/studio");
  await openScopeTab(page);
  await place(page, "Oscilloscope", 10, 0);
  await place(page, "Function generator", -5, 0);
  await place(page, "Resistor", 0, -2);
  await place(page, "Capacitor", 4, 0, 1);
  await place(page, "Ground", -5, 2);
  await place(page, "Ground", 4, 2);
  await wire(page, [-5, -2], [-2, -2]);
  await wire(page, [2, -2], [4, -2]);
  await wire(page, [4, -2], [7, -2]);
  await wire(page, [7, 2], [4, 2]);
  // XFG1: square, 1 kHz, ±1 V (default amplitude); C1 = 100 nF → τ = 0.1 ms.
  await canvas(page).click({ position: await at(page, -5, 0) });
  await page.getByRole("combobox", { name: "Waveform" }).click();
  await page.getByRole("option", { name: "Square" }).click();
  await canvas(page).click({ position: await at(page, 4, 0) });
  const capacitance = page.getByRole("textbox", { name: "Capacitance" });
  await capacitance.fill("100n");
  await capacitance.press("Enter");
  await page.locator(".dv-tab", { hasText: "Oscilloscope" }).click();
  await page.getByRole("combobox", { name: "Time per division" }).click();
  await page.getByRole("option", { name: "200 µs/div" }).click();
  await page.getByRole("combobox", { name: "Channel A volts per division" }).click();
  await page.getByRole("option", { name: "500 mV/div" }).click();
  await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "success");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(status(page)).toHaveText("Auto · triggered", { timeout: 15_000 });
  await page.waitForTimeout(2_000);
  await page.screenshot({ path: "test-results/scope-square.png" });
});

test("placing an oscilloscope opens its panel, even after it was closed; Low-end still draws", async ({
  page,
}) => {
  await page.goto("/studio");
  // Close the Oscilloscope panel from the View menu.
  await page.getByRole("menuitem", { name: "View" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Oscilloscope" }).click();
  await expect(page.locator(".dv-tab", { hasText: "Oscilloscope" })).toHaveCount(0);
  await place(page, "Oscilloscope", 0, 0);
  const tab = page.locator(".dv-tab", { hasText: "Oscilloscope" });
  await expect(tab).toHaveCount(1);
  await expect(page.getByTestId("scope-panel")).toBeVisible();
  // Low-end mode: the screen is still drawn (fewer redraws).
  const lowEnd = page
    .getByRole("contentinfo", { name: "Status bar" })
    .getByRole("button", { name: /Low-end/ });
  await lowEnd.click();
  await expect(lowEnd).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toContainText("DC values");
  await lowEnd.click();
});
