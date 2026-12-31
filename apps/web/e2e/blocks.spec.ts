import { expect, test, type Page } from "@playwright/test";

/** Block coding (ADR 043): the Blocks view, its C++, and what the project keeps of both. */

test.use({ viewport: { width: 1366, height: 900 } });
test.setTimeout(60_000);

/** Blockly comes with the first look at the blocks: on a busy machine that takes a while. */
const LOADED = { timeout: 25_000 };

const editor = (page: Page) => page.getByTestId("blocks-editor");
/** The C++ beside the blocks. */
const code = (page: Page) => page.getByTestId("blocks-code").locator(".cm-content");
/** A block on the workspace (not one in the toolbox's drawer). */
const block = (page: Page, id: string) =>
  editor(page).locator(`.blocklyBlockCanvas [data-id="${id}"]`).first();
const side = (page: Page, name: "Blocks" | "C++") =>
  page.getByRole("radiogroup", { name: "Language" }).getByRole("radio", { name }).click();

/** The Uno of the Blink example with a new block program. */
async function startBlocks(page: Page, opening = () => {}) {
  await page.goto("/studio#example=arduino-blink");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByTestId("board-edit-sketch").click();
  opening();
  await side(page, "Blocks");
  await expect(page.getByTestId("code-panel")).toContainText("Blink.ino is written in C++");
  await page.getByTestId("code-start-blocks").click();
  await expect(code(page)).toContainText("digitalWrite(LED_BUILTIN, HIGH);");
  await expect(block(page, "program")).toBeVisible(LOADED);
}

/** Clicks a block's own edge, where no field is. */
async function choose(page: Page, id: string) {
  const box = (await block(page, id).locator("> .blocklyPath").boundingBox())!;
  await page.mouse.click(box.x + 4, box.y + 14);
}

/** Drags the first block of its kind out of the toolbox, to just under the connection of `below`. */
async function drag(page: Page, category: string, text: string, below: string) {
  await editor(page).locator(".blocklyToolboxCategory", { hasText: category }).click();
  const source = editor(page)
    .locator(".blocklyFlyout .blocklyDraggable", { hasText: text })
    .first();
  const from = (await source.boundingBox())!;
  const target = (await block(page, below).locator("> .blocklyPath").boundingBox())!;
  await page.mouse.move(from.x + 8, from.y + 12);
  await page.mouse.down();
  await page.mouse.move(target.x + 60, target.y + 60, { steps: 8 });
  await page.mouse.move(target.x + 10, target.y + target.height + 10, { steps: 8 });
  await page.mouse.up();
}

test("blocks become C++: a value, a new block, a variable; Undo takes them back one by one", async ({
  page,
}) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.hostname !== "localhost") outside.push(url.href);
  });
  const problems: string[] = [];
  // From here on: what a browser says about the page itself (WebGL, headers) is not about blocks.
  await startBlocks(page, () =>
    page.on("console", (message) => {
      if (message.type() === "error" || /blockly/i.test(message.text()))
        problems.push(message.text());
    }),
  );

  // A number in a block.
  await block(page, "wait-1").locator(".blocklyEditableField").first().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("0.2");
  await page.keyboard.press("Enter");
  await expect(code(page)).toContainText("delay(200);");

  // A block from the toolbox, at the end of the program.
  await drag(page, "Pins", "dim pin", "wait-2");
  await expect(code(page)).toContainText("analogWrite(9, 128);");
  await expect(code(page)).toContainText("}");

  // The toolbox's drawer is gone, with its scrollbar.
  for (const scrollbar of await editor(page).locator(".blocklyFlyoutScrollbar").all())
    await expect(scrollbar).toBeHidden();

  // A variable: named in the studio's own window.
  await editor(page).locator(".blocklyToolboxCategory", { hasText: "Variables" }).click();
  await editor(page).locator(".blocklyFlyoutButton").click();
  await page.getByTestId("blocks-name").fill("my speed");
  await page.getByRole("button", { name: "OK" }).click();
  await drag(page, "Variables", "change", "wait-1");
  await expect(code(page)).toContainText("long my_speed = 0;  // my speed");
  await expect(code(page)).toContainText("my_speed += 1;");

  // One history for the circuit and the program.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(code(page)).not.toContainText("my_speed");
  await expect(code(page)).toContainText("analogWrite(9, 128);");
  await page.keyboard.press("ControlOrMeta+y");
  await expect(code(page)).toContainText("my_speed += 1;");

  expect(outside).toEqual([]);
  expect(problems).toEqual([]);
});

test("Delete takes the chosen block, never a part of the circuit, and never the program itself", async ({
  page,
}) => {
  await startBlocks(page);
  await choose(page, "wait-2");
  await page.keyboard.press("Delete");
  await expect(block(page, "wait-2")).toHaveCount(0);
  await choose(page, "program");
  await page.keyboard.press("Delete");
  await expect(block(page, "program")).toBeVisible();
  await page.getByRole("tab", { name: "Canvas" }).click();
  for (const part of ["a1", "r1", "led1"])
    await expect(page.getByTestId("studio-canvas").locator(`[data-part="${part}"]`)).toBeVisible();
});

