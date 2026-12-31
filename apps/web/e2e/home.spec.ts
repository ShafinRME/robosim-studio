import { expect, test } from "@playwright/test";

test.describe("home page", () => {
  test("loads without errors and shows the studio name", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/");

    await expect(page).toHaveTitle("RoboSim Studio");
    await expect(page.getByRole("heading", { level: 1, name: "RoboSim Studio" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Open the studio goes to the studio workspace", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("main").getByRole("link", { name: "Open the studio" }).first().click();
    await expect(page).toHaveURL(/\/studio$/);
    await expect(page.locator(".dv-tab", { hasText: "Canvas" })).toBeVisible();
  });

  test("lists all 10 labs: two available, the others planned", async ({ page }) => {
    await page.goto("/");
    const labs = page.getByRole("list", { name: "The 10 labs" }).getByRole("listitem");
    await expect(labs).toHaveCount(10);
    await expect(labs.first()).toContainText("Circuit Lab");
    await expect(labs.last()).toContainText("Gesture Control Lab");
    await expect(labs.first()).toContainText("Phase 1 · available");
    await expect(labs.nth(1)).toContainText("Phase 2 · available");
    await expect(labs.nth(2)).toContainText("Phase 3 · planned");
    // Since Day 32: the release line names what is ready and what comes next.
    await expect(
      page.getByText("v0.2.0 · Circuit Lab and Microcontroller Lab ready; the IoT Lab comes next."),
    ).toBeVisible();
  });

  test("shows what works today and links out safely", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("list", { name: "Ready today" }).getByRole("listitem")).toHaveCount(
      8,
    );
    // A sketch does go to the compile service: the page must say so (Day 50).
    await expect(page.getByText(/sketch sent to our compile service/)).toBeVisible();
    for (const link of await page.locator('a[target="_blank"]').all()) {
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
});
