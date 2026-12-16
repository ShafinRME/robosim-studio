import { expect, test } from "@playwright/test";

/** Day 32 (release v0.1): the documentation page. */
test("the docs page links the manual, the changelog, the studio and help", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Docs" }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page).toHaveTitle("Documentation · RoboSim Studio");
  await expect(page.getByRole("heading", { level: 1, name: "Documentation" })).toBeVisible();
  await expect(page.getByText("RoboSim Studio v0.1.1")).toBeVisible();

  const manual = page.getByRole("link", { name: "User Manual (PDF)" });
  await expect(manual).toHaveAttribute(
    "href",
    "https://github.com/ShafinRME/robosim-studio/blob/main/docs/manual/RoboSim-Studio-User-Manual.pdf",
  );
  // External links open in a new tab and do not hand the page over (noopener).
  await expect(manual).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByRole("link", { name: "Full changelog" })).toHaveAttribute(
    "href",
    /\/blob\/main\/CHANGELOG\.md$/,
  );
  await expect(page.getByText("Chrome or Edge 114+, Firefox 128+ or Safari 17+")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Report a problem or suggest an idea" }),
  ).toHaveAttribute("href", /\/issues\/new$/);

  await page.getByRole("main").getByRole("link", { name: "Open the studio" }).click();
  await expect(page).toHaveURL(/\/studio$/);
});