test("Upload compiles what the blocks say; a reload keeps them; Edit as C++ makes it ordinary", async ({
  page,
}) => {
  const sent: string[] = [];
  await page.route("http://localhost:3200/compile", async (route) => {
    const { files } = route.request().postDataJSON() as { files: { content: string }[] };
    sent.push(files.map((file) => file.content).join());
    await route.fulfill({
      status: 422,
      headers: { "Access-Control-Allow-Origin": new URL(page.url()).origin },
      json: {
        ok: false,
        board: "arduino-uno",
        toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
        cached: false,
        compileMs: 10,
        diagnostics: [],
        log: "",
      },
    });
  });
  await startBlocks(page);
  await page.getByTestId("code-upload").click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toContain("// Made with blocks in RoboSim Studio.");
  expect(sent[0]).toContain("  digitalWrite(LED_BUILTIN, LOW);\n  delay(500);\n}");

  await page.waitForTimeout(1500); // the project is saved in the browser after a pause
  await page.reload();
  await expect(block(page, "led-off")).toBeVisible(LOADED);

  // Its C++ is there to read, not to type in, until it is made an ordinary sketch.
  await side(page, "C++");
  const text = page.locator(".cm-content");
  await expect(text).toHaveAttribute("aria-readonly", "true");
  await expect(page.getByTestId("code-new-file")).toHaveCount(0);
  await page.getByTestId("code-drop-blocks").click();
  await expect(page.getByTestId("code-new-file")).toBeVisible();
  await text.click();
  await page.keyboard.type("// mine ");
  await expect(text).toContainText("// mine");
  await side(page, "Blocks");
  await expect(page.getByTestId("code-panel")).toContainText("Typed code cannot be turned into");
});

test("a hint and a compiler's error stand on the block they are about", async ({ page }) => {
  await page.route("http://localhost:3200/compile", async (route) => {
    const { files } = route.request().postDataJSON() as { files: { content: string }[] };
    const line =
      files[0]!.content.split("\n").findIndex((text) => text.includes("analogWrite")) + 1;
    const found = {
      severity: "error",
      file: "Knob.ino",
      line,
      column: 3,
      message: "no such thing",
      detail: "",
    };
    await route.fulfill({
      status: 422,
      headers: { "Access-Control-Allow-Origin": new URL(page.url()).origin },
      json: {
        ...{ ok: false, board: "arduino-uno", cached: false, compileMs: 10 },
        toolchain: { cli: "1.6.0", core: "arduino:avr@1.8.8" },
        diagnostics: [found],
        log: "",
      },
    });
  });
  await page.goto("/studio#example=blocks-knob");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByTestId("board-edit-sketch").click();
  const sign = block(page, "dim").locator("> .blocklyWarningIcon, > .blocklyIconGroup");
  await expect(block(page, "dim")).toBeVisible(LOADED);
  await expect(sign).toHaveCount(0);
  const bubble = editor(page).locator(".blocklyTextBubble");

  // On an Uno a servo takes the timer that dims pin 9.
  await drag(page, "Servo", "turn the servo", "pause");
  await expect(sign).toHaveCount(1);
  // Bright without the mouse on it, and in words under the blocks (owner's final test).
  await page.mouse.move(5, 5);
  await expect(sign).toHaveCSS("opacity", "1");
  const hint = page.getByTestId("blocks-hints").getByRole("button");
  await expect(hint).toHaveText(/needs the timer that dims pin 9\. These still dim: 3, 5, 6, 11\./);
  await hint.click();
  await expect(block(page, "dim")).toHaveClass(/blocklySelected/);
  await sign.click();
  await expect(bubble).toContainText("needs the timer");

  await page.getByTestId("code-upload").click();
  await expect(page.getByTestId("code-problem")).toContainText("no such thing");
  await expect(bubble).toContainText("The compiler says:");
  // The list leads to the block, not away from the blocks.
  await page.getByTestId("code-problem").click();
  await expect(block(page, "dim")).toHaveClass(/blocklySelected/);
  await expect(editor(page)).toBeVisible();
});

test("the blocks work from the keyboard", async ({ page }) => {
  await startBlocks(page);
  await choose(page, "led-on");
  await page.keyboard.press("ArrowDown");
  await expect(block(page, "wait-1")).toHaveClass(/blocklySelected/);
  await page.keyboard.press("Delete");
  await expect(block(page, "wait-1")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(block(page, "wait-1")).toBeVisible();
});

test("the studio opens without Blockly; it comes with the Blocks view", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.request().resourceType() !== "script") return;
    const body = await response.text().catch(() => "");
    if (body.includes("blocklyToolboxCategory")) scripts.push(response.url());
  });
  await page.goto("/studio#example=arduino-blink");
  await page.getByTestId("studio-canvas").locator(`[data-part="a1"]`).click();
  await page.getByTestId("board-edit-sketch").click();
  await expect(page.locator(".cm-content")).toContainText("void loop()");
  expect(scripts).toEqual([]);
});
