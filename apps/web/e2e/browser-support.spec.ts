import { expect, test, type Page } from "@playwright/test";

/** Day 31 (ADR 027 §1): a browser that is too old says so instead of looking broken. */
const notice = (page: Page) => page.getByTestId("browser-support-notice");

test("a supported browser shows no notice, on the home page and in the studio", async ({
  page,
}) => {
  await page.goto("/studio");
  await expect(page.getByTestId("studio-canvas")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("a browser without the Popover API is told what it lacks and which browsers work", async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).showPopover;
  });
  await page.goto("/studio");
  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toHaveAttribute("role", "alert");
  await expect(notice(page)).toContainText("This browser is too old for RoboSim Studio.");
  await expect(notice(page)).toContainText(
    "Please use Chrome or Edge 114+, Firefox 128+ or Safari 17+. Missing here: menus and tooltips (Popover API).",
  );
});
