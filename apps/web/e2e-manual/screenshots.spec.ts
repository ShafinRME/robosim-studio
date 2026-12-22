import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { pickPart } from "../e2e/part-helpers";
import { rsimFile, sixtyPartCircuit } from "../e2e/circuit-file";

const OUT = path.resolve(__dirname, "../../../docs/manual/images");
const shot = (name: string) => path.join(OUT, `${name}.png`);

async function setTheme(page: Page, theme: "dark" | "light") {
  await page.addInitScript((t) => window.localStorage.setItem("robosim-theme", t), theme);
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

test("home page", async ({ page }) => {
  await setTheme(page, "dark");
  await page.goto("/");
  await settle(page);
  await page.screenshot({ path: shot("home-page") });
});

test("theme switcher in dark and light", async ({ page }) => {
  const clip = { x: 0, y: 0, width: 1366, height: 560 };
  await setTheme(page, "dark");
  await page.goto("/ui-kit");
  await settle(page);
  await page.screenshot({ path: shot("theme-dark"), clip });

  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await page.mouse.move(0, 0);
  await settle(page);
  await page.screenshot({ path: shot("theme-light"), clip });
});

test("engineering number fields", async ({ page }) => {
  await setTheme(page, "dark");
  await page.goto("/ui-kit");
  await settle(page);
  const field = page.locator("#controls").getByRole("spinbutton", { name: "Resistance" });
  await field.fill("4.7k");
  await field.press("Enter");
  await page.mouse.move(0, 0);
  const row = page.locator("#controls").getByText("Engineering numbers").locator("..");
  await row.screenshot({ path: shot("number-field") });
});

test("workspace: panels, toolbar and inspector", async ({ page }) => {
  await setTheme(page, "dark");
  await page.goto("/ui-kit");
  await settle(page);
  const workspace = page.locator("#workspace");
  await workspace.scrollIntoViewIfNeeded();
  // Show a toolbar tooltip in the picture.
  // Hover until the tooltip shows: the page may still shift a little after loading.
  await expect(async () => {
    await page.mouse.move(0, 0);
    await workspace.getByRole("radio", { name: "Wire" }).hover();
    await expect(page.getByRole("tooltip")).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await settle(page);
  await workspace.screenshot({ path: shot("workspace") });
});

test.describe("studio workspace", () => {
  test.beforeEach(async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
    await settle(page);
  });

  test("overview with status bar", async ({ page }) => {
    await page.getByRole("button", { name: "New project" }).click();
    await page.getByTestId("studio-canvas").hover({ position: { x: 240, y: 120 } });
    await settle(page);
    await page.screenshot({ path: shot("studio-overview") });
    await page.screenshot({
      path: shot("studio-status-bar"),
      clip: { x: 0, y: 768 - 24, width: 1366, height: 24 },
    });
  });

  test("floating group", async ({ page }) => {
    const inspector = page
      .locator(".dv-groupview")
      .filter({ has: page.locator(".dv-tab", { hasText: "Inspector" }) });
    await inspector.getByRole("button", { name: "Float this group" }).click();
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("studio-floating") });
  });

  test("view menu", async ({ page }) => {
    await page.getByRole("menuitem", { name: "View" }).click();
    await expect(page.getByRole("menuitem", { name: "Reset layout" })).toBeVisible();
    await settle(page);
    await page.screenshot({
      path: shot("studio-view-menu"),
      clip: { x: 0, y: 0, width: 640, height: 260 },
    });
  });

  test("command palette", async ({ page }) => {
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("lay");
    await settle(page);
    await page.screenshot({
      path: shot("command-palette"),
      clip: { x: 300, y: 60, width: 766, height: 460 },
    });
  });

  test("project name and undo", async ({ page }) => {
    const name = page.locator(".dv-groupview").getByRole("textbox", { name: "Name" });
    await name.fill("Line follower");
    await name.press("Enter");
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(page.getByRole("menuitem", { name: /Undo Rename project/ })).toBeVisible();
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("studio-undo") });
  });

  test("file menu", async ({ page }) => {
    await page.getByRole("menuitem", { name: "File" }).click();
    await expect(page.getByRole("menuitem", { name: "Copy share link" })).toBeVisible();
    await settle(page);
    await page.screenshot({
      path: shot("studio-file-menu"),
      clip: { x: 0, y: 0, width: 640, height: 300 },
    });
  });

  test("recent projects window", async ({ page }) => {
    const name = page.locator(".dv-groupview").getByRole("textbox", { name: "Name" });
    await name.fill("Line follower");
    await name.press("Enter");
    await page.getByRole("button", { name: "New project" }).click();
    await name.fill("Robot arm");
    await name.press("Enter");
    await page.keyboard.press("Alt+O");
    const dialog = page.getByRole("dialog", { name: "Recent projects" });
    await expect(dialog.getByRole("listitem")).toHaveCount(2);
    await settle(page);
    await dialog.screenshot({ path: shot("recent-projects") });
  });

  test("simulation running", async ({ page }) => {
    const group = page.getByRole("group", { name: "Simulation" });
    await group.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("sim-status")).toContainText("steps/s");
    await page.waitForTimeout(1800);
    await group.getByRole("button", { name: "Pause" }).click(); // a still frame for the picture
    await expect(page.getByTestId("sim-status")).toContainText("Paused");
    await group.getByRole("button", { name: "Run" }).click();
    await page.waitForTimeout(400);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: shot("simulation-running") });
  });

  test("system information window", async ({ page }) => {
    await page.getByRole("menuitem", { name: "Help" }).click();
    await page.getByRole("menuitem", { name: "System information" }).click();
    const dialog = page.getByRole("dialog", { name: "System information" });
    await expect(dialog).toBeVisible();
    await settle(page);
    await dialog.screenshot({ path: shot("system-info") });
  });

  test("studio error screen", async ({ page }) => {
    // Development-only crash switch (see panel-error-boundary.tsx).
    await page.goto("/studio?crash=studio");
    await expect(page.getByRole("heading", { name: "The studio stopped working" })).toBeVisible();
    // Hide the development-only error badge so the picture shows what users see.
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await settle(page);
    await page.screenshot({
      path: shot("studio-error"),
      clip: { x: 383, y: 160, width: 600, height: 440 },
    });
  });

  test("keyboard shortcuts window", async ({ page }) => {
    await page.getByTestId("studio-canvas").click();
    await page.keyboard.press("Control+Slash");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await settle(page);
    await dialog.screenshot({ path: shot("keyboard-shortcuts") });
  });
});

