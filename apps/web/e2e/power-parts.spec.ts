import { expect, test, type Page } from "@playwright/test";
import { fusedRail, powerRail, rsimFile } from "./circuit-file";

/**
 * Power parts (ADR 020). Day 24 "done when": the 3.3 V rail example works — a 9 V battery, a 7805
 * and an AMS1117-3.3 feeding 50 mA. The circuit comes in as a project file.
 */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
const status = (page: Page) => page.getByTestId("dc-status");
const select = (page: Page, id: string) => canvas(page).locator(`[data-part="${id}"]`).click();

test.use({ viewport: { width: 1366, height: 768 } });

test("3.3 V rail: 5 V and 3.3 V from a 9 V battery; too low a battery puts the 7805 in dropout", async ({
  page,
}) => {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(powerRail()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(status(page)).toHaveAttribute("data-state", "success");

  await select(page, "u1");
  await expect(readout(page, "vout")).toHaveText("4.999 V");
  await expect(readout(page, "ground")).toHaveText("5 mA");
  await select(page, "u2");
  await expect(readout(page, "vout")).toHaveText("3.299 V");
  await expect(readout(page, "current")).toHaveText("49.99 mA");
  await select(page, "bt1");
  // 60 mA (load + two ground currents) through 1.7 Ω: 9 V − 0.102 V.
  await expect(readout(page, "voltage")).toHaveText("8.898 V");

  const field = page.getByRole("textbox", { name: "Voltage (no load)" });
  await field.fill("6");
  await field.press("Enter");
  await expect(status(page)).toHaveAttribute("data-state", "warning");
  await expect(
    page.getByText(/U1 cannot hold 5 V: IN is 5\.9\d* V, it needs at least 7 V\./).first(),
  ).toBeVisible();
});

test("fused rail: shorting the 5 V rail in Run blows the fuse, and it stays open", async ({
  page,
  browserName,
}) => {
  // Two regulators run at about 0.04 × real time on a laptop (open issue): the fuse blows at
  // t ≈ 140 ms, a few seconds of real time here and several times that on a slow CI runner.
  // Firefox runs this solver about half as fast (Day 31), and WebKit took longer than 75 s on a slow
  // runner (Day 47): twice the time for both until the solver work.
  const blowWithin = browserName === "chromium" ? 75_000 : 150_000;
  test.setTimeout(blowWithin + 45_000);
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(fusedRail()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(status(page)).toHaveAttribute("data-state", "success");
  await select(page, "f1");
  await expect(readout(page, "current")).toHaveText("59.99 mA");

  await page.getByRole("button", { name: "Run" }).click();
  await page.getByRole("switch", { name: "SW1 open" }).click();
  await expect(page.getByText(/F1 blew at about t = /).first()).toBeVisible({
    timeout: blowWithin,
  });
  await expect(readout(page, "blown")).toHaveText("1");
  // Opening the switch again does not mend it.
  await page.getByRole("switch", { name: "SW1 closed" }).click();
  await page.waitForTimeout(500);
  await expect(readout(page, "blown")).toHaveText("1");
});
