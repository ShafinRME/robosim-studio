import { expect, test, type Page } from "@playwright/test";
import { picoCircuit, rsimFile } from "./circuit-file";

/** The Raspberry Pi Pico with MicroPython (ADR 041). */

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, program: "py-blink" | "py-button" | "none") {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(picoCircuit(program)));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
}

const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
/**
 * Waits until a value is shown, looking at every frame: `toHaveText` looks once a second after a
 * while, and could meet an LED that blinks once a second in the same state each time.
 */
const shows = (page: Page, key: string, text: string) =>
  page.waitForFunction(
    ([k, t]) => document.querySelector(`[data-readout="${k}"]`)?.textContent === t,
    [key, text] as const,
    { timeout: 20_000 },
  );
const statusBar = (page: Page) => page.getByRole("contentinfo", { name: "Status bar" });

test("a Pico blinks with MicroPython, and no other server is asked for anything", async ({
  page,
  baseURL,
}) => {
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== new URL(baseURL!).origin)
      elsewhere.push(request.url());
  });
  await open(page, "py-blink");
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText(
    "Blink, LED and GP15 (built-in)",
  );
  await expect(page.getByText("MicroPython 1.29.0")).toBeVisible();
  await page.getByRole("button", { name: "Run" }).click();
  // 3.3 V behind the pin's 40 Ω, a red LED and 220 Ω.
  await shows(page, "v_GP15", "3.067 V");
  await page.waitForSelector('[data-testid="board-led-a1"]', { state: "attached" });
  await shows(page, "v_GP15", "0 V");
  await page.waitForSelector('[data-testid="board-led-a1"]', { state: "detached" });
  await shows(page, "v_GP15", "3.067 V");
  // The logic analyzer lists the pins in use, not the 24 idle ones.
  await page.keyboard.press("Alt+l");
  await expect(page.getByTestId("logic-row-GP15")).toBeVisible();
  await expect(page.getByTestId("logic-row-GP0")).toHaveCount(0);
  expect(elsewhere).toEqual([]);
});

test("a button on GP14 lights the LED on GP15 while it is held", async ({ page }) => {
  await open(page, "py-button");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(readout(page, "v_GP14")).toHaveText("3.3 V", { timeout: 30_000 });
  await expect(readout(page, "v_GP15")).toHaveText("0 V");
  const button = page.getByRole("button", { name: /SW1 — hold to press/ });
  await button.hover();
  await page.mouse.down();
  await expect(readout(page, "v_GP15")).toHaveText("3.067 V", { timeout: 20_000 });
  await page.mouse.up();
  await expect(readout(page, "v_GP15")).toHaveText("0 V", { timeout: 20_000 });
});

test("Run says why when MicroPython cannot be loaded, and tries again", async ({ page }) => {
  let broken = true;
  await page.route("**/firmware/*", (route) =>
    broken ? route.fulfill({ status: 503, body: "" }) : route.continue(),
  );
  await open(page, "py-blink");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(statusBar(page)).toContainText(
    "MicroPython for the Pico could not be loaded (the server answered 503).",
  );
  broken = false;
  await page.getByRole("button", { name: "Run" }).click();
  await shows(page, "v_GP15", "3.067 V");
});

test("the drawing stays whole when a panel below takes room, until the view is moved", async ({
  page,
}) => {
  await open(page, "py-blink");
  const canvas = page.getByTestId("studio-canvas");
  const cutOff = async () => {
    const outer = (await canvas.boundingBox())!;
    const boxes = await canvas.locator("[data-part] > rect:first-child").evaluateAll((all) =>
      all.map((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return { top, bottom };
      }),
    );
    return boxes.some((b) => b.top < outer.y - 1 || b.bottom > outer.y + outer.height + 1);
  };
  expect(await cutOff()).toBe(false);
  // Also after a change that moves nothing (a knob makes the parts anew).
  await page.getByRole("textbox", { name: "Name" }).first().fill("P1");
  await page.keyboard.press("Enter");
  await canvas.locator(`[data-part="a1"]`).click();
  await page.keyboard.press("Alt+6"); // the oscilloscope makes its row tall
  await expect.poll(cutOff).toBe(false);
  const zoom = page.getByRole("textbox", { name: /zoom/i }).first();
  const before = await zoom.inputValue();
  await canvas.hover();
  await page.mouse.wheel(0, -300);
  await expect.poll(() => zoom.inputValue()).not.toBe(before);
  const mine = await zoom.inputValue();
  await page.keyboard.press("Alt+6");
  await page.waitForTimeout(400);
  expect(await zoom.inputValue()).toBe(mine);
});
