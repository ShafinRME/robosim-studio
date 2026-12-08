import type { Page } from "@playwright/test";

/** Types a zoom (percent) into the canvas zoom bar and presses Enter. */
export async function typeZoom(page: Page, percent: string): Promise<void> {
  const field = page.getByTestId("zoom-level");
  await field.click();
  await field.fill(percent);
  await field.press("Enter");
}
