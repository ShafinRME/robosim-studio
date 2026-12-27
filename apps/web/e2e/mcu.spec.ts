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
  // Run loaded the edited R1: the edit's delayed restart must not start the run again (Day 36).
  await expect(log).not.toContainText("Circuit changed");
});

test("a sketch (.ino) is compiled by the compile service: errors on their lines, then it runs", async ({
  page,
}) => {
  // The compile service (ADR 031) answered here by the test; the page's CSP still applies, so the
  // call must go to the one origin connect-src allows (non-Vercel builds: http://localhost:3200).
  const bodies: unknown[] = [];
  let answer: "errors" | "compiled" = "errors";
  await page.route("http://localhost:3200/compile", async (route) => {
    bodies.push(route.request().postDataJSON());
    const headers = { "Access-Control-Allow-Origin": new URL(page.url()).origin };
    if (answer === "errors") {
      await route.fulfill({
        status: 422,
        headers,
        json: {
          ok: false,
          diagnostics: [
            {
              severity: "error",
              file: "My_Blink.ino",
              line: 3,
              column: 1,
              message: "expected ';' before '}' token",
              detail: "",
            },
            {
              severity: "error",
              file: "My_Blink.ino",
              line: 6,
              column: 3,
              message: "'blinkk' was not declared in this scope",
              detail: "",
            },
          ],
          log: "",
          board: "arduino-uno",
          toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
          cached: false,
          compileMs: 3094,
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
        board: "arduino-uno",
        toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
        cached: false,
        compileMs: 4598,
      },
    });
  });

  await open(page, "file");
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText(
    "From file (.hex or .ino)",
  );
  const input = page.getByTestId("board-program-input");
  const sketch = (text: string) => ({
    name: "My Blink.ino",
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  const log = page.getByRole("log", { name: "Studio messages" });

  await input.setInputFiles(sketch("void setup() {\n  pinMode(13, OUTPUT)\n}\n"));
  await expect(log).toContainText("A1: My Blink.ino has 2 errors; the program was not changed.");
  await expect(log).toContainText("My Blink.ino:3:1: error: expected ';' before '}' token");
  await expect(log).toContainText(
    "My Blink.ino:6:3: error: 'blinkk' was not declared in this scope",
  );
  await expect(page.getByTestId("board-program-file")).toHaveText("None loaded");
  // The service gets our board id and a file name it accepts; the person's name stays in messages.
  expect(bodies[0]).toEqual({
    board: "arduino-uno",
    files: [{ name: "My_Blink.ino", content: "void setup() {\n  pinMode(13, OUTPUT)\n}\n" }],
  });

  answer = "compiled";
  await input.setInputFiles(sketch("// fixed\n"));
  await expect(statusBar(page)).toContainText(
    "A1: My Blink.ino compiled in 4.6 s (0.2 KB of 32 KB flash).",
  );
  await expect(page.getByTestId("board-program-file")).toHaveText("My Blink.ino");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(d13(page)).toHaveText("4.682 V");
  await expect(d13(page)).toHaveText("0 V");
  await expect(log).not.toContainText("A1 pin");
  await page.getByRole("button", { name: "Stop" }).click();

  // The service cannot be reached: said plainly, the loaded program stays.
  await page.unroute("http://localhost:3200/compile");
  await page.route("http://localhost:3200/compile", (route) => route.abort("connectionrefused"));
  await input.setInputFiles(sketch("// again\n"));
  await expect(statusBar(page)).toContainText(
    "A1: My Blink.ino was not compiled. The compile service cannot be reached.",
  );
  await expect(page.getByTestId("board-program-file")).toHaveText("My Blink.ino");
});

test("PWM: the fade example dims the LED with analogWrite; the Inspector names duty and frequency", async ({
  page,
}) => {
  await page.goto("/studio#example=arduino-fade");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs.last()).toHaveText("Arduino: LED fade (PWM)");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText(
    "Fade, PWM on pin 9 (built-in)",
  );
  await page.getByRole("button", { name: "Run" }).click();
  // While a value between 1 and 254 is written, the timer drives D9: 490.2 Hz.
  const duty = page.locator('[data-readout="duty_D9"]');
  await expect(duty).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-readout="frequency_D9"]')).toHaveText("490.2 Hz");
  await expect(page.locator('[data-readout="analogWrite_D9"]')).toHaveText(/^\d+$/);
  await expect(page.locator('[data-readout="average_D9"]')).toBeVisible();
  // The LED glows dimmer than full (12.6 mA = 0.63) while it fades: the eye's average, not a
  // flicker between full and off.
  const glow = page.getByTestId("studio-canvas").locator('[data-led-glow="red"]');
  await expect
    .poll(async () => Number((await glow.getAttribute("data-level")) ?? "0"), { timeout: 20_000 })
    .toBeGreaterThan(0.1);
  await expect
    .poll(async () => Number((await glow.getAttribute("data-level")) ?? "1"), { timeout: 20_000 })
    .toBeLessThan(0.5);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("tone(): the melody example plays on a passive buzzer, heard at the note's frequency", async ({
  page,
}) => {
  await page.goto("/studio#example=arduino-melody");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs.last()).toHaveText("Arduino: Melody (tone)");
  const canvas = page.getByTestId("studio-canvas");
  await canvas.locator(`[data-part="bz1"]`).click();
  await page.getByRole("button", { name: "Run" }).click();
  // While a note plays: sound waves beside BZ1 and the pitch in the Inspector (C4 … C5).
  await expect(canvas.locator("[data-buzzer-sound]")).toHaveCount(1, { timeout: 20_000 });
  // The timer's notes (the core's prescaler and compare values): 262 Hz plays 262.6 Hz, and so on.
  const notes = [262.6, 294.8, 330.7, 349.2, 393.1, 440.1, 494.1, 523.0];
  const pitch = page.locator('[data-readout="pitch"]');
  await expect
    .poll(
      async () => {
        const hz = Number.parseFloat(
          (await pitch.textContent({ timeout: 1000 }).catch(() => "")) ?? "",
        );
        return notes.some((note) => Math.abs(note - hz) < 1);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("analogRead: the potentiometer example reads what the meter shows, and follows the knob", async ({
  page,
}) => {
  await page.goto("/studio#example=arduino-potentiometer");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs.last()).toHaveText("Arduino: Potentiometer (analogRead)");
  const canvas = page.getByTestId("studio-canvas");
  await canvas.locator(`[data-part="a1"]`).click();
  await expect(page.getByRole("combobox", { name: "Program" })).toHaveText(
    "Potentiometer on A0 (built-in)",
  );
  await page.getByRole("button", { name: "Run", exact: true }).click();
  // Half way: 512 of 1024, and the meter on the same wire agrees.
  const value = page.locator('[data-readout="analogRead_A0"]');
  await expect(value).toHaveText("512", { timeout: 20_000 });
  await expect(page.locator('[data-readout="sampled_A0"]')).toHaveText("2.5 V");
  await expect(canvas.locator("[data-reading]")).toHaveAttribute("data-reading", "2.500 V");
  await expect(page.locator('[data-readout="analogWrite_D9"]')).toHaveText("128");
  // The knob to the top while it runs: 5 V, 1023, the LED fully on (no PWM rows any more).
  await canvas.getByRole("slider").first().press("End");
  await expect(value).toHaveText("1023", { timeout: 20_000 });
  await expect(page.locator('[data-readout="analogWrite_D9"]')).toHaveCount(0);
  // 2.5 V on an analog input is fine: no HIGH-or-LOW warning in the Console.
  await expect(page.getByText(/a real chip may read it as HIGH or LOW/)).toHaveCount(0);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("the night light: less light on the sensor, more light from the LED", async ({ page }) => {
  await page.goto("/studio#example=arduino-night-light");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs.last()).toHaveText("Arduino: Night light (LDR)");
  const canvas = page.getByTestId("studio-canvas");
  await canvas.locator(`[data-part="a1"]`).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  // 100 lx: 853 of 1023, the LED at 255 - 853 / 4 = 42.
  const light = page.locator('[data-readout="analogRead_A0"]');
  const led = page.locator('[data-readout="analogWrite_D9"]');
  await expect(light).toHaveText("853", { timeout: 20_000 });
  await expect(led).toHaveText("42");
  // The light slider all the way down (darkness): almost no reading, the LED almost full.
  await canvas.getByRole("slider").first().press("Home");
  await expect
    .poll(async () => Number(await light.textContent()), { timeout: 20_000 })
    .toBeLessThan(100);
  await expect
    .poll(async () => Number((await led.textContent({ timeout: 1000 }).catch(() => "255")) ?? 0))
    .toBeGreaterThan(230);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("an OLED on I2C shows the program's text; a wrong address is explained (Day 42)", async ({
  page,
}) => {
  await page.goto("/studio#example=arduino-oled");
  const canvas = page.getByTestId("studio-canvas");
  const picture = canvas.locator('[data-part="ds1"] [data-oled]');
  await expect(canvas.locator('[data-part="ds1"]')).toBeVisible();
  await expect(picture).toHaveCount(0); // not running: the drawing only
  const run = page.getByRole("button", { name: "Run", exact: true });
  await run.click();
  await expect(picture).toHaveAttribute("data-oled", "on", { timeout: 20_000 });
  // The greeting starts at (10, 8) with an H; the counter is in rows 32 to 39.
  await expect(picture.locator("path").first()).toHaveAttribute("d", /^M10 8h1v1/);
  const counter = () => picture.locator("path").nth(1).getAttribute("d");
  await expect.poll(counter).toMatch(/M\d+ 3[2-8]h/);
  const before = await counter();
  await expect.poll(counter, { timeout: 20_000 }).not.toBe(before); // the seconds go on
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(picture).toHaveCount(0);

  await canvas.locator('[data-part="ds1"]').click();
  await page.getByRole("combobox", { name: "I2C address" }).click();
  await page.getByRole("option", { name: "0x3D" }).click();
  await run.click();
  await expect(
    page.getByText(/A1 calls 0x3C on I2C and nobody answers: DS1 is at 0x3D/).first(),
  ).toBeVisible({ timeout: 20_000 });
  await expect(picture).toHaveAttribute("data-oled", "off");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("an OLED on SPI shows the text at 8 MHz (Day 42)", async ({ page }) => {
  await page.goto("/studio#example=arduino-oled-spi");
  const canvas = page.getByTestId("studio-canvas");
  const picture = canvas.locator('[data-part="ds1"] [data-oled]');
  await expect(canvas.locator('[data-part="ds1"]')).toBeVisible();
  const run = page.getByRole("button", { name: "Run", exact: true });
  await run.click();
  await expect(picture).toHaveAttribute("data-oled", "on", { timeout: 20_000 });
  await expect(picture.locator("path").first()).toHaveAttribute("d", /^M10 8h1v1/);
  await canvas.locator('[data-part="a1"]').click({ position: { x: 60, y: 60 } });
  await expect(page.getByText("SPI clock (SCK)")).toBeVisible();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("a servo follows the knob (Day 43)", async ({ page }) => {
  await page.goto("/studio#example=arduino-servo");
  const canvas = page.getByTestId("studio-canvas");
  const angle = canvas.getByTestId("servo-angle-m1");
  await expect(canvas.locator('[data-part="m1"]')).toBeVisible();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(angle).toHaveText("45°", { timeout: 20_000 });
  await canvas.getByRole("slider").first().press("End");
  await expect(angle).toHaveText("180°", { timeout: 20_000 });
  await canvas.getByRole("slider").first().press("Home");
  await expect(angle).toHaveText("0°", { timeout: 20_000 });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

test("a text display shows two lines; a wrong address is explained (Day 43)", async ({ page }) => {
  await page.goto("/studio#example=arduino-lcd");
  const canvas = page.getByTestId("studio-canvas");
  const glass = canvas.locator('[data-part="ds1"] [data-lcd]');
  await expect(canvas.locator('[data-part="ds1"]')).toBeVisible();
  await expect(glass).toHaveCount(0); // not running: the drawing only
  const run = page.getByRole("button", { name: "Run", exact: true });
  await run.click();
  const shows = (seconds: number) =>
    expect(glass).toHaveAttribute("data-lcd-text", `Hello, RoboSim!\nSeconds: ${seconds}`, {
      timeout: 20_000,
    });
  await shows(1);
  await shows(2);
  await expect(glass).toHaveAttribute("data-lcd", "on");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(glass).toHaveCount(0);

  await canvas.locator('[data-part="ds1"]').click();
  await page.getByRole("combobox", { name: "I2C address" }).click();
  await page.getByRole("option", { name: "0x3F" }).click();
  await run.click();
  await expect(
    page.getByText(/A1 calls 0x27 on I2C and nobody answers: DS1 is at 0x3F/).first(),
  ).toBeVisible({ timeout: 20_000 });
  await expect(glass).toHaveAttribute("data-lcd-text", "\n");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
});

for (const [id, name] of [
  ["arduino-nano", "Arduino Nano"],
  ["arduino-mega", "Arduino Mega 2560"],
] as const) {
  test(`the button sketch runs on the ${name} as on the Uno (Day 44)`, async ({ page }) => {
    await page.goto(`/studio#example=${id}`);
    const canvas = page.getByTestId("studio-canvas");
    await canvas.locator('[data-part="a1"]').click();
    await expect(page.getByRole("combobox", { name: "Program" })).toHaveText("Button (built-in)");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(d13(page)).toHaveText("0 V", { timeout: 20_000 });
    // On a laptop's canvas the press pad must be there: it hides when the drawing is too small.
    const press = page.getByRole("button", { name: /SW1 — hold to press/ });
    const box = await press.boundingBox();
    if (!box) throw new Error("no button");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(page.locator('[data-readout="i_D13"]')).toHaveText("12.64 mA", {
      timeout: 20_000,
    });
    await page.mouse.up();
    await expect(d13(page)).toHaveText("0 V", { timeout: 20_000 });
    await page.getByRole("button", { name: "Stop", exact: true }).click();
  });
}
