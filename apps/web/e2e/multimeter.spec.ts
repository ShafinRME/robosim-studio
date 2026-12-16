import { expect, test, type Page } from "@playwright/test";
import { pickPart } from "./part-helpers";

/** The multimeter (ADR 015): V, A and Ω on the schematic, live, with wrong use explained. */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const status = (page: Page) => page.getByTestId("dc-status");
const display = (page: Page) => canvas(page).getByTestId("meter-display");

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

/** One wire through grid points. */
async function wire(page: Page, points: readonly (readonly [number, number])[]) {
  await canvas(page).focus();
  await page.keyboard.press("w");
  for (const [dx, dy] of points) {
    await canvas(page).click({ position: await at(page, dx, dy) });
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

async function setMode(page: Page, mode: "Voltage (V)" | "Current (A)" | "Resistance (Ω)") {
  // The meter's symbol is at (0, 4): click its circle.
  await canvas(page).click({ position: await at(page, 0, 4) });
  await page.getByRole("combobox", { name: "Mode" }).click();
  await page.getByRole("option", { name: mode }).click();
}

test.use({ viewport: { width: 1366, height: 768 } });

test("Ω: a 1 kΩ resistor and a meter, no ground needed; the reading follows the value", async ({
  page,
}) => {
  await page.goto("/studio");
  await place(page, "Resistor", 0, 0);
  await place(page, "Multimeter", 0, 4);
  await wire(page, [
    [-2, 0],
    [-2, 4],
  ]);
  await wire(page, [
    [2, 0],
    [2, 4],
  ]);
  await setMode(page, "Resistance (Ω)");
  await expect(display(page)).toHaveAttribute("data-mode", "resistance");
  await expect(display(page)).toHaveAttribute("data-reading", "1.000 kΩ");
  await expect(status(page)).toHaveAttribute("data-state", "success");
  // Change the resistor: the meter follows.
  await canvas(page).click({ position: await at(page, 0, 0) });
  const resistance = page.getByRole("textbox", { name: "Resistance" });
  await resistance.fill("4k7");
  await resistance.press("Enter");
  await expect(display(page)).toHaveAttribute("data-reading", "4.700 kΩ");
});

test("V across a resistor in a powered circuit; A across it is a short with a fuse warning", async ({
  page,
}) => {
  await page.goto("/studio");
  // V1 (5 V) at (-6, 2), R1 = 1 kΩ at (0, 0), meter at (0, 4) across R1, ground at (-6, 6).
  await place(page, "DC voltage source", -6, 2);
  await place(page, "Resistor", 0, 0);
  await place(page, "Multimeter", 0, 4);
  await place(page, "Ground", -6, 6);
  await wire(page, [
    [-6, 0],
    [-2, 0],
  ]);
  await wire(page, [
    [-2, 0],
    [-2, 4],
  ]);
  await wire(page, [
    [2, 0],
    [2, 4],
  ]);
  await wire(page, [
    [-6, 4],
    [-6, 6],
  ]);
  await wire(page, [
    [2, 4],
    [2, 6],
    [-6, 6],
  ]);
  await expect(display(page)).toHaveAttribute("data-mode", "voltage");
  await expect(display(page)).toHaveAttribute("data-reading", "5.000 V");
  await setMode(page, "Current (A)");
  await expect(display(page)).toHaveAttribute("data-reading", "OL A");
  await expect(status(page)).toHaveAttribute("data-state", "warning");
  await status(page).click();
  await expect(page.getByRole("list", { name: "Circuit problems" })).toContainText(
    "XMM1 is set to Current (A) but is connected across a voltage: 5 kA would flow and blow its fuse.",
  );
  await status(page).click(); // close the list
  // Ω with the supply still connected: the reading is wrong, and the meter says so.
  await setMode(page, "Resistance (Ω)");
  await status(page).click();
  await expect(page.getByRole("list", { name: "Circuit problems" })).toContainText(
    "XMM1 is measuring resistance in a circuit with power (V1), so its reading is wrong.",
  );
});

test("V across a charging capacitor: the meter follows the circuit while Run plays", async ({
  page,
}) => {
  // V1 (5 V), R1 (1 kΩ), C1 (1 µF) upright on the right, two grounds: τ = 1 ms. Meter upright
  // three steps right of C1: red probe on C1's top, COM to C1's ground.
  await page.goto("/studio");
  await place(page, "DC voltage source", -5, 0);
  await place(page, "Resistor", 0, -2);
  await place(page, "Capacitor", 4, 0, 1);
  await place(page, "Ground", -5, 2);
  await place(page, "Ground", 4, 2);
  await place(page, "Multimeter", 7, 0, 1);
  await wire(page, [
    [-5, -2],
    [-2, -2],
  ]);
  await wire(page, [
    [2, -2],
    [4, -2],
  ]);
  // A click on a pin ends a wire: the meter gets its own.
  await wire(page, [
    [4, -2],
    [7, -2],
  ]);
  await wire(page, [
    [7, 2],
    [4, 2],
  ]);
  // Settled (DC): the capacitor is full.
  await expect(display(page)).toHaveAttribute("data-reading", "5.000 V");
  await page.getByRole("button", { name: "Run" }).click();
  // From t = 0 the reading climbs from 0 V towards 5 V (2 ms of circuit time per second).
  const volts = async () => {
    const text = (await display(page).getAttribute("data-reading")) ?? "";
    const [digits = "", unit = ""] = text.split(" ");
    return Number(digits) * (unit === "mV" ? 1e-3 : 1);
  };
  await expect.poll(volts, { timeout: 5_000 }).toBeLessThan(4.5);
  const first = await volts();
  await expect.poll(volts, { timeout: 5_000 }).toBeGreaterThan(first + 0.5);
  await expect(display(page)).toHaveAttribute("data-reading", "5.000 V", { timeout: 15_000 });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(display(page)).toHaveAttribute("data-reading", "5.000 V");
});
