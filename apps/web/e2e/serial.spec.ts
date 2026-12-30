import { expect, test, type Page } from "@playwright/test";

/** The Serial Monitor (ADR 033): a board's sketch prints, the person answers. */

test.use({ viewport: { width: 1366, height: 768 } });

const tabs = (page: Page) => page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
const output = (page: Page) => page.getByTestId("serial-output");
/** The chip runs well below real time on CI machines. */
const SLOW_MS = 20_000;

test("the Serial echo example greets in the Serial Monitor and answers what is typed", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/studio#example=arduino-serial");
  await expect(tabs(page).last()).toHaveText("Arduino: Serial Monitor");
  await page.getByRole("tab", { name: "Serial Monitor", exact: true }).click();
  await expect(page.getByTestId("serial-status")).toHaveText(
    "Not running: press Run to start the program.",
  );
  // Sending before Run explains why nothing went.
  await page.getByTestId("serial-input").fill("early");
  await page.getByTestId("serial-send").click();
  await expect(page.getByTestId("serial-hint")).toHaveText(
    "Nothing was sent: the circuit is not running. Press Run first.",
  );

  await page.getByRole("button", { name: "Run" }).click();
  await expect(output(page)).toContainText(
    "Hello from the Uno! Type a message and press Send: I send it back.",
    { timeout: SLOW_MS },
  );
  await expect(page.getByTestId("serial-status")).toHaveText(
    "Serial.begin(9600) · sending and receiving",
  );
  // The Console (a tab of the same group) says where the text is.
  await page.getByRole("tab", { name: "Console", exact: true }).click();
  await expect(page.getByRole("log", { name: "Studio messages" })).toContainText(
    "A1 sends on its serial port: its text is in the Serial Monitor",
  );
  await page.getByRole("tab", { name: "Serial Monitor", exact: true }).click();

  // Typed text goes to the sketch, which sends it back; the box empties.
  await page.getByTestId("serial-input").fill("hi there");
  await page.getByTestId("serial-input").press("Enter");
  await expect(page.getByTestId("serial-input")).toHaveValue("");
  await expect(output(page)).toContainText("hi there", { timeout: SLOW_MS });
  // ↑ brings the last message back.
  await page.getByTestId("serial-input").press("ArrowUp");
  await expect(page.getByTestId("serial-input")).toHaveValue("hi there");

  // The wrong baud rate: a warning and a one-click fix.
  await page.getByTestId("serial-baud").click();
  await page.getByRole("option", { name: "115200 baud" }).click();
  await expect(page.getByTestId("serial-mismatch")).toContainText(
    "The sketch sends at 9600 baud and the monitor listens at 115200",
  );
  await page.getByRole("button", { name: "Use 9600" }).click();
  await expect(page.getByTestId("serial-mismatch")).toBeHidden();
  await expect(page.getByTestId("serial-baud")).toHaveText("9600 baud");

  // Clear empties the output; it stays empty after Stop.
  await page.getByTestId("serial-clear").click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(output(page)).toHaveText(
    "Output of Serial.print appears here while the circuit runs.",
  );
});

test("the Serial Plotter draws the named curves of the plotter example; pause and hide", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/studio#example=arduino-plotter");
  await expect(tabs(page).last()).toHaveText("Arduino: Serial Plotter");
  await page.getByRole("tab", { name: "Serial Plotter", exact: true }).click();
  await expect(page.getByTestId("plotter-status")).toHaveText(
    "Not running: press Run to start the program.",
  );
  await page.getByRole("button", { name: "Run" }).click();
  const legend = page.getByTestId("plotter-legend");
  await expect(legend.getByRole("button")).toHaveText([/^sine/, /^triangle/], {
    timeout: SLOW_MS,
  });
  await expect(page.getByTestId("plotter-status")).toHaveText(/^Plotting · \d+ points$/);
  // The chart is drawn (uPlot's canvas).
  await expect(page.getByTestId("plotter-screen").locator("canvas")).toHaveCount(1);

  // Pause: the picture holds while new points are kept.
  await page.getByTestId("plotter-pause").click();
  await expect(page.getByTestId("plotter-status")).toHaveText(/^Paused · \d+ new points kept$/, {
    timeout: SLOW_MS,
  });
  await page.getByTestId("plotter-pause").click();
  await expect(page.getByTestId("plotter-status")).toHaveText(/^Plotting/);

  // A legend entry hides and shows its curve.
  const triangle = legend.getByRole("button", { name: /^triangle/ });
  await triangle.click();
  await expect(triangle).toHaveAttribute("aria-pressed", "false");
  await triangle.click();
  await expect(triangle).toHaveAttribute("aria-pressed", "true");

  // The same lines are text in the Serial Monitor.
  await page.getByRole("tab", { name: "Serial Monitor", exact: true }).click();
  await expect(output(page)).toContainText(/sine:-?\d\.\d\d,triangle:-?\d\.\d\d/);
});

test("Button interrupt: each press counted once through the bounce, with its time", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/studio#example=arduino-interrupt");
  await expect(tabs(page).last()).toHaveText("Arduino: Button interrupt (debounce)");
  const canvas = page.getByTestId("studio-canvas");
  await canvas.locator(`[data-part="sw1"]`).click();
  await expect(page.getByRole("textbox", { name: "Contact bounce" })).toHaveValue(/^5 ?m/);
  await page.getByRole("tab", { name: "Serial Monitor", exact: true }).click();
  await page.getByRole("button", { name: "Run" }).click();
  // The sketch runs: a contact already closed when it starts would make no edge.
  await expect(page.getByTestId("serial-status")).toHaveText("Serial.begin(9600) · sending", {
    timeout: SLOW_MS,
  });
  const press = page.getByRole("button", { name: /SW1 — hold to press/ });
  const lines = async () =>
    [...(await output(page).innerText()).matchAll(/press:(\d+),changes:(\d+),at_us:(\d+)/g)].map(
      (m) => m.slice(1).map(Number),
    );
  for (let n = 1; n <= 3; n++) {
    const box = await press.boundingBox();
    if (!box) throw new Error("no button");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect.poll(async () => (await lines()).length, { timeout: SLOW_MS }).toBe(n);
    await page.mouse.up();
    // Let the release and its bounces pass before the next press.
    await page.waitForTimeout(1000);
  }
  const seen = await lines();
  expect(seen.map(([count, changes]) => [count, changes])).toEqual([
    [1, 7],
    [2, 21],
    [3, 35],
  ]);
  expect(seen[1]![2]!).toBeGreaterThan(seen[0]![2]!);
  expect(seen[2]![2]!).toBeGreaterThan(seen[1]![2]!);
});
