import { expect, test, type Page } from "@playwright/test";
import { breadboardLed, breadboardLedWired, rsimFile } from "./circuit-file";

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
  const zoomText = (await page.getByTestId("breadboard-zoom").inputValue()) || "100 %";
  const pxPerHole = (Number.parseInt(zoomText, 10) / 100) * 9.6;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + pxPerHole / 2, y, { steps: 3 });
  await page.mouse.move(x + pxPerHole, y, { steps: 3 });
  await page.mouse.up();
  await expect(readout(page, "current")).toHaveText("0 A");
  await page.keyboard.press("ControlOrMeta+z");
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
  // A mouse click at its centre: Playwright's WebKit hangs "scrolling into view" an SVG group.
  const part = await r1.boundingBox();
  if (!part) throw new Error("no R1");
  await page.mouse.click(part.x + part.width / 2, part.y + part.height / 2);
  await expect(page.getByRole("textbox", { name: "Name" }).first()).toHaveValue("R1");
  const before = await r1.boundingBox();
  await page.keyboard.press("r");
  const after = await r1.boundingBox();
  if (!before || !after) throw new Error("no R1");
  // Upright → lying: wider than tall now, centred where it was (within a hole).
  expect(after.width).toBeGreaterThan(after.height);
  expect(Math.abs(after.x + after.width / 2 - (before.x + before.width / 2))).toBeLessThan(30);
  await page.keyboard.press("ControlOrMeta+z");

  // The hole under the pointer is named; its strip (five holes) lights up.
  const svgBox = await board(page).boundingBox();
  if (!svgBox) throw new Error("no board");
  await page.mouse.move(svgBox.x + svgBox.width / 2, svgBox.y + svgBox.height / 2 + 40);
  await expect(page.getByTestId("breadboard-hole")).toHaveText(/^[a-j]\d+$|^(top|bottom)[+-] \d+$/);
});

/** Screen point of a breadboard position (mils) in the open Breadboard panel. */
async function holePoint(page: Page, x: number, y: number) {
  return page.getByTestId("breadboard-canvas").evaluate(
    (el, [hx, hy]) => {
      const svg = el.querySelector("svg");
      const g = svg?.querySelector("g");
      const m = g?.getScreenCTM();
      if (!m) throw new Error("no board");
      const p = new DOMPoint(hx, hy).matrixTransform(m);
      return { x: p.x, y: p.y };
    },
    [x, y] as const,
  );
}

