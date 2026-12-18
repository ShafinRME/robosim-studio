import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { blinkProgram, toIntelHex } from "@robosim/core";
import { arduinoBlink, rsimFile } from "./circuit-file";

/** The Arduino Uno in the circuit (ADR 029): Blink, a program file, the board's reset button. */

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, program: "blink" | "file") {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(arduinoBlink(program)));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
}

const d13 = (page: Page) => page.locator('[data-readout="v_D13"]');
const statusBar = (page: Page) => page.getByRole("contentinfo", { name: "Status bar" });

test("Blink runs on the Uno in real time: D13 drives the LED, Reset board restarts it", async ({
  page,
}) => {
  await open(page, "blink");
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText("Blink (built-in)");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(statusBar(page)).toContainText("Circuit simulation from t = 0, real time.");
  // On for the first second: 5 V − 25 Ω × 12.6 mA.
  await expect(d13(page)).toHaveText("4.682 V");
  await expect(page.locator('[data-readout="i_D13"]')).toHaveText("12.64 mA");
  // The board's reset button: pins go back to inputs at once, then Blink starts again (on).
  await page.getByRole("button", { name: "Reset board" }).click();
  await expect(d13(page)).toHaveText("4.682 V");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Reset board" })).toBeDisabled();
});

test("a program file: checked when loaded, runs; a missing or damaged one is explained", async ({
  page,
}) => {
  await open(page, "file");
  await expect(page.getByTestId("board-program-file")).toHaveText("None loaded");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(statusBar(page)).toContainText(
    "A1 is set to run a program file, but none is loaded",
  );
  await page.getByRole("button", { name: "Stop" }).click();

  const input = page.getByTestId("board-program-input");
  await input.setInputFiles({
    name: "broken.hex",
    mimeType: "text/plain",
    buffer: Buffer.from(":100000000C943D000C943D000C943D000C943D007D\n:00000001FF\n"),
  });
  await expect(statusBar(page)).toContainText(
    "A1: broken.hex cannot be loaded. Checksum error in line 1: the file is damaged.",
  );
  await expect(page.getByTestId("board-program-file")).toHaveText("None loaded");

  const hex = readFileSync(resolve("../../docs/testing/files/blink-250ms.hex"));
  await input.setInputFiles({ name: "blink-250ms.hex", mimeType: "text/plain", buffer: hex });
  await expect(statusBar(page)).toContainText(
    "A1: blink-250ms.hex loaded (0.2 KB of 32 KB flash).",
  );
  await expect(page.getByTestId("board-program-file")).toHaveText("blink-250ms.hex");
  await expect(page.getByTestId("board-program-size")).toHaveText("0.2 KB of 32 KB");
  await page.getByRole("button", { name: "Run" }).click();
  // 250 ms Blink: D13 changes four times a second; both levels show within a second.
  await expect(d13(page)).toHaveText("4.682 V");
  await expect(d13(page)).toHaveText("0 V");
  await expect(d13(page)).toHaveText("4.682 V");
});

test("the test program file is the 250 ms Blink built from our own source", () => {
  const file = readFileSync(resolve("../../docs/testing/files/blink-250ms.hex"), "utf8");
  expect(file).toBe(toIntelHex(blinkProgram(250)));
});

test("Button + LED: D2 reads the button, D13 lights the LED; 10 Ω is reported once as harmful", async ({
  page,
}) => {
  await page.goto("/studio#example=arduino-button");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs.last()).toHaveText("Arduino: button and LED");
  const canvas = page.getByTestId("studio-canvas");
  await canvas.locator(`[data-part="a1"]`).click();
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText("Button (built-in)");
  await page.getByRole("button", { name: "Run" }).click();
  // Released: the 35 kΩ pull-up holds D2 HIGH, the program keeps D13 LOW.
  await expect(page.locator('[data-readout="v_D2"]')).toHaveText("5 V");
  await expect(d13(page)).toHaveText("0 V");

  const press = page.getByRole("button", { name: /SW1 — hold to press/ });
  const hold = async () => {
    const box = await press.boundingBox();
    if (!box) throw new Error("no button");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
  };
  await hold();
  await expect(d13(page)).toHaveText("4.682 V");
  await expect(page.locator('[data-readout="i_D13"]')).toHaveText("12.64 mA");
  await page.mouse.up();
  await expect(d13(page)).toHaveText("0 V");
  const log = page.getByRole("log", { name: "Studio messages" });
  await expect(log).not.toContainText("A1 pin");
  await page.getByRole("button", { name: "Stop" }).click();

  // R1 = 10 Ω: the pin would source far above its 40 mA absolute maximum.
  await canvas.locator(`[data-part="r1"]`).click();
  const resistance = page.getByRole("textbox", { name: "Resistance" });
  await resistance.fill("10");
  await resistance.press("Enter");
  await page.getByRole("button", { name: "Run" }).click();
  await hold();
  await expect(log).toContainText(
    /A1 pin D13 supplies \d+(\.\d+)? mA: above its 40 mA absolute maximum/,
  );
  await page.mouse.up();
  await hold(); // a second press: the same warning is not written again
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(log.getByText(/A1 pin D13 supplies/)).toHaveCount(1);
});
