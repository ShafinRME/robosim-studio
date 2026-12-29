import { expect, test, type Page } from "@playwright/test";

/** The Logic Analyzer (Day 45, ADR 040): the level of a board's pins over time. */

test.use({ viewport: { width: 1365, height: 768 } });
/** CI machines run the chip well below real time. */
const SLOW_MS = 30_000;

const row = (page: Page, pin: string) => page.getByTestId(`logic-row-${pin}`);
const status = (page: Page) => page.getByTestId("logic-status");

async function run(page: Page, example: string, start = true) {
  await page.goto(`/studio#example=${example}`);
  await expect(page.getByRole("tablist", { name: "Open projects" }).getByRole("tab")).toHaveCount(
    2,
  );
  await page.getByRole("tab", { name: "Logic", exact: true }).click();
  await expect(status(page)).toHaveText("Press Run: every pin is recorded.");
  if (start) await page.getByRole("button", { name: "Run", exact: true }).click();
}

test("reads a PWM signal: frequency, duty, one pulse, and the time between two cursors", async ({
  page,
}) => {
  await run(page, "arduino-potentiometer");
  // The knob at 50 %: analogWrite(9, 128).
  await expect(row(page, "D9")).toHaveText("490.2 Hz · 50.2 %", { timeout: SLOW_MS });
  await expect(status(page)).toHaveText("Live");

  // A click holds the picture and sets cursor A, Shift+click sets B: both on level changes.
  const timeline = page.getByTestId("logic-timeline");
  await timeline.scrollIntoViewIfNeeded();
  await page.getByTestId("logic-hold").click();
  await expect(status(page)).toHaveText("Held · still recording");
  const names = page.getByRole("list", { name: "Pins on the timeline" }).getByRole("listitem");
  const index = (await names.allInnerTexts()).findIndex((text) => text.startsWith("D9"));
  const box = (await timeline.boundingBox())!;
  const y = box.y + 28 * index + 14;
  await page.mouse.move(box.x + box.width / 2, y);
  await expect(page.getByTestId("logic-pulse")).toContainText(
    /^D9 (HIGH|LOW) for 1\.02 ms · period 2\.04 ms · 490\.2 Hz · 50\.2 % HIGH$/,
  );
  // Two level changes the same way are one period apart, to the clock cycle.
  const levelAt = async (x: number) => {
    await page.mouse.move(box.x + x, y);
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    return (await page.getByTestId("logic-pulse").innerText()).startsWith("D9 HIGH");
  };
  const rises: number[] = [];
  let high = await levelAt(40);
  for (let x = 44; x < box.width && rises.length < 2; x += 4) {
    const now = await levelAt(x);
    if (now && !high) rises.push(x - 2);
    high = now;
  }
  await page.mouse.click(box.x + rises[0]!, y);
  await expect(page.getByTestId("logic-cursors")).toContainText("A at");
  await page.keyboard.down("Shift");
  await page.mouse.click(box.x + rises[1]!, y);
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("logic-cursors")).toHaveText("A–B 2.04 ms · 490.2 Hz");

  // Paused, the cursors stay and it says so.
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(status(page)).toHaveText("Paused · held");
  await expect(page.getByTestId("logic-cursors")).toHaveText("A–B 2.04 ms · 490.2 Hz");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(status(page)).toHaveText("Held · still recording");

  // Back to the present; the recording stays after Stop.
  await page.getByTestId("logic-hold").click();
  await expect(status(page)).toHaveText("Live");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(status(page)).toHaveText("Stopped · the last run");
  await expect(row(page, "D9")).toHaveText("490.2 Hz · 50.2 %");
});

test("the pins as they are now, and which of them the timeline shows", async ({ page }) => {
  await run(page, "arduino-button");
  await page.getByRole("radio", { name: "Pins" }).click();
  await expect(page.getByTestId("logic-pin-D2")).toHaveText("D2PULL-UPHIGH", { timeout: SLOW_MS });
  await expect(page.getByTestId("logic-pin-D13")).toHaveText("D13OUTLOW");
  await expect(page.getByTestId("logic-pin-D7")).toHaveText("D7INLOW");

  await page.getByTestId("logic-pin-D7").click();
  await page.getByTestId("logic-pin-D13").click();
  await page.getByRole("radio", { name: "Timeline" }).click();
  const names = page.getByRole("list", { name: "Pins on the timeline" }).getByRole("listitem");
  await expect(names).toHaveText([/^D2/, /^D7/]);
  await page.getByRole("radio", { name: "Pins" }).click();
  await page.getByRole("button", { name: "Pins in use" }).click();
  await page.getByRole("radio", { name: "Timeline" }).click();
  await expect(names).toHaveText([/^D2/, /^D13/]);
});

test("a layout saved under the tab's older name shows today's", async ({ page }) => {
  await page.goto("/studio");
  await expect(page.getByRole("tab", { name: "Logic", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Analysis", exact: true }).click();
  const saved = () =>
    page.evaluate(() => Object.keys(localStorage).find((k) => localStorage[k].includes('"Logic"')));
  await expect.poll(saved).toBeTruthy();
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage))
      localStorage[k] = String(localStorage[k]).replaceAll('"Logic"', '"Logic Analyzer"');
  });
  await page.goto("about:blank");
  await page.goto("/studio");
  await expect(page.getByRole("tab", { name: "Logic", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Logic Analyzer", exact: true })).toHaveCount(0);
});

test("steps from one change of the PWM pin to the next, and pauses exactly there", async ({
  page,
}) => {
  await run(page, "arduino-potentiometer");
  await expect(row(page, "D9")).toHaveText("490.2 Hz · 50.2 %", { timeout: SLOW_MS });
  // Only D9 on the timeline, so that nothing else stops it.
  await page.getByRole("radio", { name: "Pins" }).click();
  await page.getByTestId("logic-pin-D1").click();
  await page.getByRole("radio", { name: "Timeline" }).click();

  const levels: string[] = [];
  for (let k = 0; k < 3; k++) {
    const before = await status(page).innerText();
    await page.getByTestId("logic-next").click();
    await expect(status(page)).not.toHaveText(before);
    await expect(status(page)).toHaveText(/^D9 went (HIGH|LOW) at [\d.]+ m?s$/);
    levels.push((await status(page).innerText()).split(" ")[2]!);
  }
  expect(levels[0]).toBe(levels[2]);
  expect(levels[0]).not.toBe(levels[1]);
  // The cursors mark this change and the one before: half a period at 50 %.
  await expect(page.getByTestId("logic-cursors")).toHaveText(/^A–B 1\.0[12]\d? ms/);
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
  // Run goes on from there.
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(status(page)).toHaveText("Live");
});

test("standing at a change of Blink, the LED shines as its pin is at that moment", async ({
  page,
}) => {
  await run(page, "arduino-blink", false);
  const glow = page.getByTestId("studio-canvas").locator("[data-led-glow]");
  for (const level of ["HIGH", "LOW", "HIGH", "LOW"]) {
    await page.getByTestId("logic-next").click();
    await expect(status(page)).toContainText(`D13 went ${level}`, { timeout: SLOW_MS });
    await expect(glow).toHaveCount(level === "HIGH" ? 1 : 0);
  }
});
