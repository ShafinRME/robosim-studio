import { expect, test, type Page } from "@playwright/test";
import { gotoHydrated } from "./hydrated";

// Day 51 (ADR 045): a sketch compiled to WebAssembly runs on the virtual ESP32, in every browser.

const serial = (page: Page) => page.getByTestId("esp32-serial");
const status = (page: Page) => page.getByTestId("esp32-status");

async function choose(page: Page, name: string) {
  await page.getByRole("combobox", { name: "Sketch" }).click();
  await page.getByRole("option", { name }).click();
}

test("hello world prints to Serial, with exact times", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith("http") && hostname !== "localhost") outside.push(request.url());
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __cspViolations: string[] }).__cspViolations = seen;
    document.addEventListener("securitypolicyviolation", (event) =>
      seen.push(event.violatedDirective),
    );
  });
  await gotoHydrated(page, "/esp32-preview");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(serial(page)).toContainText("loop 2 at 2000 ms", { timeout: 15_000 });
  expect(await serial(page).textContent()).toMatch(
    /^Hello from the ESP32\r?\nloop 0 at 0 ms\r?\nloop 1 at 1000 ms\r?\nloop 2 at 2000 ms\r?\n/,
  );

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(status(page)).toContainText("Stopped");
  const stopped = await serial(page).textContent();
  await page.waitForTimeout(1_500);
  expect(await serial(page).textContent()).toBe(stopped);

  expect(outside).toEqual([]);
  expect(
    await page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations),
  ).toEqual([]);
});

test("an endless loop neither freezes the page nor escapes Stop", async ({ page }) => {
  await gotoHydrated(page, "/esp32-preview");
  await choose(page, "Endless loop without delay()");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(serial(page)).toHaveText(/waiting for something that never comes/);
  await expect(status(page)).toContainText(/Running · [1-9]/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(status(page)).toContainText("Stopped");
});

test("a crash is explained, and the next sketch runs", async ({ page }) => {
  await gotoHydrated(page, "/esp32-preview");
  await choose(page, "A crash");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    /The sketch crashed: .*calls itself without end/,
  );
  await expect(serial(page)).toHaveText(/before the crash/);

  await choose(page, "Hello world");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(serial(page)).toContainText("loop 0 at 0 ms");
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
});
