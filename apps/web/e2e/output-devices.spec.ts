import { expect, test, type Page } from "@playwright/test";
import {
  buzzerBeep,
  motorDrive,
  relaySwitch,
  rgbMagenta,
  rsimFile,
  sevenSegmentDigit,
} from "./circuit-file";

/**
 * Output devices (ADR 019). Day 23 "done when": the motor's speed follows its voltage. Expected
 * values from the motor equations with the default datasheet (6 V, 9000 rpm, 70 mA, 1.5 A).
 */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
const status = (page: Page) => page.getByTestId("dc-status");
// The part's hit area (its group also holds the speed tag, which takes no clicks).
const select = (page: Page, id: string) =>
  canvas(page).locator(`[data-part="${id}"] > rect`).first().click({ force: true }); // the symbol on top is the same part

async function open(page: Page, file: ReturnType<typeof rsimFile>) {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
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

test("a DC motor's speed follows its voltage; a load slows it (Day 23)", async ({ page }) => {
  await open(page, rsimFile(motorDrive()));
  const tag = page.getByTestId("motor-speed-m1");
  await expect(tag).toHaveText("9000 rpm");
  await expect(canvas(page).locator("[data-turning]")).toHaveCount(1);
  await select(page, "m1");
  await expect(readout(page, "speed")).toHaveText("9000 rpm");
  await expect(readout(page, "current")).toHaveText("70 mA");
  await expect(readout(page, "backEmf")).toHaveText("5.72 V");

  await select(page, "v1");
  await setField(page, "Voltage", "3");
  await expect(tag).toHaveText("4392 rpm");
  await setField(page, "Voltage", "12");
  await expect(tag).toHaveText("18220 rpm");
  await setField(page, "Voltage", "0.1");
  await expect(tag).toHaveText("0 rpm"); // below its 0.14 V starting voltage
  await expect(canvas(page).locator("[data-turning]")).toHaveCount(0);
  await setField(page, "Voltage", "-6");
  await expect(tag).toHaveText("-9000 rpm"); // reversed

  await setField(page, "Voltage", "6");
  await select(page, "m1");
  await setField(page, "Shaft load", "50");
  await expect(readout(page, "loadTorque")).toHaveText("4.552 mN·m"); // half the stall torque
  await expect(tag).toHaveText("4392 rpm");
  await expect(readout(page, "current")).toHaveText("802.1 mA");
  await setField(page, "Shaft load", "100");
  await expect(tag).toHaveText("0 rpm"); // stalled at its rated voltage
  await expect(readout(page, "current")).toHaveText("1.5 A");
});

test("in Run a motor starts from rest and speeds up to 9000 rpm", async ({ page }) => {
  test.slow(); // runs the circuit in time
  await open(page, rsimFile(motorDrive()));
  await page.getByRole("button", { name: "Run" }).click();
  await expect
    .poll(async () => (await page.getByTestId("sim-time").innerText()).length)
    .toBeGreaterThan(2);
  await expect(page.getByTestId("motor-speed-m1")).toHaveText(/^(8\d{3}|9000) rpm$/, {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Stop" }).click();
});

test("an active buzzer sounds at 5 V and is silent below 3 V", async ({ page }) => {
  await open(page, rsimFile(buzzerBeep()));
  const waves = canvas(page).locator("[data-buzzer-sound]");
  await expect(waves).toHaveAttribute("data-buzzer-sound", "1.000");
  await select(page, "bz1");
  await expect(readout(page, "sound")).toHaveText("100 %");
  await expect(readout(page, "current")).toHaveText("30 mA");
  await select(page, "v1");
  await setField(page, "Voltage", "2");
  await expect(waves).toHaveCount(0);
  await setField(page, "Voltage", "9");
  await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "warning");
});

test("a relay moves COM from NC (red) to NO (green) when its coil is switched on", async ({
  page,
}) => {
  await open(page, rsimFile(relaySwitch()));
  const glow = (color: string) => canvas(page).locator(`[data-led-glow="${color}"]`);
  await expect(glow("red")).toHaveCount(1);
  await expect(glow("green")).toHaveCount(0);
  await select(page, "sw1");
  await page.getByRole("switch", { name: "Closed", exact: true }).click();
  await expect(glow("green")).toHaveCount(1);
  await expect(glow("red")).toHaveCount(0);
  await select(page, "k1");
  await expect(readout(page, "energised")).toHaveText("1");
  await expect(readout(page, "coilCurrent")).toHaveText("71.43 mA");
});

test("a 7-segment display lights the driven segments (Day 23)", async ({ page }) => {
  await open(page, rsimFile(sevenSegmentDigit()));
  const lit = canvas(page).locator("[data-segments]");
  await expect(lit).toHaveAttribute("data-segments", "a,b,c");
  await page.screenshot({ path: "test-results/seven-segment.png" });
  await select(page, "ds1");
  await expect(readout(page, "seg.a")).toHaveText("69.97 %");
  await expect(readout(page, "seg.d")).toHaveText("0 %");
});

test("an RGB LED mixes its colours (Day 23)", async ({ page }) => {
  await open(page, rsimFile(rgbMagenta()));
  const light = canvas(page).locator("[data-rgb-color]");
  await expect(light).toHaveAttribute("data-rgb-color", /^#ff00[0-9a-f]{2}$/);
  await page.screenshot({ path: "test-results/rgb-led.png" });
  await select(page, "led1");
  await expect(readout(page, "green")).toHaveText("0 %");
});