test.describe("schematic canvas", () => {
  /** Canvas point `dx`, `dy` grid steps (19.2 px at 200 %) from the origin at the centre. */
  async function at(page: Page, dx: number, dy: number) {
    const box = await page.getByTestId("studio-canvas").boundingBox();
    if (!box) throw new Error("no layout");
    return { x: box.width / 2 + dx * 19.2, y: box.height / 2 + dy * 19.2 };
  }

  async function place(page: Page, tool: string, dx: number, dy: number, turns = 0) {
    const canvas = page.getByTestId("studio-canvas");
    await pickPart(page, tool);
    await canvas.hover({ position: await at(page, dx, dy) });
    for (let i = 0; i < turns; i++) await page.keyboard.press("r");
    await canvas.click({ position: await at(page, dx, dy) });
    await page.keyboard.press("Escape");
  }

  /** A voltage divider drawn with the real tools: V1, R1, R2 (2.2 kΩ) and two grounds. */
  async function drawDivider(page: Page) {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
    await place(page, "DC voltage source", -8, 0);
    await place(page, "Resistor", -3, -4);
    await place(page, "Resistor", 2, 0, 1);
    await place(page, "Ground", -8, 4);
    await place(page, "Ground", 2, 4);
    const canvas = page.getByTestId("studio-canvas");
    await canvas.click({ position: await at(page, 2, 0) });
    const value = page.getByRole("textbox", { name: "Resistance" });
    await value.fill("2k2");
    await value.press("Enter");
    // Leave the Parts panel showing the whole library, not the last search.
    await page.getByRole("combobox", { name: "Search parts" }).fill("");
    return canvas;
  }

  test("drawing with a part selected", async ({ page }) => {
    const canvas = await drawDivider(page);
    await canvas.click({ position: await at(page, 2, 0) });
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("schematic-editor") });
  });

  test("placing a part", async ({ page }) => {
    const canvas = await drawDivider(page);
    await pickPart(page, "Resistor");
    await canvas.hover({ position: await at(page, 9, -4) });
    await page.keyboard.press("r");
    await canvas.hover({ position: await at(page, 9, -3) });
    await expect(canvas.getByTestId("schematic-ghost")).toBeVisible();
    await settle(page);
    const box = await canvas.boundingBox();
    if (!box) throw new Error("no layout");
    await page.screenshot({ path: shot("schematic-placing"), clip: box });
  });

  test("box selection", async ({ page }) => {
    const canvas = await drawDivider(page);
    await canvas.click({ position: await at(page, 12, 6) }); // nothing selected
    const box = await canvas.boundingBox();
    if (!box) throw new Error("no layout");
    const from = await at(page, -11, -6);
    const to = await at(page, 5, 6);
    await page.mouse.move(box.x + from.x, box.y + from.y);
    await page.mouse.down();
    await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 5 });
    await settle(page);
    await page.screenshot({ path: shot("schematic-box-select"), clip: box });
    await page.mouse.up();
  });

  /** The left column (Explorer + Parts), cut off a little below the last part in the list. */
  async function partsColumn(page: Page) {
    const box = await page
      .locator(".dv-groupview")
      .filter({ has: page.getByTestId("parts-drawer") })
      .boundingBox();
    const last = await page.getByTestId("parts-drawer").getByRole("option").last().boundingBox();
    if (!box || !last) throw new Error("no layout");
    return { ...box, height: Math.min(box.height, last.y + last.height + 24 - box.y) };
  }

  test("parts panel with a value search", async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await page.locator(".dv-tab", { hasText: "Parts" }).click();
    await page.getByRole("combobox", { name: "Search parts" }).fill("10k");
    await expect(page.getByTestId("parts-drawer").getByRole("option").first()).toContainText(
      "10 kΩ",
    );
    await settle(page);
    await page.screenshot({ path: shot("parts-search"), clip: await partsColumn(page) });
  });

  test("parts panel browsing", async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await page.locator(".dv-tab", { hasText: "Parts" }).click();
    await expect(page.getByTestId("parts-drawer").getByRole("option")).toHaveCount(25);
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("parts-panel"), clip: await partsColumn(page) });
  });

  test("dragging a part onto the canvas", async ({ page }) => {
    await drawDivider(page);
    await page.getByRole("combobox", { name: "Search parts" }).fill("spst");
    const option = page.getByTestId("parts-drawer").getByRole("option").first();
    const from = await option.boundingBox();
    const canvasBox = await page.getByTestId("studio-canvas").boundingBox();
    if (!from || !canvasBox) throw new Error("no layout");
    const target = await at(page, 8, -4);
    await page.mouse.move(from.x + 40, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + target.x - 60, canvasBox.y + target.y, { steps: 8 });
    await page.mouse.move(canvasBox.x + target.x, canvasBox.y + target.y, { steps: 4 });
    await expect(page.getByTestId("drop-ghost")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: shot("parts-drag") });
    await page.mouse.up();
  });

  test("a part's properties in the Inspector", async ({ page }) => {
    const canvas = await drawDivider(page);
    await pickPart(page, "Potentiometer");
    await canvas.click({ position: await at(page, 9, 1) });
    await page.keyboard.press("Escape");
    await canvas.click({ position: await at(page, 9, 1) });
    const wiper = page.getByRole("textbox", { name: "Wiper position" });
    await wiper.fill("25 %");
    await wiper.press("Enter");
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("inspector-properties") });
  });

  test("several parts edited together", async ({ page }) => {
    const canvas = await drawDivider(page);
    await canvas.click({ position: await at(page, -3, -4) });
    await page.keyboard.down("Shift");
    await canvas.click({ position: await at(page, 2, 0) });
    await page.keyboard.up("Shift");
    await expect(page.getByRole("textbox", { name: "Resistance" })).toHaveAttribute(
      "placeholder",
      "Mixed",
    );
    await page.mouse.move(0, 0);
    await settle(page);
    // The canvas with both selected resistors and the Inspector beside it, down to the
    // Selection section (the empty rest of the column is left out).
    const canvasGroup = await page
      .locator(".dv-groupview")
      .filter({ has: page.getByTestId("studio-canvas") })
      .boundingBox();
    const section = await page.getByRole("region", { name: "Selection" }).boundingBox();
    const viewport = page.viewportSize();
    if (!canvasGroup || !section || !viewport) throw new Error("no layout");
    await page.screenshot({
      path: shot("inspector-multi"),
      clip: {
        x: canvasGroup.x,
        y: canvasGroup.y,
        width: viewport.width - canvasGroup.x,
        height: Math.max(section.y + section.height + 16, 430) - canvasGroup.y,
      },
    });
  });

  /** Wires the divider with the wire tool: V1 + → R1, R1 → R2, V1 − → ground, R2 → ground. */
  async function wireDivider(page: Page) {
    const canvas = page.getByTestId("studio-canvas");
    await page.getByTestId("studio-canvas").focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("w");
    const click = async (dx: number, dy: number) =>
      canvas.click({ position: await at(page, dx, dy) });
    await click(-8, -2);
    await click(-8, -4);
    await click(-5, -4); // ends on R1 pin 1
    await click(-1, -4);
    await click(2, -4);
    await click(2, -2); // ends on R2 pin 1
    await click(-8, 2);
    await click(-8, 4); // ends on the ground pin
    await click(2, 2);
    await click(2, 4);
    await expect(canvas.locator("[data-wire]")).toHaveCount(4);
    await page.keyboard.press("Escape");
    return canvas;
  }

  async function canvasClip(page: Page) {
    const box = await page.getByTestId("studio-canvas").boundingBox();
    if (!box) throw new Error("no layout");
    return box;
  }

  test("drawing a wire", async ({ page }) => {
    const canvas = await drawDivider(page);
    await page.getByTestId("studio-canvas").focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("w");
    await canvas.click({ position: await at(page, -8, -2) });
    await canvas.click({ position: await at(page, -8, -4) });
    await canvas.click({ position: await at(page, -5, -4) });
    await canvas.click({ position: await at(page, -1, -4) });
    await canvas.hover({ position: await at(page, 2, -2) });
    await expect(canvas.getByTestId("wire-preview")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: shot("schematic-wiring"), clip: await canvasClip(page) });
  });

  test("rubber-banding while a part is dragged", async ({ page }) => {
    await drawDivider(page);
    await wireDivider(page);
    const box = await canvasClip(page);
    const from = await at(page, 2, 0);
    const to = await at(page, 6, 1);
    await page.mouse.move(box.x + from.x, box.y + from.y);
    await page.mouse.down();
    await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 6 });
    await settle(page);
    await page.screenshot({ path: shot("schematic-rubber-band"), clip: box });
    await page.mouse.up();
  });

  test("net label name box", async ({ page }) => {
    await drawDivider(page);
    await wireDivider(page);
    await page.keyboard.press("l");
    const name = page.getByRole("textbox", { name: "Net label name" });
    await name.fill("VOUT");
    await settle(page);
    await page.screenshot({ path: shot("schematic-label-name"), clip: await canvasClip(page) });
  });

  test("a wire's net in the Inspector", async ({ page }) => {
    const canvas = await drawDivider(page);
    await wireDivider(page);
    await page.keyboard.press("l");
    const name = page.getByRole("textbox", { name: "Net label name" });
    await name.fill("VOUT");
    await name.press("Enter");
    await canvas.click({ position: await at(page, 0, -4) });
    await page.keyboard.press("Escape");
    await canvas.click({ position: await at(page, 2, -3) });
    await expect(page.getByRole("region", { name: "Wire" })).toContainText("VOUT");
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("schematic-net-inspector") });
  });

  test("live DC results", async ({ page }) => {
    const canvas = await drawDivider(page);
    await wireDivider(page);
    await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "success");
    await canvas.click({ position: await at(page, -3, -4) });
    await expect(page.locator('[data-readout="current"]')).toBeVisible();
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("dc-results") });
  });

  test("DC warnings: resistors beyond their rating", async ({ page }) => {
    const canvas = await drawDivider(page);
    await wireDivider(page);
    for (const at_ of [await at(page, -3, -4), await at(page, 2, 0)]) {
      await canvas.click({ position: at_ });
      const value = page.getByRole("textbox", { name: "Resistance" });
      await value.fill("10");
      await value.press("Enter");
    }
    await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "warning");
    await canvas.click({ position: await at(page, 10, 6) }); // nothing selected
    await page.getByTestId("dc-status").click();
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("dc-warnings"), clip: await canvasClip(page) });
  });

  test("DC problem: no ground", async ({ page }) => {
    const canvas = await drawDivider(page);
    await wireDivider(page);
    for (const at_ of [await at(page, -8, 4.8), await at(page, 2, 4.8)]) {
      await canvas.click({ position: at_ });
      await page.keyboard.press("Delete");
    }
    await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "danger");
    await page.getByTestId("dc-status").click();
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("dc-no-ground"), clip: await canvasClip(page) });
  });

  test("DC warning: a supply shorted through a closed switch", async ({ page }) => {
    const canvas = await drawDivider(page);
    await wireDivider(page);
    // SW1 upright from the V1 + wire to its own ground.
    await place(page, "Switch (SPST)", 7, 0, 1);
    await place(page, "Ground", 7, 2);
    await canvas.focus();
    await page.keyboard.press("w");
    for (const [dx, dy] of [
      [7, -2],
      [7, -6],
      [-8, -6],
      [-8, -4], // ends on the corner of the V1 + wire
    ] as const) {
      await canvas.click({ position: await at(page, dx, dy) });
    }
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await canvas.click({ position: await at(page, 7, 0) });
    await page.getByRole("switch", { name: "Closed" }).click();
    await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "warning");
    await canvas.click({ position: await at(page, 12, 6) }); // nothing selected
    await page.getByTestId("dc-status").click();
    await page
      .getByRole("list", { name: "Circuit problems" })
      .getByRole("button", { name: /short-circuited through SW1/ })
      .hover();
    await expect(canvas.locator("[data-focus-part]")).toHaveCount(2);
    await settle(page);
    await page.screenshot({ path: shot("dc-short-circuit"), clip: await canvasClip(page) });
  });

  test("DC warning: a part left out because it is not grounded", async ({ page }) => {
    const canvas = await drawDivider(page);
    await wireDivider(page);
    // R3 with a wire from pin 1 round to pin 2: shorted, and no path to ground.
    await place(page, "Resistor", 8, -8);
    await canvas.focus();
    await page.keyboard.press("w");
    for (const [dx, dy] of [
      [6, -8],
      [6, -10],
      [10, -10],
      [10, -8],
    ] as const) {
      await canvas.click({ position: await at(page, dx, dy) });
    }
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("dc-status")).toContainText("2 warnings");
    await canvas.click({ position: await at(page, 8, -8) });
    await expect(page.getByText("Not grounded")).toBeVisible();
    await page.getByRole("combobox", { name: "Search parts" }).fill("");
    // Wait until the Console has written the warnings (once the drawing is still).
    await expect(page.getByRole("contentinfo", { name: "Status bar" })).toContainText(
      "R3 is not connected to ground",
      { timeout: 5_000 },
    );
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("dc-left-out") });
  });

  /** The divider's layout with a red LED in place of R2, R1 = `r`. */
  async function drawLed(page: Page, r: string) {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
    await place(page, "DC voltage source", -8, 0);
    await place(page, "Resistor", -3, -4);
    await place(page, "LED", 2, 0, 1);
    await place(page, "Ground", -8, 4);
    await place(page, "Ground", 2, 4);
    const canvas = await wireDivider(page);
    await canvas.click({ position: await at(page, -3, -4) });
    const value = page.getByRole("textbox", { name: "Resistance" });
    await value.fill(r);
    await value.press("Enter");
    await page.getByRole("combobox", { name: "Search parts" }).fill("");
    return canvas;
  }

  test("an LED glowing, with its values", async ({ page }) => {
    const canvas = await drawLed(page, "220");
    await expect(canvas.locator('[data-led-glow="red"]')).toHaveCount(1);
    await canvas.click({ position: await at(page, 2, 0) });
    await expect(page.locator('[data-readout="brightness"]')).toHaveText("69.97 %");
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("led-glow") });
  });

  test("an LED beyond its rating", async ({ page }) => {
    const canvas = await drawLed(page, "47");
    await expect(page.getByTestId("dc-status")).toHaveAttribute("data-state", "warning");
    await canvas.click({ position: await at(page, 12, 6) }); // nothing selected
    await page.getByTestId("dc-status").click();
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("led-burnout"), clip: await canvasClip(page) });
  });

  test("a circuit running in time: an RC charging", async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
    await place(page, "DC voltage source", -8, 0);
    await place(page, "Resistor", -3, -4);
    await place(page, "Capacitor", 2, 0, 1);
    await place(page, "Ground", -8, 4);
    await place(page, "Ground", 2, 4);
    const canvas = await wireDivider(page);
    await page.getByRole("combobox", { name: "Search parts" }).fill("");
    await canvas.click({ position: await at(page, 2, 0) }); // select C1
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("sim-scale")).toHaveText("(2 ms/s)");
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByTestId("sim-status")).toContainText("Paused");
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("transient-rc") });
  });

  /** One straight wire between two grid points. */
  async function wire(page: Page, a: [number, number], b: [number, number]) {
    const canvas = page.getByTestId("studio-canvas");
    await canvas.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("w");
    await canvas.click({ position: await at(page, ...a) });
    await canvas.click({ position: await at(page, ...b) });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }

  async function meterMode(page: Page, at0: [number, number], mode: string) {
    const canvas = page.getByTestId("studio-canvas");
    await canvas.click({ position: await at(page, ...at0) });
    await page.getByRole("combobox", { name: "Mode" }).click();
    await page.getByRole("option", { name: mode }).click();
  }

  test("a multimeter measuring a resistor (Ω, no ground needed)", async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
    await place(page, "Resistor", 0, -2);
    await place(page, "Multimeter", 0, 2);
    await wire(page, [-2, -2], [-2, 2]);
    await wire(page, [2, -2], [2, 2]);
    await page.getByRole("combobox", { name: "Search parts" }).fill("");
    await meterMode(page, [0, 2], "Resistance (Ω)");
    await expect(page.getByTestId("meter-display")).toHaveAttribute("data-reading", "1.000 kΩ");
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("meter-ohms") });
  });

  test("a multimeter on Current (A) across a supply", async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
    await place(page, "Resistor", 0, -4);
    await place(page, "Multimeter", 0, 0);
    await place(page, "DC voltage source", -6, -2);
    await place(page, "Ground", -6, 2);
    await place(page, "Ground", 2, 3);
    await wire(page, [-6, -4], [-2, -4]);
    await wire(page, [-2, -4], [-2, 0]);
    await wire(page, [2, -4], [2, 0]);
    await wire(page, [-6, 0], [-6, 2]);
    await wire(page, [2, 0], [2, 3]);
    await page.getByRole("combobox", { name: "Search parts" }).fill("");
    await meterMode(page, [0, 0], "Current (A)");
    await expect(page.getByTestId("meter-display")).toHaveAttribute("data-reading", "OL A");
    await page.getByTestId("studio-canvas").click({ position: await at(page, 12, 6) });
    await page.getByTestId("dc-status").click();
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("meter-fuse"), clip: await canvasClip(page) });
  });

  test("a multimeter and current-flow dots while an RC charges", async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/studio");
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
    await place(page, "DC voltage source", -8, 0);
    await place(page, "Resistor", -3, -4);
    await place(page, "Capacitor", 2, 0, 1);
    await place(page, "Ground", -8, 4);
    await place(page, "Ground", 2, 4);
    await place(page, "Multimeter", 5, 0, 1);
    const canvas = await wireDivider(page);
    await wire(page, [2, -2], [5, -2]);
    await wire(page, [5, 2], [2, 2]);
    await page.getByRole("combobox", { name: "Search parts" }).fill("");
    await expect(canvas.getByTestId("meter-display")).toHaveAttribute("data-reading", "5.000 V");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("sim-scale")).toHaveText("(2 ms/s)");
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByTestId("sim-status")).toContainText("Paused");
    await page.mouse.move(0, 0);
    await settle(page);
    await page.screenshot({ path: shot("meter-dots-run") });
  });
});

