import { expect, test, type Page } from "@playwright/test";
import { BLINK_SKETCH, blinkProgram, builtInProgram, toIntelHex } from "@robosim/core";

/** The Code panel (ADR 032): sketches saved with the project, errors on their lines, Upload. */

test.use({ viewport: { width: 1366, height: 768 } });

const tabs = (page: Page) => page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
const log = (page: Page) => page.getByRole("log", { name: "Studio messages" });
const editor = (page: Page) => page.locator(".cm-content");
const activeLine = (page: Page) => page.locator(".cm-activeLine");
const fileTabs = (page: Page) => page.getByTestId("code-file-tab");
/** Waits for the chip on slow CI machines (it can run at a few percent of real time there). */
const SLOW_MS = 20_000;

/**
 * Which blink the board runs: the uploaded sketch switches D13 every 0.25 s, the built-in Blink
 * every 1 s. The circuit is paused and D13 and the circuit time are read once both have settled, so
 * a slow browser cannot pair a late reading with a later time. A pause near an edge of either blink,
 * or where both agree, says nothing: run a little longer and try again.
 */
async function blinkHalfPeriod(page: Page): Promise<number> {
  const read = () =>
    page.evaluate(() => ({
      d13: document.querySelector('[data-readout="v_D13"]')?.textContent ?? "",
      time: document.querySelector('[data-testid="sim-time"]')?.textContent ?? "",
    }));
  for (let attempt = 0; attempt < 20; attempt++) {
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    let sample = await read();
    for (;;) {
      await page.waitForTimeout(400);
      const again = await read();
      if (again.d13 === sample.d13 && again.time === sample.time) break;
      sample = again;
    }
    const match = /^t ([0-9.]+) (ms|s)/.exec(sample.time.trim());
    if (!match) throw new Error(`no simulation time shown: ${sample.time}`);
    const t = Number(match[1]) / (match[2] === "ms" ? 1000 : 1);
    const near = (half: number) => Math.abs(t / half - Math.round(t / half)) * half < 0.03;
    const on = (half: number) => Math.floor(t / half) % 2 === 0;
    if (!near(0.25) && !near(1) && on(0.25) !== on(1)) {
      expect(["4.682 V", "0 V"]).toContain(sample.d13);
      return (sample.d13 === "4.682 V") === on(0.25) ? 0.25 : 1;
    }
    await page.getByRole("button", { name: "Run" }).click();
    await page.waitForTimeout(150 + 50 * attempt);
  }
  throw new Error("the circuit never paused where the two blinks differ");
}

/** Opens the Blink example and its sketch through the Inspector. */
async function openBlink(page: Page) {
  await page.goto("/studio#example=arduino-blink");
  await expect(tabs(page).last()).toHaveText("Arduino: Blink");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByTestId("board-edit-sketch").click();
  await expect(fileTabs(page)).toHaveText(["Blink.ino"]);
  await expect(editor(page)).toContainText("digitalWrite(LED, HIGH);");
}

type Answer = "errors" | "compiled";

