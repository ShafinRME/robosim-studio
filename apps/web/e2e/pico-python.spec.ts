import { expect, test, type Page } from "@playwright/test";
import { picoCircuit, rsimFile } from "./circuit-file";

/** Python on the Pico (ADR 041): the prompt, the files in the Code panel, PWM and ADC. */

test.use({ viewport: { width: 1366, height: 768 } });

async function open(page: Page, program: "py-blink" | "none") {
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(picoCircuit(program)));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
}

const readout = (page: Page, key: string) => page.locator(`[data-readout="${key}"]`);
const output = (page: Page) => page.getByTestId("serial-output");
const run = (page: Page) => page.getByRole("button", { name: "Run", exact: true }).click();

test("the >>> prompt in the Serial Monitor: a line, a block, Ctrl+C and Ctrl+D", async ({
  page,
}) => {
  await open(page, "py-blink");
  await page.keyboard.press("Alt+9");
  await expect(page.getByTestId("serial-baud")).toHaveCount(0); // USB has none
  await run(page);
  await expect(page.getByTestId("serial-status")).toHaveText("USB · connected to MicroPython");
  const input = page.getByTestId("serial-input");
  await input.press("Control+c");
  await expect(output(page)).toContainText("KeyboardInterrupt");
  await expect(output(page)).toContainText(">>>");
  const say = async (line: string) => {
    await input.fill(line);
    await input.press("Enter");
    await expect(input).toHaveValue("");
  };
  await say("6 * 7");
  await expect(output(page)).toContainText(/>>> 6 \* 7\n42\n>>> /);
  await say("for i in range(2):");
  await expect(output(page)).toContainText(/\.\.\. {5}$/);
  await say("print('n', i)");
  await expect(output(page)).toContainText(/print\('n', i\)\n\.\.\. {5}$/);
  await say("");
  await expect(output(page)).toContainText(/n 0\nn 1\n>>> $/);
  await say("led.on(); outside.off()");
  await expect(readout(page, "boardLed")).toHaveText("100 %");
  await expect(readout(page, "v_GP15")).toHaveText("0 V");
  await page.getByTestId("serial-reboot").click();
  await expect(output(page)).toContainText("soft reboot");
});

test("main.py in the Code panel: write, upload, an error on its line, a second file", async ({
  page,
}) => {
  await open(page, "py-blink");
  await page.getByTestId("board-edit-sketch").click();
  await page.getByTestId("code-create-sketch").click();
  const code = page.locator(".cm-content");
  // It begins with the program the board has.
  await expect(code).toContainText("outside = Pin(15, Pin.OUT)");
  await expect(page.getByTestId("code-verify")).toHaveCount(0);
  await expect(page.getByTestId("code-status")).toContainText("A1 is set to another program");
  const write = async (text: string) => {
    await code.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    // Line by line, each from its first column: the editor would indent them once more.
    for (const [i, line] of text.split("\n").entries()) {
      if (i > 0) {
        await page.keyboard.press("Enter");
        await page.keyboard.press("Shift+Home");
        await page.keyboard.press("Shift+Home");
        await page.keyboard.press("Delete");
      }
      if (line) await page.keyboard.insertText(line);
    }
    await expect(code).toContainText(text.trimEnd().split("\n").at(-1)!);
  };
  await write("from machine import Pin\nled = Pin(15, Pin.OUT)\nled.value(1)\nprint(speeed)\n");
  await page.getByTestId("code-upload").click();
  await run(page);
  await expect(readout(page, "v_GP15")).toHaveText("3.067 V", { timeout: 20_000 });
  const problem = page.getByTestId("code-problem");
  await expect(problem).toContainText("NameError: name 'speeed' isn't defined");
  await expect(problem).toContainText("main.py:4");
  await expect(page.getByTestId("code-status")).toContainText("stopped with an error");
  await expect(page.locator(".cm-lintRange-error")).toHaveText("print");

  // A module of its own; Upload starts the running circuit again.
  await page.getByTestId("code-new-file").click();
  await page.getByTestId("code-file-name").fill("lamp");
  await page.getByTestId("code-file-name").press("Enter");
  await expect(page.getByTestId("code-file-tab")).toHaveText(["main.py", "lamp.py"]);
  await write("from machine import Pin\ndef off():\n    Pin(15, Pin.OUT).off()\n");
  await page.getByTestId("code-file-tab").first().click();
  await write("import lamp, time\nlamp.off()\nprint('done')\n");
  await expect(page.getByTestId("code-status")).toContainText("Edited since the start");
  await page.keyboard.press("Alt+u");
  await expect(page.getByTestId("code-status")).toHaveText("A1 runs these files.");
  await expect(readout(page, "v_GP15")).toHaveText("0 V", { timeout: 20_000 });
  await expect(problem).toHaveCount(0);
  await expect(page.locator(".cm-lintRange-error")).toHaveCount(0);

  // Saved with the project.
  await page.reload();
  await expect(page.getByTestId("code-file-tab")).toHaveText(["main.py", "lamp.py"]);
});

test("the knob example: ADC and PWM in the Inspector follow the slider", async ({ page }) => {
  await page.goto("/studio#example=pico-knob");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await run(page);
  await expect(readout(page, "analogRead_GP26")).toHaveText("32776", { timeout: 20_000 });
  await expect(readout(page, "duty_GP15")).toHaveText(/^50\.0\d %$/);
  await expect(readout(page, "frequency_GP15")).toHaveText("1 kHz");
  await page.keyboard.press("Alt+9");
  await expect(output(page)).toContainText("value:32776,mV:1650");
});
