import { expect, test, type Page } from "@playwright/test";
import { opampAmplifier, rsimFile, transistorSwitch } from "./circuit-file";

/**
 * Transistors and op-amps (ADR 018). Day 22 "done when": the transistor switch and op-amp
 * amplifier examples pass. The circuits come in as project files (drawing them is covered by the
 * schematic tests); the values are the ones the owner measured by hand on Day 22.
 */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
const status = (page: Page) => page.getByTestId("dc-status");
const select = (page: Page, id: string) => canvas(page).locator(`[data-part="${id}"]`).click();

async function open(page: Page, file: ReturnType<typeof rsimFile>) {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]); // the studio is ready for files
  await page.getByTestId("import-project-input").setInputFiles(file);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(status(page)).toHaveAttribute("data-state", /success|warning/);
}

async function setField(page: Page, name: string | RegExp, value: string) {
  const field = page.getByRole("textbox", { name });
  await field.fill(value);
  await field.press("Enter");
}

test.use({ viewport: { width: 1366, height: 768 } });

test("transistor switch: the LED gets 9.257 mA; a smaller hFE dims it", async ({ page }) => {
  await open(page, rsimFile(transistorSwitch()));
  await select(page, "q1");
  await expect(readout(page, "current")).toHaveText("9.257 mA");
  await expect(readout(page, "ib")).toHaveText("427.5 µA");
  await expect(readout(page, "vce")).toHaveText("92.63 mV"); // saturated
  await expect(readout(page, "beta")).toHaveText("21.65"); // forced β, far below hFE 200
  await setField(page, "Current gain β (hFE)", "10");
  // β 10 × 0.43 mA = 4.3 mA: no longer saturated, the LED gets less.
  await expect(readout(page, "current")).toHaveText("4.36 mA");
  await expect(readout(page, "vce")).toHaveText("1.796 V");
});

test("op-amp amplifier: gain 11, stops 1.5 V below its supply, follows the input in Run", async ({
  page,
}) => {
  test.slow(); // runs the circuit in time
  await open(page, rsimFile(opampAmplifier()));
  await select(page, "u1");
  await expect(readout(page, "vout")).toHaveText("5.499 V");
  await expect(readout(page, "vd")).toHaveText("55.02 µV");
  await select(page, "v2");
  await setField(page, "Voltage", "1");
  await select(page, "u1");
  await expect(readout(page, "vout")).toHaveText("10.5 V"); // V+ − 1.5 V, not 11 V
  await expect(readout(page, "vd")).toHaveText("45.85 mV");

  await page.getByRole("button", { name: "Run" }).click();
  await expect
    .poll(async () => (await page.getByTestId("sim-time").innerText()).length)
    .toBeGreaterThan(2);
  await expect(readout(page, "vout")).toHaveText("10.5 V");
  await page.getByRole("button", { name: "Stop" }).click();
});
