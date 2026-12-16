import { expect, test, type Page } from "@playwright/test";
import { pickPart } from "./part-helpers";

/** Live DC results (ADR 011): solved in the analysis worker, shown on the schematic. */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const status = (page: Page) => page.getByTestId("dc-status");
/** The voltage tag whose text is exactly `text` ("5 V" must not match "2.5 V"). */
const tag = (page: Page, text: string) =>
  canvas(page)
    .locator("[data-net-voltage]")
    .filter({ has: page.getByText(text, { exact: true }) });

/** Canvas point `dx`, `dy` grid steps (100 mil = 19.2 px at 200 %) from the origin. */
async function at(page: Page, dx: number, dy: number) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("no layout");
  return { x: box.width / 2 + dx * 19.2, y: box.height / 2 + dy * 19.2 };
}

/** LEDs and diodes in the studio (ADR 013): live values, glow from current, burn-out warning. */

/** V1 (5 V), R1, LED1 upright (anode up) and two grounds, wired like the DC divider test. */
async function drawLedCircuit(page: Page) {
  await page.goto("/studio");
  const place = async (name: string, dx: number, dy: number, turns = 0) => {
    await pickPart(page, name);
    await canvas(page).hover({ position: await at(page, dx, dy) });
    for (let i = 0; i < turns; i++) await page.keyboard.press("r");
    await canvas(page).click({ position: await at(page, dx, dy) });
    await page.keyboard.press("Escape");
  };
  await place("DC voltage source", -5, 0);
  await place("Resistor", 0, -2);
  await place("LED", 4, 0, 1);
  await place("Ground", -5, 2);
  await place("Ground", 4, 2);
  await canvas(page).focus();
  await page.keyboard.press("w");
  for (const [dx, dy] of [
    [-5, -2],
    [-2, -2],
    [2, -2],
    [4, -2],
  ] as const) {
    await canvas(page).click({ position: await at(page, dx, dy) });
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

async function setResistance(page: Page, value: string) {
  await canvas(page).click({ position: await at(page, 0, -2) });
  const resistance = page.getByRole("textbox", { name: "Resistance" });
  await resistance.fill(value);
  await resistance.press("Enter");
}

test.use({ viewport: { width: 1366, height: 768 } });

test("a red LED with 220 Ω on 5 V: 13.99 mA, 70 % brightness, and it glows", async ({ page }) => {
  await drawLedCircuit(page);
  await setResistance(page, "220");
  await expect(status(page)).toHaveAttribute("data-state", "success");
  await expect(tag(page, "1.92 V")).toHaveCount(1);
  const glow = canvas(page).locator('[data-led-glow="red"]');
  await expect(glow).toHaveCount(1);
  await expect(glow).toHaveAttribute("data-level", "0.700");
  await canvas(page).click({ position: await at(page, 4, 0) });
  await expect(page.locator('[data-readout="current"]')).toHaveText("13.99 mA");
  await expect(page.locator('[data-readout="brightness"]')).toHaveText("69.97 %");
});

test("too small a resistor: the burn-out warning, an overdriven glow; colours by name", async ({
  page,
}) => {
  await drawLedCircuit(page);
  await setResistance(page, "47");
  await expect(status(page)).toHaveAttribute("data-state", "warning");
  await status(page).click();
  await expect(page.getByRole("list", { name: "Circuit problems" })).toContainText(
    "LED1 is beyond its rating: 55.2 mA of 30 mA.",
  );
  await page.keyboard.press("Escape");
  await expect(canvas(page).locator('[data-led-glow="red"]')).toHaveAttribute(
    "data-level",
    "2.761",
  );
  // Colours are listed by name; a blue LED needs more voltage, so it is dimmer.
  await setResistance(page, "220");
  await canvas(page).click({ position: await at(page, 4, 0) });
  await page.getByRole("combobox", { name: "Colour" }).click();
  await expect(page.getByRole("option")).toHaveText([
    "Red",
    "Orange",
    "Yellow",
    "Green",
    "Blue",
    "White",
  ]);
  await page.getByRole("option", { name: "Blue" }).click();
  await expect(page.locator('[data-readout="current"]')).toHaveText("8.878 mA");
  await expect(canvas(page).locator('[data-led-glow="blue"]')).toHaveAttribute(
    "data-level",
    "0.444",
  );
});

test("an LED with no supply stays dark; View → Show DC results hides the glow", async ({
  page,
}) => {
  await drawLedCircuit(page);
  await setResistance(page, "220");
  await expect(canvas(page).locator("[data-led-glow]")).toHaveCount(1);
  // Delete V1: no supply, nothing lights.
  await canvas(page).click({ position: await at(page, -5, 0) });
  await page.keyboard.press("Delete");
  await expect(canvas(page).locator("[data-led-glow]")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(canvas(page).locator("[data-led-glow]")).toHaveCount(1);
  await page.getByRole("menuitem", { name: "View" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Show DC results/ }).click();
  await expect(canvas(page).locator("[data-led-glow]")).toHaveCount(0);
});