test("a jumper drawn from a4 to the − rail lights the LED; hovering a hole reads its voltage", async ({
  page,
}) => {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(breadboardLed()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();

  // Delete the black jumper: the LED goes dark.
  const jumper = board(page).locator('[data-jumper="j1"]');
  const mid = await holePoint(page, 500, 250);
  await page.mouse.click(mid.x, mid.y);
  await page.keyboard.press("Delete");
  await expect(jumper).toHaveCount(0);
  await board(page).locator('[data-board-part="led1"]').click();
  await expect(readout(page, "current")).toHaveText("0 A");

  // Draw a blue one from a4 to the top − rail (hole 3).
  await page.getByRole("radio", { name: "blue jumper" }).click();
  const a4 = await holePoint(page, 500, 400);
  const rail = await holePoint(page, 500, 100);
  await page.mouse.move(a4.x, a4.y);
  await page.mouse.down();
  await page.mouse.move((a4.x + rail.x) / 2, (a4.y + rail.y) / 2, { steps: 4 });
  await page.mouse.move(rail.x, rail.y, { steps: 4 });
  await page.mouse.up();
  await expect(board(page).locator("[data-jumper]")).toHaveCount(1);
  await expect(board(page).locator("[data-jumper] line").last()).toHaveAttribute(
    "stroke",
    "#3c6fd1",
  );
  await board(page).locator('[data-board-part="led1"]').click();
  await expect(readout(page, "current")).toHaveText("21.06 mA");

  // The probe: e3 is the LED's anode (2.013 V), a free + rail hole the battery's 8.964 V.
  const e3 = await holePoint(page, 400, 800);
  await page.mouse.move(e3.x, e3.y);
  await expect(page.getByTestId("breadboard-hole")).toHaveText("e3 · 2.013 V");
  const plus = await holePoint(page, 700, 200);
  await page.mouse.move(plus.x, plus.y);
  await expect(page.getByTestId("breadboard-hole")).toHaveText("top+ 5 · 8.964 V");

  // Undo takes the jumper away again.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(board(page).locator("[data-jumper]")).toHaveCount(0);
});

/** Opens a project file and returns the tab bar. */
async function openFile(page: Page, file: ReturnType<typeof rsimFile>) {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(file);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
}

/** Clicks the middle of the first ratsnest line in a layer. */
async function clickFirstLine(page: Page, layer: string) {
  const box = await page.locator(`[data-testid="${layer}"] line`).first().boundingBox();
  if (!box) throw new Error(`no line in ${layer}`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("view sync: a circuit built on the breadboard shows its connections on the schematic; a click draws each wire", async ({
  page,
}) => {
  await openFile(page, rsimFile(breadboardLed()));
  const lines = page.locator('[data-testid="schematic-ratsnest"] line');
  // Battery + to R1, R1 to the LED, and the ground net (battery −, LED cathode, ground): 4 lines.
  await expect(lines).toHaveCount(4);
  await expect(page.getByTestId("studio-canvas")).toContainText("4 only on the breadboard");
  for (let left = 4; left > 0; left--) {
    await clickFirstLine(page, "schematic-ratsnest");
    await expect(lines).toHaveCount(left - 1);
  }
  await expect(page.getByTestId("studio-canvas")).not.toContainText("only on the breadboard");
  // The circuit is the same one: the LED still carries 21.06 mA.
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  await expect(page.getByTestId("breadboard-sync")).toHaveText("Matches the schematic");
  await board(page).locator('[data-board-part="led1"]').click();
  await expect(readout(page, "current")).toHaveText("21.06 mA");
});

test("view sync: a schematic wire not yet on the breadboard is one to build; a click adds the jumper", async ({
  page,
}) => {
  await openFile(page, rsimFile(breadboardLedWired()));
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  const sync = page.getByTestId("breadboard-sync");
  await expect(sync).toContainText("1 to build");
  await expect(page.locator('[data-testid="breadboard-ratsnest"] line')).toHaveCount(1);
  await clickFirstLine(page, "breadboard-ratsnest");
  await expect(sync).toHaveText("Matches the schematic");
  await expect(page.locator('[data-testid="breadboard-ratsnest"]')).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Jumper added" }).first()).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(sync).toContainText("1 to build");
});

test("cross-probing: a selected jumper lights its net in the schematic; Shift+Delete takes a part off the board only", async ({
  page,
}) => {
  await openFile(page, rsimFile(breadboardLed()));
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  // Built on the board only: the board does not claim to match the empty schematic.
  await expect(page.getByTestId("breadboard-sync")).toContainText("4 not in the schematic yet");
  // The black jumper a4 → − rail is on the ground net: battery −, LED cathode, the ground symbol.
  const jumper = board(page).locator('[data-jumper="j1"]');
  const box = await jumper.boundingBox();
  if (!box) throw new Error("no jumper");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const onBoard = page.getByTestId("breadboard-net-highlight");
  await expect(onBoard).toHaveAttribute("data-net", "GND");
  await expect(onBoard).toHaveAttribute("data-pins", "3");
  await expect(board(page)).toContainText("net GND");
  await page.getByRole("tab", { name: "Canvas", exact: true }).click();
  const inSchematic = page.getByTestId("schematic-net-highlight");
  await expect(inSchematic).toHaveAttribute("data-net", "GND");
  await expect(inSchematic).toHaveAttribute("data-pins", "3");
  await expect(page.getByTestId("studio-canvas")).toContainText("net GND");

  // Shift+Delete on the board: LED1 leaves the board, not the project.
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  await board(page).locator('[data-board-part="led1"]').click();
  await page.keyboard.press("Shift+Delete");
  await expect(board(page)).toContainText("3 parts on it");
  await expect(board(page).getByRole("button", { name: "LED1" })).toBeVisible();
  await page.getByRole("tab", { name: "Canvas", exact: true }).click();
  await expect(page.getByTestId("studio-canvas")).toContainText("4 parts");
});

/** Opens an example and puts one of its parts from the tray on the board, near its middle. */
async function placeFromTray(page: Page, example: string, id: string, name: string) {
  await page.goto(`/studio#example=${example}`);
  await expect(page.getByTestId("studio-canvas").locator(`[data-part="${id}"]`)).toBeVisible();
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  await page.getByTitle(`Place ${name} on the breadboard`).click();
  const box = await board(page).boundingBox();
  if (!box) throw new Error("no board");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 60);
  const part = board(page).locator(`[data-board-part="${id}"]`);
  await expect(part).toHaveCount(1);
  return part;
}

test("while a circuit runs the breadboard shows it live: a blinking LED (Day 42)", async ({
  page,
}) => {
  const led = await placeFromTray(page, "arduino-blink", "led1", "LED1");
  const glow = led.locator('circle[fill^="url(#bb-glow"]');
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(glow).toHaveCount(1, { timeout: 20_000 });
  await expect(glow).toHaveCount(0, { timeout: 20_000 });
  await expect(glow).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("an OLED on the breadboard shows its picture (Day 42)", async ({ page }) => {
  const picture = (await placeFromTray(page, "arduino-oled", "ds1", "DS1")).locator("[data-oled]");
  await expect(picture).toHaveCount(0);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(picture).toHaveAttribute("data-oled", "on", { timeout: 20_000 });
  await expect(picture.locator("path").first()).toHaveAttribute("d", /^M10 8h1v1/);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("a servo's arm turns on the breadboard (Day 43)", async ({ page }) => {
  const horn = (await placeFromTray(page, "arduino-servo", "m1", "M1")).locator(
    "[data-servo-horn]",
  );
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(horn).toHaveAttribute("data-servo-horn", /^4[45]\./, { timeout: 20_000 });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("a text display on the breadboard shows its lines (Day 43)", async ({ page }) => {
  const glass = (await placeFromTray(page, "arduino-lcd", "ds1", "DS1")).locator("[data-lcd-text]");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(glass).toHaveAttribute("data-lcd-text", /^Hello, RoboSim!\nSeconds: \d/, {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});
