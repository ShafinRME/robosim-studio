import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { esp32Circuit, rsimFile } from "./circuit-file";

/** The ESP32 board in the studio (ADR 045, Day 53): its built-in programs drive a circuit at 3.3 V. */

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, program: "esp-blink" | "esp-button" | "esp-fade") {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(esp32Circuit(program)));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
}

const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
/** Looks at every frame: an LED that blinks once a second could hide from a look once a second. */
const shows = (page: Page, key: string, text: string) =>
  page.waitForFunction(
    ([k, t]) => document.querySelector(`[data-readout="${k}"]`)?.textContent === t,
    [key, text] as const,
    { timeout: 20_000 },
  );

/** A value that keeps changing comes between two others. */
const reaches = async (page: Page, key: string, from: number, to: number) => {
  const look = async () => {
    const value = parseFloat((await readout(page, key).textContent()) ?? "");
    return value > from && value < to;
  };
  await expect.poll(look, { message: key, timeout: 30_000, intervals: [50] }).toBe(true);
};

test("an ESP32 blinks an LED on GPIO 4 and its own", async ({ page }) => {
  await open(page, "esp-blink");
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText(
    "Blink, LED and GPIO 4 (built-in)",
  );
  await page.getByRole("button", { name: "Run" }).click();
  // 3.3 V behind the pin's 30 Ω, a red LED and 220 Ω.
  await shows(page, "v_IO4", "3.119 V");
  await page.waitForSelector('[data-testid="board-led-a1"]', { state: "attached" });
  await shows(page, "v_IO4", "0 V");
  await page.waitForSelector('[data-testid="board-led-a1"]', { state: "detached" });
  await shows(page, "v_IO4", "3.119 V");
  await page.keyboard.press("Alt+l");
  await expect(page.getByTestId("logic-row-IO4")).toBeVisible();
  await expect(page.getByTestId("logic-row-IO23")).toHaveCount(0);
});

test("a button on GPIO 13 lights the LED on GPIO 4 while it is held", async ({ page }) => {
  await open(page, "esp-button");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(readout(page, "v_IO13")).toHaveText("3.3 V", { timeout: 30_000 });
  await expect(readout(page, "v_IO4")).toHaveText("0 V");
  await page.getByRole("button", { name: /SW1 — hold to press/ }).hover();
  await page.mouse.down();
  await expect(readout(page, "v_IO4")).toHaveText("3.119 V", { timeout: 20_000 });
  await page.mouse.up();
  await expect(readout(page, "v_IO4")).toHaveText("0 V", { timeout: 20_000 });
});

test("PWM at 5 kHz fades the LED, and the Inspector shows the wave", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, "esp-fade");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(readout(page, "frequency_IO4")).toHaveText("5 kHz", { timeout: 20_000 });
  // Each duty stands for 20 ms only: a range, so that a busy computer meets it, too.
  await reaches(page, "duty_IO4", 15, 30);
  await reaches(page, "duty_IO4", 70, 85);
  await reaches(page, "analogWrite_IO4", 100, 150);
  await expect(log(page)).not.toContainText("A1:");
  // The LED reads as it looks, not as the one moment of its wave the screen happens to catch.
  // Its glow never stands still, which Playwright would wait for.
  await page.getByTestId("studio-canvas").locator(`[data-part="led1"]`).click({ force: true });
  await reaches(page, "brightness", 5, 30);
  await expect(readout(page, "average_current")).toContainText("mA");
});

test("the servo sweep turns the arm of a servo on GPIO 18", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/studio#example=esp32-servo");
  const canvas = page.getByTestId("studio-canvas");
  await canvas.locator(`[data-part="m1"]`).click();
  await page.getByRole("button", { name: "Run" }).click();
  const arm = canvas.getByTestId("servo-angle-m1");
  for (const [from, to] of [
    [130, 181],
    [-1, 50],
  ] as const) {
    await expect
      .poll(
        async () => {
          const angle = parseFloat((await arm.textContent()) ?? "");
          return angle > from && angle < to;
        },
        {
          timeout: 30_000,
          intervals: [60],
        },
      )
      .toBe(true);
  }
  await expect(readout(page, "voltage")).toHaveText(/^(4\.9|5)/);
  await expect(log(page)).not.toContainText("A1:");
});

const log = (page: Page) => page.getByRole("log", { name: "Studio messages" });

/** Answers in place of the compile service with one of the compiled test sketches. */
async function compilesTo(page: Page, name: string) {
  await page.route("http://localhost:3200/compile", async (route) => {
    expect((route.request().postDataJSON() as { board: string }).board).toBe("esp32-devkit");
    await route.fulfill({
      headers: { "Access-Control-Allow-Origin": new URL(page.url()).origin },
      json: {
        ok: true,
        wasm: readFileSync(`public/esp32/${name}.wasm`).toString("base64"),
        cached: false,
        compileMs: 400,
        diagnostics: [],
      },
    });
  });
}

test("your own sketch: Upload puts it on the ESP32, and it is saved with the project", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await compilesTo(page, "hello");
  await page.goto("/studio#example=esp32-blink");
  const canvas = page.getByTestId("studio-canvas");
  await canvas.locator(`[data-part="a1"]`).click();
  await page.getByTestId("board-edit-sketch").click();
  await page.getByTestId("code-upload").click();
  await expect(log(page)).toContainText(
    "A1: Blink.ino compiled in 0.4 s and uploaded (70 KB for the virtual ESP32).",
  );
  await expect(page.getByTestId("code-status")).toHaveText(
    "Uploaded: A1 runs this sketch (70 KB for the virtual ESP32).",
  );
  await page.getByRole("button", { name: "Run" }).click();
  await page.keyboard.press("Alt+9");
  await expect(page.getByTestId("serial-output")).toContainText("Hello from the ESP32", {
    timeout: 30_000,
  });
  await page.unroute("http://localhost:3200/compile");
  await page.reload();
  await expect(page.getByTestId("code-status")).toHaveText(
    "Uploaded: A1 runs this sketch (70 KB for the virtual ESP32).",
  );
});

test("a sketch that misuses pins is told why", async ({ page }) => {
  await compilesTo(page, "pins");
  await page.goto("/studio#example=esp32-5v-signal");
  await expect(page.getByTestId("studio-canvas").locator(`[data-part="a1"]`)).toBeVisible();
  // The first Run compiles and uploads the sketch.
  await page.getByRole("button", { name: "Run" }).click();
  await expect(log(page)).toContainText("A1 pin IO34 can only read: GPIO 34 to 39 have no output", {
    timeout: 30_000,
  });
  await expect(log(page)).toContainText("A1 pin IO35 has no pull resistor");
  // A corrected sketch: what was wrong with the last one is not said again (owner test, Day 53).
  await page.unroute("http://localhost:3200/compile");
  await compilesTo(page, "blink");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByTestId("board-edit-sketch").click();
  const uploads = log(page).getByText(/and uploaded/);
  for (let n = 2; n <= 6; n++) {
    await page.getByTestId("code-upload").click();
    await expect(uploads).toHaveCount(n);
    await expect(log(page).getByText("the simulation starts again")).toHaveCount(n - 1);
  }
  await expect(log(page).getByText("A1 pin IO35 has no pull resistor")).toHaveCount(1);
  await expect(log(page)).toContainText("A1 pin IO6 belongs to the board's own flash memory");
});
