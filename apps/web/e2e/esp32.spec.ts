import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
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
  await choose(page, "Hello world");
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
    /The sketch crashed: its stack is full/,
  );
  await expect(serial(page)).toHaveText(/before the crash/);

  await choose(page, "Hello world");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(serial(page)).toContainText("loop 0 at 0 ms");
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
});

/** Answers in place of the compile service; the real one is tested with the real compiler. */
async function answerCompile(page: Page, answer: (route: Route, code: string) => Promise<void>) {
  await page.route("http://localhost:3200/compile", async (route) => {
    const body = route.request().postDataJSON() as {
      board: string;
      files: { name: string; content: string }[];
    };
    expect(body.board).toBe("esp32-devkit");
    await answer(route, body.files[0]!.content);
  });
}

test("your own sketch: an error stands on its line, then the sketch blinks the LED", async ({
  page,
}) => {
  const message = "ledcSetup() was removed in version 3.0 of the ESP32 core: write ledcAttach().";
  await answerCompile(page, (route, code) =>
    code.includes("ledcSetup")
      ? route.fulfill({
          status: 422,
          json: {
            ok: false,
            log: "",
            cached: false,
            compileMs: 1,
            diagnostics: [
              { severity: "error", file: "sketch.ino", line: 1, column: 1, message, detail: "" },
            ],
          },
        })
      : route.fulfill({
          json: {
            ok: true,
            wasm: readFileSync("public/esp32/blink.wasm").toString("base64"),
            cached: false,
            compileMs: 1,
            diagnostics: [],
          },
        }),
  );
  await gotoHydrated(page, "/esp32-preview");
  const led = page.getByRole("img", { name: /LED on GPIO 2/ });
  const editor = page.getByRole("textbox", { name: "Your own ESP32 sketch" });
  await expect(editor).toContainText("void loop()");
  await editor.fill("ledcSetup(0, 5000, 8);");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    `sketch.ino:1:1: error: ${message}`,
  );
  await expect(page.locator(".cm-lint-marker-error")).toHaveCount(1);
  await expect(led).toHaveAccessibleName("LED on GPIO 2: off");

  await editor.fill("void setup() {}\nvoid loop() {}");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(led).toHaveAccessibleName("LED on GPIO 2: on", { timeout: 15_000 });
  await expect(led).toHaveAccessibleName("LED on GPIO 2: off");
  await expect(led).toHaveAccessibleName("LED on GPIO 2: on");
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".cm-lint-marker-error")).toHaveCount(0);

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(led).toHaveAccessibleName("LED on GPIO 2: off");
});

test("Stop also ends the compiling", async ({ page }) => {
  await answerCompile(page, () => new Promise(() => {}));
  await gotoHydrated(page, "/esp32-preview");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(status(page)).toContainText("Compiling");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(status(page)).toContainText("Stopped");
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
});