test("schematic symbols: IEC and ANSI", async ({ page }) => {
  await setTheme(page, "dark");
  await page.goto("/ui-kit");
  await settle(page);
  // The sticky section menu would cover the top of a tall element screenshot.
  await page.getByRole("navigation", { name: "UI kit sections" }).evaluate((nav) => {
    (nav as HTMLElement).style.visibility = "hidden";
  });
  const gallery = page.locator("#schematic-symbols");
  await gallery.scrollIntoViewIfNeeded();
  await settle(page);
  await gallery.screenshot({ path: shot("schematic-symbols") });
});

test("frame rate in the status bar (Day 31)", async ({ page }) => {
  await setTheme(page, "dark");
  await page.addInitScript(() =>
    window.localStorage.setItem("robosim-schematic", JSON.stringify({ showFrameRate: true })),
  );
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(sixtyPartCircuit()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("studio-canvas").focus();
  await page.keyboard.press("f");
  await page.getByRole("button", { name: "Run", exact: true }).first().click();
  await expect(page.getByTestId("status-frame-rate")).toHaveText(/\d+ fps · slowest \d+ ms/);
  await page.waitForTimeout(1500);
  await settle(page);
  await page.screenshot({ path: shot("frame-rate") });
});

test("notice for a browser that is too old (Day 31)", async ({ page }) => {
  await setTheme(page, "dark");
  await page.addInitScript(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).showPopover;
  });
  await page.goto("/");
  await expect(page.getByTestId("browser-support-notice")).toBeVisible();
  await settle(page);
  await page.screenshot({
    path: shot("browser-too-old"),
    clip: { x: 0, y: 0, width: 1366, height: 320 },
  });
});

