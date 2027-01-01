import { expect, test, type Page } from "@playwright/test";
import { esp32Circuit, rsimFile } from "./circuit-file";

/** The ESP32 board in the studio (ADR 045, Day 53): its built-in programs drive a circuit at 3.3 V. */

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, program: "esp-blink" | "esp-button") {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(esp32Circuit(program)));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
}

const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
/** Looks at every frame: an LED that blinks once a second could hide from a look once a second. */
const shows = (page: Page, key: string, text: string) =>
  page.waitForFunction(
    ([k, t]) => document.querySelector(`[data-readout="${k}"]`)?.textContent === t,
    [key, text] as const,
    { timeout: 20_000 },
  );

test("an ESP32 blinks an LED on GPIO 4 and its own", async ({ page }) => {
  await open(page, "esp-blink");
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText(
    "Blink, LED and GPIO 4 (built-in)",
  );
  await page.getByRole("button", { name: "Run" }).click();
  // 3.3 V behind the pin's 30 Ω, a red LED and 220 Ω.
  await shows(page, "v_IO4", "3.119 V");
  await page.waitForSelector('[data-testid="board-led-a1"]', { state: "attached" });
  await shows(page, "v_IO4", "0 V");
  await page.waitForSelector('[data-testid="board-led-a1"]', { state: "detached" });
  await shows(page, "v_IO4", "3.119 V");
  await page.keyboard.press("Alt+l");
  await expect(page.getByTestId("logic-row-IO4")).toBeVisible();
  await expect(page.getByTestId("logic-row-IO23")).toHaveCount(0);
});

test("a button on GPIO 13 lights the LED on GPIO 4 while it is held", async ({ page }) => {
  await open(page, "esp-button");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(readout(page, "v_IO13")).toHaveText("3.3 V", { timeout: 30_000 });
  await expect(readout(page, "v_IO4")).toHaveText("0 V");
  await page.getByRole("button", { name: /SW1 — hold to press/ }).hover();
  await page.mouse.down();
  await expect(readout(page, "v_IO4")).toHaveText("3.119 V", { timeout: 20_000 });
  await page.mouse.up();
  await expect(readout(page, "v_IO4")).toHaveText("0 V", { timeout: 20_000 });
});
