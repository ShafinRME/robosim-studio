import { EXAMPLES, allowedError, parseSI } from "@robosim/core";
import { expect, test, type Page } from "@playwright/test";

/** The example gallery (ADR 026): File ▸ Examples…, a copy in a new tab, checked in the browser. */

const status = (page: Page) =>
  page.getByRole("contentinfo", { name: "Status bar" }).getByRole("status");
const tabs = (page: Page) => page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
const gallery = (page: Page) => page.getByRole("dialog", { name: "Examples" });
const cards = (page: Page) =>
  gallery(page).getByRole("list", { name: "Examples" }).getByRole("listitem");

test.use({ viewport: { width: 1366, height: 768 } });

async function openGallery(page: Page) {
  await page.getByRole("menuitem", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Examples…" }).click();
  await expect(gallery(page)).toBeVisible();
}

test("the gallery lists 48 examples, filters by level and searches", async ({ page }) => {
  await page.goto("/studio");
  await expect(tabs(page)).toHaveText(["Untitled"]);
  await openGallery(page);
  await expect(cards(page)).toHaveCount(48);
  await expect(cards(page).first()).toContainText("Ohm's law");
  await expect(cards(page).last()).toContainText("Active low-pass filter");
  // Every card has its drawing.
  await expect(gallery(page).locator("img[src^='data:image/svg+xml']")).toHaveCount(48);

  const level = gallery(page).getByRole("radiogroup", { name: "Level" });
  await level.getByRole("radio", { name: "Advanced" }).click();
  await expect(cards(page)).toHaveText([/Non-inverting amplifier/, /Active low-pass filter/]);
  await level.getByRole("radio", { name: "All" }).click();

  const search = gallery(page).getByRole("textbox", { name: "Search examples" });
  await search.fill("filter");
  await expect(cards(page)).toHaveText([/RC low-pass filter/, /Active low-pass filter/]);
  await search.fill("zzz");
  await expect(gallery(page)).toContainText("No example matches “zzz”.");
  await page.keyboard.press("Escape");
  await expect(gallery(page)).toBeHidden();
});

test("an example opens as a copy with its notes; opening it again gives a second copy", async ({
  page,
}) => {
  await page.goto("/studio");
  await expect(tabs(page)).toHaveText(["Untitled"]);
  await openGallery(page);
  await gallery(page).getByRole("button", { name: "Open example 2: Voltage divider" }).click();
  await expect(gallery(page)).toBeHidden();
  await expect(tabs(page)).toHaveText(["Untitled", "Voltage divider"]);
  await expect(status(page)).toContainText(
    "Opened the example “Voltage divider”: a copy you can change freely.",
  );
  const notes = page.getByRole("textbox", { name: "Notes" });
  await expect(notes).toHaveValue(/^Voltage divider — Two resistors share 12 V/);
  await expect(notes).toHaveValue(/Try this:\n• Make R2 10 kΩ/);

  // Notes are the user's: an edit is one undoable step.
  await notes.fill("My own note");
  await page.getByRole("textbox", { name: "Name", exact: true }).focus();
  await expect(notes).toHaveValue("My own note");
  await page.getByTestId("studio-canvas").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(notes).toHaveValue(/^Voltage divider — /);

  await openGallery(page);
  await gallery(page).getByRole("button", { name: "Open example 2: Voltage divider" }).click();
  await expect(tabs(page)).toHaveText(["Untitled", "Voltage divider", "Voltage divider"]);
  // The empty studio offers the gallery too.
  for (let i = 0; i < 3; i++) {
    await page.getByRole("menuitem", { name: "File" }).click();
    await page.getByRole("menuitem", { name: "Close project" }).click();
  }
  await page.getByRole("button", { name: "Examples" }).click();
  await expect(gallery(page)).toBeVisible();
});

// In groups that run in parallel: one test for all of them outgrew its time limit in WebKit on a
// slow CI machine as the gallery grew.
const PER_TEST = 7;
for (let from = 0; from < EXAMPLES.length; from += PER_TEST) {
  test(`examples ${from + 1} to ${Math.min(from + PER_TEST, EXAMPLES.length)} open and solve in the browser with their textbook voltages`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/studio");
    await expect(tabs(page)).toHaveText(["Untitled"]);
    for (const [offset, example] of EXAMPLES.slice(from, from + PER_TEST).entries()) {
      const index = from + offset;
      await openGallery(page);
      await gallery(page)
        .getByRole("button", { name: `Open example ${index + 1}: ${example.title}` })
        .click();
      await expect(tabs(page).last()).toHaveAttribute("aria-selected", "true");
      const dc = page.getByTestId("dc-status");
      await expect(dc, example.id).toContainText("DC · solved");
      await expect(dc, example.id).toHaveAttribute("data-state", "success");

      // Net voltages the example promises at its default settings, read from the canvas tags.
      for (const check of example.checks) {
        if (check.kind !== "dc" || check.set || !("net" in check)) continue;
        const tag = page.getByTestId("studio-canvas").locator(`[data-net-voltage="${check.net}"]`);
        await expect(tag, `${example.id} ${check.net}`).toHaveCount(1);
        const shown = parseSI((await tag.textContent()) ?? "", "V");
        expect(shown, `${example.id} ${check.net}`).not.toBeNull();
        // The tag shows 3 significant figures.
        const allowed = allowedError(check) + Math.abs(check.expected) * 0.005 + 0.005;
        expect(
          Math.abs((shown ?? NaN) - check.expected),
          `${example.id} ${check.net}`,
        ).toBeLessThan(allowed);
      }
      await page.getByRole("menuitem", { name: "File" }).click();
      await page.getByRole("menuitem", { name: "Close project" }).click();
      await expect(tabs(page)).toHaveCount(1);
    }
  });
}

test("an example link opens a copy of that example; an unknown one says so", async ({ page }) => {
  await page.goto("/studio#example=zener-regulator");
  await expect(tabs(page)).toHaveText(["Untitled", "Zener regulator"]);
  await expect(status(page)).toContainText("Opened the example “Zener regulator”");
  // The link is taken out of the address bar, so a reload does not open it again.
  await expect(page).toHaveURL(/\/studio$/);
  await page.evaluate(() => {
    window.location.hash = "example=nope";
  });
  await expect(status(page)).toContainText("This example link names no example.");
  await expect(tabs(page)).toHaveCount(2);
});

test("Try an example on the home page opens the gallery, ready for the keyboard", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Try an example" }).click();
  await expect(gallery(page)).toBeVisible();
  await expect(page).toHaveURL(/\/studio$/);
  // Focus starts in the search box: type, Tab to the first card, Enter opens it.
  const search = gallery(page).getByRole("textbox", { name: "Search examples" });
  await expect(search).toBeFocused();
  await page.keyboard.type("zener");
  await expect(cards(page)).toHaveCount(1);
  // Safari on macOS reaches buttons with Option+Tab (plain Tab skips them, a macOS setting).
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(tab);
  await page.keyboard.press(tab);
  await expect(
    gallery(page).getByRole("button", { name: "Open example 27: Zener regulator" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(gallery(page)).toBeHidden();
  await expect(tabs(page).last()).toHaveText("Zener regulator");

  // Help ▸ Examples… opens it too; a reload does not reopen it.
  await page.getByRole("menuitem", { name: "Help" }).click();
  await page.getByRole("menuitem", { name: "Examples…" }).click();
  await expect(gallery(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(tabs(page).last()).toHaveText("Zener regulator");
  await expect(gallery(page)).toBeHidden();
});
