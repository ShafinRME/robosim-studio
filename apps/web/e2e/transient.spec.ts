import { expect, test, type Page } from "@playwright/test";
import { pickPart } from "./part-helpers";

/** Live DC results (ADR 011): solved in the analysis worker, shown on the schematic. */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const status = (page: Page) => page.getByTestId("dc-status");

/** Canvas point `dx`, `dy` grid steps (100 mil = 19.2 px at 200 %) from the origin. */
async function at(page: Page, dx: number, dy: number) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("no layout");
  return { x: box.width / 2 + dx * 19.2, y: box.height / 2 + dy * 19.2 };
}

/** Run plays the circuit in time (ADR 014): an RC charging, live on the canvas and in the Inspector. */

/** V1 (5 V), R1 (1 kΩ), C1 (1 µF) upright on the right, two grounds: τ = 1 ms. */
async function drawRc(page: Page) {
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
  await place("Capacitor", 4, 0, 1);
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
  await expect(status(page)).toHaveAttribute("data-state", "success");
}

/** The Inspector's time and C1's voltage, read together (they update together). */
async function readC1(page: Page) {
  return page.evaluate(() => {
    const time = document.querySelector('[data-testid="inspector-time"]')?.textContent ?? "";
    const voltage = document.querySelector('[data-readout="voltage"]')?.textContent ?? "";
    return { time, voltage };
  });
}

/** "· t = 1.368 ms" → seconds; "3.727 V" / "661.9 mV" → volts. */
function parse(text: string): number {
  const match = /(-?[\d.]+)\s*([mµn]?)/.exec(text.replace(/^· t = /, ""));
  if (!match) throw new Error(`cannot read "${text}"`);
  const scale = { "": 1, m: 1e-3, µ: 1e-6, n: 1e-9 }[match[2] as "" | "m" | "µ" | "n"];
  return Number(match[1]) * scale;
}

const statusBar = (page: Page) => page.getByRole("contentinfo", { name: "Status bar" });

test.use({ viewport: { width: 1366, height: 768 } });

test("Run plays an RC charging: the values follow 5·(1 − e^(−t/RC)); Stop goes back to DC", async ({
  page,
}) => {
  await drawRc(page);
  await canvas(page).click({ position: await at(page, 4, 0) }); // select C1
  await expect(page.getByTestId("inspector-time")).toHaveText("· live");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(statusBar(page)).toContainText(
    "Circuit simulation from t = 0, 2 ms of circuit time per second.",
  );
  await expect(page.getByTestId("sim-scale")).toHaveText("(2 ms/s)");
  for (let k = 0; k < 4; k++) {
    await page.waitForTimeout(400);
    const { time, voltage } = await readC1(page);
    const t = parse(time);
    const expected = 5 * (1 - Math.exp(-t / 1e-3));
    expect(Math.abs(parse(voltage) - expected), `${time} → ${voltage}`).toBeLessThan(0.005);
  }
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByTestId("inspector-time")).toHaveText("· live");
  await expect(page.locator('[data-readout="voltage"]')).toHaveText("5 V");
});

test("changing the circuit while it runs starts it again from t = 0", async ({ page }) => {
  await drawRc(page);
  await page.getByRole("button", { name: "Run" }).click();
  await expect
    .poll(async () =>
      parse(
        (await page.getByTestId("sim-time").innerText()).replace(/^t /, "").split("(")[0] ?? "",
      ),
    )
    .toBeGreaterThan(1e-3);
  await canvas(page).click({ position: await at(page, 0, -2) }); // R1
  const resistance = page.getByRole("textbox", { name: "Resistance" });
  await resistance.fill("2k");
  await resistance.press("Enter");
  await expect(statusBar(page)).toContainText(
    "Circuit changed: the simulation starts again from t = 0.",
  );
  await expect(page.getByTestId("sim-status")).toContainText("Running");
});

test("a circuit that cannot run says why and does not start", async ({ page }) => {
  await drawRc(page);
  // Delete both grounds: no 0 V reference.
  await canvas(page).click({ position: await at(page, -5, 2.8) });
  await page.keyboard.press("Delete");
  await canvas(page).click({ position: await at(page, 4, 2.8) });
  await page.keyboard.press("Delete");
  await expect(status(page)).toHaveAttribute("data-state", "danger");
  // Let the DC check write its problem first (it waits until the drawing is still).
  await expect(statusBar(page)).toContainText("no ground (GND)", { timeout: 5_000 });
  await page.getByRole("button", { name: "Run" }).click();
  await expect(statusBar(page)).toContainText("The circuit cannot run: The circuit has no ground");
  await expect(page.getByTestId("sim-status")).toContainText("Idle");
});
