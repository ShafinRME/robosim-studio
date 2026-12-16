import type { Page } from "@playwright/test";

/**
 * Opens a page and waits until React has hydrated it. Before that, clicks and key presses
 * reach plain server HTML and are lost (the dev server can take a few seconds on /ui-kit).
 */
export async function gotoHydrated(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => {
    const button = document.querySelector("button");
    return button !== null && Object.keys(button).some((key) => key.startsWith("__reactFiber"));
  });
}
