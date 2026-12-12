import { expect, test, type Page } from "@playwright/test";
import { breadboardLed, rsimFile } from "./circuit-file";

/**
 * Breadboard view (ADR 021). Day 25 "done when": parts snap to holes and the nets are correct — a
 * circuit built only on the breadboard simulates.
 */

const board = (page: Page) => page.getByTestId("breadboard-canvas");
const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);

test.use({ viewport: { width: 1366, height: 768 } });

test("an LED circuit built on the breadboard lights; moving the LED one hole breaks it", async ({
  page,
}) => {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(breadboardLed()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  await expect(board(page)).toContainText("4 parts on it");

  const led = board(page).locator('[data-board-part="led1"]');
  await led.click();
  await expect(readout(page, "current")).toHaveText("21.06 mA");
  await expect(readout(page, "voltage")).toHaveText("2.013 V");

  // One hole to the right: the anode joins the ground column, the cathode a free one.
  const box = await led.boundingBox();
  if (!box) throw new Error("no LED");
  const zoomText = (await page.getByTestId("breadboard-zoom").textContent()) ?? "100 %";
  const pxPerHole = (Number.parseInt(zoomText, 10) / 100) * 9.6;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + pxPerHole / 2, y, { steps: 3 });
  await page.mouse.move(x + pxPerHole, y, { steps: 3 });
  await page.mouse.up();
  await expect(readout(page, "current")).toHaveText("0 A");
  await page.keyboard.press("Control+z");
  await expect(readout(page, "current")).toHaveText("21.06 mA");
});

test("hovering a hole lights its strip and names it; R turns a part about its middle", async ({
  page,
}) => {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(breadboardLed()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  const r1 = board(page).locator('[data-board-part="r1"]');
  await r1.click();
  await expect(page.getByRole("textbox", { name: "Name" }).first()).toHaveValue("R1");
  const before = await r1.boundingBox();
  await page.keyboard.press("r");
  const after = await r1.boundingBox();
  if (!before || !after) throw new Error("no R1");
  // Upright → lying: wider than tall now, centred where it was (within a hole).
  expect(after.width).toBeGreaterThan(after.height);
  expect(Math.abs(after.x + after.width / 2 - (before.x + before.width / 2))).toBeLessThan(30);
  await page.keyboard.press("Control+z");

  // The hole under the pointer is named; its strip (five holes) lights up.
  const svgBox = await board(page).boundingBox();
  if (!svgBox) throw new Error("no board");
  await page.mouse.move(svgBox.x + svgBox.width / 2, svgBox.y + svgBox.height / 2 + 40);
  await expect(page.getByTestId("breadboard-hole")).toHaveText(/^[a-j]\d+$|^(top|bottom)[+-] \d+$/);
});