/** Answers the compile service (the page's CSP still applies: the one allowed origin). */
async function compileService(page: Page, answer: () => Answer, bodies: unknown[]) {
  await page.route("http://localhost:3200/compile", async (route) => {
    bodies.push(route.request().postDataJSON());
    const headers = { "Access-Control-Allow-Origin": new URL(page.url()).origin };
    const common = {
      board: "arduino-uno",
      toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
      cached: false,
      compileMs: 2100,
    };
    if (answer() === "errors") {
      await route.fulfill({
        status: 422,
        headers,
        json: {
          ok: false,
          log: "",
          ...common,
          diagnostics: [
            {
              severity: "error",
              file: "Blink.ino",
              line: 11,
              column: 3,
              message: "'delay' was not declared in this scope",
              detail: "",
            },
            {
              severity: "note",
              file: "Blink.ino",
              line: 11,
              column: 3,
              message: "suggested alternative: 'delay_ms'",
              detail: "",
            },
          ],
        },
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers,
      json: {
        ok: true,
        hex: toIntelHex(blinkProgram(250)),
        memory: { flash: 210, flashMax: 32256, ram: 0, ramMax: 2048 },
        diagnostics: [],
        ...common,
      },
    });
  });
}

test("a sketch: errors marked on their lines, a click goes there, Upload runs it, it is saved", async ({
  page,
}) => {
  test.setTimeout(90_000); // compile, run, reload, run again
  let answer: Answer = "errors";
  const bodies: unknown[] = [];
  await compileService(page, () => answer, bodies);
  await openBlink(page);
  await expect(page.getByTestId("code-status")).toContainText("Not uploaded yet.");

  // Verify: the sketch goes to the service as saved; the error is marked where the compiler said.
  await page.getByTestId("code-verify").click();
  await expect(log(page)).toContainText("A1: 1 error in the sketch; fix it and verify again.");
  expect(bodies[0]).toEqual({
    board: "arduino-uno",
    files: [{ name: "Blink.ino", content: BLINK_SKETCH }],
  });
  const problem = page.getByTestId("code-problem");
  await expect(problem).toHaveText(
    /Blink\.ino:11:3'delay' was not declared in this scope \(suggested alternative: 'delay_ms'\)/,
  );
  await expect(page.locator(".cm-lintRange-error")).toHaveText("delay");
  await expect(page.locator(".cm-lint-marker-error")).toHaveCount(1);

  // A click on the problem puts the cursor on that line, in the editor.
  await editor(page).locator(".cm-line").first().click();
  await expect(activeLine(page)).toContainText("// Blink");
  await problem.click();
  await expect(activeLine(page)).toHaveText("  delay(1000);");
  await expect(editor(page)).toBeFocused();

  // So does a click on the compiler's line in the Console, from another panel.
  await page.getByRole("tab", { name: "Canvas" }).click();
  await page
    .getByTestId("console-source")
    .filter({ hasText: "Blink.ino:11:3: error: 'delay' was not declared in this scope" })
    .click();
  await expect(fileTabs(page)).toHaveText(["Blink.ino"]);
  await expect(activeLine(page)).toHaveText("  delay(1000);");

  // Upload: the program is saved with the sketch, the board runs it.
  answer = "compiled";
  await page.getByTestId("code-upload").click();
  await expect(log(page)).toContainText(
    "A1: Blink.ino compiled in 2.1 s and uploaded (0.2 KB of 32 KB flash).",
  );
  await expect(page.getByTestId("code-status")).toHaveText(
    "Uploaded: A1 runs this sketch (0.2 KB of 32 KB flash).",
  );
  await expect(page.getByTestId("code-problems")).toBeHidden();
  await page.getByRole("tab", { name: "Canvas" }).click();
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText("Sketch (Code panel)");
  await page.getByRole("button", { name: "Run" }).click();
  // The uploaded program switches D13 off after 250 ms of the chip's time; the built-in Blink would
  // keep it on for a full second. (CI machines run the chip well below real time: long waits.)
  const d13 = page.locator('[data-readout="v_D13"]');
  await expect(d13).toHaveText("4.682 V", { timeout: SLOW_MS });
  expect(await blinkHalfPeriod(page)).toBe(0.25);
  await page.getByRole("button", { name: "Stop", exact: true }).click();

  // Saved with the project: after a reload the sketch and its upload are still there.
  await page.reload();
  await expect(tabs(page).last()).toHaveText("Arduino: Blink");
  await page.getByRole("tab", { name: "Code" }).click();
  await expect(editor(page)).toContainText("digitalWrite(LED, HIGH);");
  await expect(page.getByTestId("code-status")).toHaveText(
    "Uploaded: A1 runs this sketch (0.2 KB of 32 KB flash).",
  );
  await page.getByRole("tab", { name: "Canvas" }).click();
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByRole("button", { name: "Run" }).click();
  // The saved upload runs (a board without one would warn and leave D13 an input, at 0 V).
  await expect(d13).toHaveText("4.682 V", { timeout: SLOW_MS });
  await expect(log(page)).toContainText("Circuit simulation from t = 0");
  await expect(log(page)).not.toContainText("has not been uploaded");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("file tabs: add a header, refuse a clashing name, rename, delete, Undo brings it back", async ({
  page,
}) => {
  await openBlink(page);
  await page.getByTestId("code-new-file").click();
  await page.getByTestId("code-file-name").fill("motor");
  await page.getByTestId("code-file-name").press("Enter");
  await expect(fileTabs(page)).toHaveText(["Blink.ino", "motor.h"]);
  await expect(editor(page)).toContainText("#pragma once");

  await fileTabs(page).filter({ hasText: "motor.h" }).dblclick();
  await page.getByTestId("code-file-name").fill("blink.ino");
  await expect(page.getByTestId("code-name-problem")).toHaveText(
    "The sketch already has a file called blink.ino.",
  );
  await page.getByTestId("code-file-name").fill("drive.h");
  await page.getByTestId("code-file-name").press("Enter");
  await expect(fileTabs(page)).toHaveText(["Blink.ino", "drive.h"]);

  await page.getByRole("button", { name: "Delete drive.h" }).click();
  await expect(fileTabs(page)).toHaveText(["Blink.ino"]);
  await expect(log(page)).toContainText("A1: drive.h deleted. Undo (Ctrl+Z) brings it back.");
  await page.getByTestId("code-panel").getByTestId("code-status").click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.getByRole("menuitem", { name: /^Undo/ }).click();
  await expect(fileTabs(page)).toHaveText(["Blink.ino", "drive.h"]);
});

test("in the editor, Ctrl+/ comments the line and Alt+R verifies; elsewhere Ctrl+/ shows the keys", async ({
  page,
}) => {
  const bodies: unknown[] = [];
  await compileService(page, () => "compiled", bodies);
  await openBlink(page);
  await editor(page).locator(".cm-line").nth(5).click(); // "  pinMode(LED, OUTPUT);"
  await page.keyboard.press("ControlOrMeta+/");
  await expect(activeLine(page)).toHaveText("  // pinMode(LED, OUTPUT);");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeHidden();
  await page.keyboard.press("Alt+r");
  await expect(log(page)).toContainText("A1: Blink.ino compiled in 2.1 s (0.2 KB of 32 KB flash).");
  expect(bodies).toHaveLength(1);
  await page.getByTestId("code-status").click();
  await page.keyboard.press("ControlOrMeta+/");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
});

test("Upload shows how far the compile is, until the answer comes (Day 42)", async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("http://localhost:3200/compile", async (route) => {
    await held;
    await route.abort("connectionrefused");
  });
  await page.goto("/studio#example=arduino-oled");
  await expect(page.getByTestId("studio-canvas").locator('[data-part="a1"]')).toBeVisible();
  await page.getByRole("tab", { name: "Code", exact: true }).click();
  const bar = page.getByRole("progressbar", { name: "Compiling" });
  await expect(page.getByTestId("code-upload")).toBeEnabled();
  await expect(bar).toHaveCount(0);
  await page.getByTestId("code-upload").click();
  const percent = async () => Number(await bar.getAttribute("aria-valuenow"));
  await expect.poll(percent).toBeGreaterThan(5);
  const before = await percent();
  await expect.poll(percent).toBeGreaterThan(before);
  await expect(page.getByTestId("code-status")).toContainText(/Compiling and uploading….*≈ \d+ %/);
  answer();
  await expect(bar).toHaveCount(0);
});

test("the Libraries window adds #include lines and opens an example (Day 43)", async ({ page }) => {
  await openBlink(page);
  const status = page.getByTestId("code-status");
  await page.getByTestId("code-libraries").click();
  const dialog = page.getByRole("dialog", { name: "Arduino libraries" });
  await expect(dialog.getByRole("list", { name: "Libraries" }).getByRole("listitem")).toHaveCount(
    14,
  );
  await dialog.getByRole("textbox", { name: "Search libraries" }).fill("text display i2c");
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Add LiquidCrystal_I2C to the sketch" }).click();
  await expect(
    dialog.getByRole("button", { name: "LiquidCrystal_I2C is in Blink.ino" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(log(page)).toContainText("A1: LiquidCrystal_I2C added to Blink.ino.");
  await expect(editor(page)).toContainText("#include <Wire.h>#include <LiquidCrystal_I2C.h>");
  // One undo step, apart from typing.
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Undo/ }).click();
  await expect(editor(page)).not.toContainText("LiquidCrystal_I2C");
  await expect(status).toContainText("Not uploaded yet");

  // An example opens in its own tab, its sketch in the Code panel; Blink stays.
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("Arduino libraries");
  await page.keyboard.press("Enter");
  await dialog.getByRole("button", { name: "Open the example of Bounce2" }).click();
  await expect(dialog).toBeHidden();
  await expect(tabs(page)).toHaveText(["Untitled", "Arduino: Blink", "Library: Bounce2 (button)"]);
  await expect(fileTabs(page)).toHaveText(["BounceButton.ino"]);
  await expect(editor(page)).toContainText("#include <Bounce2.h>");
});

test("Upload compiles for the board that is there: a Mega (Day 44)", async ({ page }) => {
  const mega = "arduino-mega-2560";
  const boards: unknown[] = [];
  await page.route("http://localhost:3200/compile", async (route) => {
    boards.push((route.request().postDataJSON() as { board: string }).board);
    await route.fulfill({
      status: 200,
      headers: { "Access-Control-Allow-Origin": new URL(page.url()).origin },
      json: {
        ok: true,
        board: mega,
        toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
        cached: false,
        compileMs: 2100,
        hex: builtInProgram("blink")!.hex(mega),
        memory: { flash: 1536, flashMax: 253952, ram: 9, ramMax: 8192 },
        diagnostics: [],
      },
    });
  });
  await page.goto("/studio#example=arduino-mega");
  await page.getByTestId("studio-canvas").locator('[data-part="a1"]').click();
  await page.getByTestId("board-edit-sketch").click();
  await expect(fileTabs(page)).toHaveText(["Button.ino"]);
  await page.getByTestId("code-upload").click();
  await expect(page.getByTestId("code-status")).toContainText("of 256 KB flash).");
  expect(boards).toEqual([mega]);
  // The program it sent back runs on the Mega: Blink, D13 HIGH for the first second.
  await page.getByRole("tab", { name: "Canvas" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator('[data-readout="i_D13"]')).toHaveText("12.64 mA", { timeout: SLOW_MS });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("Run compiles and uploads a sketch that is not on the board yet; one with an error does not start (Day 49)", async ({
  page,
}) => {
  const answers = ["errors", "ok"];
  let asked = 0;
  await page.route("http://localhost:3200/compile", async (route) => {
    const headers = { "Access-Control-Allow-Origin": new URL(page.url()).origin };
    const common = {
      board: "arduino-uno",
      toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
      cached: false,
      compileMs: 10,
    };
    if (answers[asked++] === "errors") {
      await route.fulfill({
        status: 422,
        headers,
        json: { ok: false, log: "", ...common, diagnostics: [] },
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers,
      json: {
        ok: true,
        hex: toIntelHex(blinkProgram(250)),
        memory: { flash: 210, flashMax: 32256, ram: 0, ramMax: 2048 },
        diagnostics: [],
        ...common,
      },
    });
  });
  await page.goto("/studio#example=arduino-traffic-light");
  await expect(page.getByTestId("studio-canvas").locator(`[data-part="a1"]`)).toBeVisible();
  const run = page.getByRole("button", { name: "Run", exact: true });
  await run.click();
  await expect(page.getByText("Not started: A1 has no program yet.").first()).toBeVisible();
  await expect(run).toBeVisible();

  await run.click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  expect(asked).toBe(2);
  // The next run has the program: nothing to compile.
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await run.click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  expect(asked).toBe(2);
});