test("Code panel: a sketch with an error marked (Day 37)", async ({ page }) => {
  await setTheme(page, "dark");
  await page.setViewportSize({ width: 1366, height: 768 });
  // The compile service answers here (the manual shows what an error looks like).
  await page.route("http://localhost:3200/compile", (route) =>
    route.fulfill({
      status: 422,
      headers: { "Access-Control-Allow-Origin": new URL(page.url()).origin },
      json: {
        ok: false,
        log: "",
        board: "arduino-uno",
        toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
        cached: false,
        compileMs: 2100,
        diagnostics: [
          {
            severity: "error",
            file: "Blink.ino",
            line: 11,
            column: 3,
            message: "'dlay' was not declared in this scope",
            detail: "",
          },
          {
            severity: "note",
            file: "Blink.ino",
            line: 11,
            column: 3,
            message: "suggested alternative: 'delay'",
            detail: "",
          },
        ],
      },
    }),
  );
  await page.goto("/studio#example=arduino-blink");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs.last()).toHaveText("Arduino: Blink");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByTestId("board-edit-sketch").click();
  // The typo the error is about.
  await page.locator(".cm-line").nth(10).click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Delete");
  await page.getByTestId("code-verify").click();
  await expect(page.getByTestId("code-problem")).toBeVisible();
  await page.getByTestId("code-problem").click();
  await settle(page);
  await page.screenshot({ path: shot("code-panel") });
});

