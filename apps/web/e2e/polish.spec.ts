import { expect, test, type Page } from "@playwright/test";
import { breadboardLedWired, rsimFile, transistorSwitch } from "./circuit-file";

/**
 * Day 27 polish (ADR 023): pin-name tooltips in both views, wire colours that are saved, datasheet
 * links that open the maker's PDF safely.
 */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const board = (page: Page) => page.getByTestId("breadboard-canvas");

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, file: ReturnType<typeof rsimFile>) {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(file);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
}

/** Screen point of a world point in an SVG view (its first group carries the view transform). */
async function screenPoint(page: Page, testId: string, x: number, y: number) {
  return page.getByTestId(testId).evaluate(
    (el, [wx, wy]) => {
      const m = el.querySelector<SVGGElement>("svg g")?.getScreenCTM();
      if (!m) throw new Error("no view");
      const p = new DOMPoint(wx, wy).matrixTransform(m);
      return { x: p.x, y: p.y };
    },
    [x, y] as const,
  );
}

test("hovering a pin names it, its net and its voltage, in the schematic and on the board", async ({
  page,
}) => {
  await open(page, rsimFile(breadboardLedWired()));
  await page.getByRole("tab", { name: "Canvas", exact: true }).click();
  // The end of the wire R1 → LED1 is the LED's anode pin.
  const wire = breadboardLedWired().wires.find((w) => w.id === "w2");
  const end = wire?.points.at(-1);
  if (!end) throw new Error("no wire");
  await canvas(page).locator('[data-wire="w2"]').waitFor();
  const pin = await screenPoint(page, "studio-canvas", end[0], end[1]);
  await page.mouse.move(pin.x, pin.y);
  await expect(page.getByTestId("schematic-pin-tip")).toHaveText(
    /^LED1 · a · Anode · net \S+ · 2\.013 V$/,
  );

  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  await expect(board(page)).toContainText("4 parts on it");
  // The LED's anode sits in d3 (400, 700); its cathode in d4.
  const d3 = await screenPoint(page, "breadboard-canvas", 400, 700);
  await page.mouse.move(d3.x, d3.y);
  await expect(page.getByTestId("breadboard-hole")).toHaveText(
    /^d3 · LED1 · a · Anode · net \S+ · 2\.013 V$/,
  );
  const free = await screenPoint(page, "breadboard-canvas", 1500, 800);
  await page.mouse.move(free.x, free.y);
  await expect(page.getByTestId("breadboard-hole")).toHaveText("e14");
});

test("a wire colour is one undoable edit and survives a reload", async ({ page }) => {
  await open(page, rsimFile(transistorSwitch()));
  await page.getByRole("tab", { name: "Canvas", exact: true }).click();
  const w3 = canvas(page).locator('[data-wire="w3"]');
  await w3.waitFor();
  // A point on its vertical run (600, 0): an L-shaped wire's middle is empty canvas.
  const onWire = await screenPoint(page, "studio-canvas", 600, 0);
  await page.mouse.click(onWire.x, onWire.y);
  await page.getByRole("button", { name: "Wire colour: Red" }).click();
  await expect(w3).toHaveAttribute("data-color", "red");
  await expect(page.getByRole("button", { name: "Wire colour: Red" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("ControlOrMeta+z");
  await expect(w3).not.toHaveAttribute("data-color");
  await page.keyboard.press("ControlOrMeta+y");
  await expect(w3).toHaveAttribute("data-color", "red");

  await page.reload();
  await page.getByRole("tab", { name: "Canvas", exact: true }).click();
  await expect(canvas(page).locator('[data-wire="w3"]')).toHaveAttribute("data-color", "red");
});

test("a real part links to its datasheet; a generic part has none", async ({ page }) => {
  await open(page, rsimFile(transistorSwitch()));
  await page.getByRole("tab", { name: "Canvas", exact: true }).click();
  await canvas(page).locator('[data-part="q1"]').click();
  const link = page.getByTestId("datasheet-link");
  await expect(link).toHaveAttribute("href", "https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await canvas(page).locator('[data-part="r1"]').click();
  await expect(page.getByTestId("datasheet-link")).toHaveCount(0);
});

test("the breadboard zoom is a field like the Canvas one: type a percentage and press Enter", async ({
  page,
}) => {
  await open(page, rsimFile(breadboardLedWired()));
  await page.getByRole("tab", { name: "Breadboard", exact: true }).click();
  const field = page.getByTestId("breadboard-zoom");
  await field.click();
  await field.fill("250");
  await field.press("Enter");
  await expect(field).toHaveValue("250 %");
  await field.click();
  await field.fill("abc");
  await field.press("Enter");
  await expect(field).toHaveValue("250 %");
  await expect(
    page.getByRole("contentinfo", { name: "Status bar" }).getByRole("status"),
  ).toContainText("Zoom not changed");
  // The same keys as the Canvas: − / + step, F fits; the tooltips name them.
  await page.getByRole("application", { name: /breadboard/i }).focus();
  await page.keyboard.press("-");
  await expect(field).not.toHaveValue("250 %");
  await page.keyboard.press("f");
  const fitted = await field.inputValue();
  await page.keyboard.press("+");
  await expect(field).not.toHaveValue(fitted);
  await page.getByRole("button", { name: "Zoom to fit" }).hover();
  await expect(page.getByRole("tooltip")).toContainText("F");
});

test("in a short window every menu fits and scrolls to its last item (Day 49)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1365, height: 605 });
  await page.goto("/studio");
  for (const name of ["File", "Edit", "View", "Help"]) {
    await page.getByRole("menuitem", { name, exact: true }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    // It slides into its place: only there does its size count.
    await expect
      .poll(async () => {
        const at = await menu.boundingBox();
        return at ? at.y + at.height : Infinity;
      }, name)
      .toBeLessThanOrEqual(605);
    const box = (await menu.boundingBox())!;
    if (name === "View") {
      // The sound switch was below the edge of the window, out of reach for the mouse.
      const sound = menu.getByText("Play buzzer sound");
      // WebKit on a slow computer loses a turn of the wheel while the menu is still opening.
      await expect(async () => {
        await page.mouse.move(box.x + 60, box.y + 200);
        await page.mouse.wheel(0, 900);
        await expect(sound).toBeInViewport({ ratio: 1, timeout: 500 });
      }).toPass({ timeout: 10_000 });
      await expect(menu.getByText("Reset layout")).toBeInViewport({ ratio: 1 });
    }
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  }
});
