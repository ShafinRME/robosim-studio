import { expect, test, type Page } from "@playwright/test";
import { pickPart } from "./part-helpers";

/**
 * Interactive parts (ADR 017): on-canvas controls change the circuit live, also while Run plays,
 * without starting it again. Day 21 "done when": turning the pot changes voltages live.
 */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
const statusBar = (page: Page) => page.getByRole("contentinfo", { name: "Status bar" });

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

async function wire(page: Page, points: readonly (readonly [number, number])[]) {
  await canvas(page).focus();
  await page.keyboard.press("w");
  for (const [dx, dy] of points) await canvas(page).click({ position: await at(page, dx, dy) });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

/**
 * V1 (5 V) on the left, `top` lying flat at (0, −2) between V1 + and `right`, `right` upright on
 * the right to ground: the same loop as the RC tests.
 */
async function drawLoop(page: Page, top: string, right: string) {
  await page.goto("/studio");
  await place(page, "DC voltage source", -5, 0);
  await place(page, top, 0, -2);
  await place(page, right, 4, 0, 1);
  await place(page, "Ground", -5, 2);
  await place(page, "Ground", 4, 2);
  await wire(page, [
    [-5, -2],
    [-2, -2],
  ]);
  await wire(page, [
    [2, -2],
    [4, -2],
  ]);
  // Solved (a pot's open wiper is only a warning).
  await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", /success|warning/);
}

/** The slider of a part, focused without moving it (a click on its value text). */
async function focusSlider(page: Page, name: RegExp) {
  const slider = page.getByRole("slider", { name });
  await slider.locator("span").last().click();
  await expect(slider).toBeFocused();
  return slider;
}

function volts(text: string): number {
  const match = /(-?[\d.]+)\s*([mµn]?)V/.exec(text);
  if (!match) throw new Error(`cannot read "${text}"`);
  return Number(match[1]) * { "": 1, m: 1e-3, µ: 1e-6, n: 1e-9 }[match[2] as "" | "m" | "µ" | "n"];
}

/** The status bar's simulated time in seconds ("t 498 ms", "t 1.836 s"). */
const simTime = async (page: Page) => {
  const text = (await page.getByTestId("sim-time").innerText()).replace(/^t /, "");
  const match = /([\d.]+)\s*(ms|µs|s)/.exec(text);
  if (!match) return 0;
  return Number(match[1]) * { s: 1, ms: 1e-3, µs: 1e-6 }[match[2] as "s" | "ms" | "µs"];
};

test.use({ viewport: { width: 1366, height: 768 } });

test("turning the pot changes voltages live, also while Run plays, without a restart", async ({
  page,
}) => {
  test.slow(); // draws a circuit, then runs it
  // V1 + → RV1 End 1, RV1 End 2 → R1 (1 kΩ, upright) → ground.
  await drawLoop(page, "Potentiometer", "Resistor");
  await canvas(page).click({ position: await at(page, 4, 0) }); // select R1
  // 5 V across 10 kΩ + 1 kΩ: R1 has 5/11 V whatever the wiper does (the wiper is open).
  await expect(readout(page, "voltage")).toHaveText("454.5 mV");
  await canvas(page).click({ position: await at(page, 0, -2) }); // select RV1
  // 0.4545 mA through the track; wiper to End 2 is the other half: 5 kΩ → 2.273 V.
  await expect(readout(page, "wiper")).toHaveText("2.273 V");
  const slider = await focusSlider(page, /RV1 wiper position/);
  await expect(slider).toHaveAttribute("aria-valuetext", "50 %");
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await expect(slider).toHaveAttribute("aria-valuetext", "20 %");
  // Wiper 20 % from End 1: 8 kΩ to End 2 → 3.636 V.
  await expect(readout(page, "wiper")).toHaveText("3.636 V");

  await page.getByRole("button", { name: "Run" }).click();
  await expect.poll(() => simTime(page)).toBeGreaterThan(0.3);
  const before = await simTime(page);
  await focusSlider(page, /RV1 wiper position/);
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", "100 %");
  await expect.poll(async () => volts(await readout(page, "wiper").innerText())).toBeLessThan(0.5);
  // Time goes on: the run took the new value instead of starting again.
  expect(await simTime(page)).toBeGreaterThanOrEqual(before);
  await expect(statusBar(page)).not.toContainText("starts again from t = 0");
  await page.getByRole("button", { name: "Stop" }).click();
});

test("a whole slider gesture is one undo step", async ({ page }) => {
  await drawLoop(page, "Potentiometer", "Resistor");
  const slider = await focusSlider(page, /RV1 wiper position/);
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "55 %");
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(
    page.getByRole("menuitem", { name: /Undo Set wiper position of RV1/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await canvas(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(slider).toHaveAttribute("aria-valuetext", "50 %");
});

test("the control chip can be dragged off the wires, undone, and put back", async ({ page }) => {
  await drawLoop(page, "Potentiometer", "Resistor");
  const chip = page.locator("[data-part-control]");
  const grip = page.getByRole("button", { name: /Move the control of RV1/ });
  const before = await chip.boundingBox();
  const g = await grip.boundingBox();
  if (!before || !g) throw new Error("no layout");
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 60, g.y + 90, { steps: 5 });
  await page.mouse.up();
  const after = await chip.boundingBox();
  expect(after?.x).toBeGreaterThan(before.x + 40);
  expect(after?.y).toBeGreaterThan(before.y + 70);
  // The slider still works where it went, and the part did not move or get selected.
  const slider = await focusSlider(page, /RV1 wiper position/);
  await expect(slider).toHaveAttribute("aria-valuetext", "50 %");
  await canvas(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await chip.boundingBox())?.y).toBeCloseTo(before.y, 0);
  await page.keyboard.press("ControlOrMeta+y");
  await expect.poll(async () => (await chip.boundingBox())?.y).toBeCloseTo(after?.y ?? 0, 0);
  await grip.dblclick();
  await expect.poll(async () => (await chip.boundingBox())?.y).toBeCloseTo(before.y, 0);
});

test("a push button conducts only while held, and holding it is never an edit", async ({
  page,
}) => {
  // V1 + → SW1 (push button, NO) → R1 (1 kΩ, upright) → ground.
  await drawLoop(page, "Push button (NO)", "Resistor");
  await canvas(page).click({ position: await at(page, 4, 0) }); // select R1
  await expect
    .poll(async () => volts(await readout(page, "voltage").innerText()))
    .toBeLessThan(0.01);
  const press = page.getByRole("button", { name: /SW1 — hold to press/ });
  const box = await press.boundingBox();
  if (!box) throw new Error("no button");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(press).toHaveAttribute("aria-pressed", "true");
  await expect(readout(page, "voltage")).toHaveText("5 V");
  await page.mouse.up();
  await expect(press).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(async () => volts(await readout(page, "voltage").innerText()))
    .toBeLessThan(0.01);
  // Never an edit: nothing to undo.
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(page.getByRole("menuitem", { name: /SW1/ })).toHaveCount(0);
});

test("light on an LDR follows its datasheet curve", async ({ page }) => {
  // V1 + → R1 (10 kΩ) → LDR1 (upright) → ground; the voltage across the LDR is the output.
  await drawLoop(page, "Resistor", "LDR (light sensor)");
  await canvas(page).click({ position: await at(page, 0, -2) }); // R1
  const resistance = page.getByRole("textbox", { name: "Resistance" });
  await resistance.fill("10k");
  await resistance.press("Enter");
  await canvas(page).click({ position: await at(page, 4, 0) }); // LDR1
  await expect(readout(page, "voltage")).toHaveText("831.7 mV"); // 100 lx → 1.995 kΩ
  const light = await focusSlider(page, /LDR1 light/);
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await expect(light).toHaveAttribute("aria-valuetext", "10 lx");
  await expect(readout(page, "voltage")).toHaveText("2.5 V"); // 10 lx → 10 kΩ
  await expect(readout(page, "resistance")).toHaveText("10 kΩ");
});