test("serial monitor and serial plotter", async ({ page }) => {
  test.setTimeout(90_000);
  const maximize = async (testId: string) => {
    const group = page.locator(".dv-groupview").filter({ has: page.getByTestId(testId) });
    const button = group.getByRole("button", { name: "Maximize this group" });
    // The saved layout may already have the group maximized (from the first picture).
    if (await button.isVisible()) await button.click();
  };
  // The Serial echo example: the greeting, then a message sent back.
  await page.goto("/studio#example=arduino-serial");
  await page.getByRole("tab", { name: "Serial Monitor", exact: true }).click();
  await maximize("serial-monitor");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("serial-output")).toContainText("Hello from the Uno!", {
    timeout: 20_000,
  });
  await page.getByTestId("serial-input").fill("hello robot");
  await page.getByTestId("serial-input").press("Enter");
  await expect(page.getByTestId("serial-output")).toContainText("hello robot", {
    timeout: 20_000,
  });
  await page.getByTestId("serial-input").fill("Arduino");
  await settle(page);
  await page.screenshot({ path: shot("serial-monitor") });
  await page.getByRole("button", { name: "Stop", exact: true }).click();

  // The Serial plotter example: sine and triangle, about four periods in view.
  await page.goto("/studio#example=arduino-plotter");
  await page.getByRole("tab", { name: "Serial Plotter", exact: true }).click();
  await maximize("serial-plotter");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("plotter-status")).toHaveText(/Plotting · (1\d\d|2\d\d) points/, {
    timeout: 30_000,
  });
  await settle(page);
  await page.screenshot({ path: shot("serial-plotter") });
});

test("PWM fade and tone melody (Day 39)", async ({ page }) => {
  test.setTimeout(120_000);
  // The fade example: A1 selected, its PWM rows in the Inspector, the LED glowing dimly.
  await page.goto("/studio#example=arduino-fade");
  await expect(
    page.getByRole("tablist", { name: "Open projects" }).getByRole("tab").last(),
  ).toHaveText("Arduino: LED fade (PWM)");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByRole("button", { name: "Run" }).click();
  // Brightness 120–135 (0.72–0.81 s): about half duty.
  await expect(page.locator('[data-readout="analogWrite_D9"]')).toHaveText(/^1[23]\d$/, {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await settle(page);
  await page.screenshot({ path: shot("pwm-fade") });
  await page.getByRole("button", { name: "Stop", exact: true }).click();

  // The melody example: BZ1 selected while a note plays, its sound waves and pitch.
  await page.goto("/studio#example=arduino-melody");
  await page.getByTestId("studio-canvas").locator(`[data-part="bz1"]`).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator('[data-readout="pitch"]')).toHaveText(/^440\.1 Hz$/, {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await settle(page);
  await page.screenshot({ path: shot("tone-melody") });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});
