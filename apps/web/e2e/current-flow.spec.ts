import { expect, test, type Page } from "@playwright/test";
import { pickPart } from "./part-helpers";

/** Current-flow dots (ADR 015 §3): direction of conventional current, speed from its size. */

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const dots = (page: Page) => canvas(page).getByTestId("current-dots");

/** Canvas point `dx`, `dy` grid steps (100 mil = 19.2 px at 200 %) from the origin. */
async function at(page: Page, dx: number, dy: number) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("no layout");
  return { x: box.width / 2 + dx * 19.2, y: box.height / 2 + dy * 19.2 };
}

async function place(page: Page, name: string, dx: number, dy: number) {
  await pickPart(page, name);
  await canvas(page).hover({ position: await at(page, dx, dy) });
  await canvas(page).click({ position: await at(page, dx, dy) });
  await page.keyboard.press("Escape");
}

async function wire(page: Page, a: [number, number], b: [number, number]) {
  await canvas(page).focus();
  await page.keyboard.press("w");
  await canvas(page).click({ position: await at(page, ...a) });
  await canvas(page).click({ position: await at(page, ...b) });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

/** The dot line of the wire piece between two grid points (mils = 100 × steps). */
const piece = (page: Page, a: [number, number], b: [number, number]) => {
  const [p, q] = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? [a, b] : [b, a];
  return dots(page).locator(
    `line[x1="${p[0] * 100}"][y1="${p[1] * 100}"][x2="${q[0] * 100}"][y2="${q[1] * 100}"]`,
  );
};

test.use({ viewport: { width: 1366, height: 768 } });

test("dots run from + through R1 back to −, fast for 5 mA, slow for the meter's 5 nA", async ({
  page,
}) => {
  // Five parts and five wires drawn by hand: more than 30 s when other specs share the dev server.
  test.slow();
  // The manual-test circuit: V1 5 V, R1 1 kΩ, meter (V) across R1, two grounds.
  await page.goto("/studio");
  await place(page, "Resistor", 0, 0);
  await place(page, "Multimeter", 0, 4);
  await place(page, "DC voltage source", -6, 2);
  await place(page, "Ground", -6, 6);
  await place(page, "Ground", 2, 7);
  await wire(page, [-6, 0], [-2, 0]);
  await wire(page, [-2, 0], [-2, 4]);
  await wire(page, [2, 0], [2, 4]);
  await wire(page, [-6, 4], [-6, 6]);
  await wire(page, [2, 4], [2, 7]);
  await expect(canvas(page).getByTestId("meter-display")).toHaveAttribute(
    "data-reading",
    "5.000 V",
  );
  await expect(dots(page)).toHaveAttribute("data-pieces", "5");
  // 5 mA: 60 + 50·log10(5 mA / 1 nA) = 395 mil/s; + means left→right or top→bottom.
  await expect(piece(page, [-6, 0], [-2, 0])).toHaveAttribute("data-velocity", "395");
  await expect(piece(page, [2, 4], [2, 7])).toHaveAttribute("data-velocity", "395");
  // Back up into V1's − terminal.
  await expect(piece(page, [-6, 4], [-6, 6])).toHaveAttribute("data-velocity", "-395");
  // The meter's 1 GΩ input takes 5 nA: slow dots, 60 + 50·log10(5) = 95 mil/s.
  await expect(piece(page, [-2, 0], [-2, 4])).toHaveAttribute("data-velocity", "95");
  // The dots really move.
  // The dots move: a CSS animation of the dash offset (Day 31), read from the computed style.
  const line = piece(page, [-6, 0], [-2, 0]);
  const offset = () => line.evaluate((el) => getComputedStyle(el).strokeDashoffset);
  const first = await offset();
  await page.waitForTimeout(300);
  expect(await offset()).not.toBe(first);

  // View → Show current flow turns them off.
  await page.getByRole("menuitem", { name: "View" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Show current flow/ }).click();
  await expect(dots(page)).toHaveCount(0);
  await page.getByRole("menuitem", { name: "View" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Show current flow/ }).click();
  await expect(dots(page)).toHaveAttribute("data-pieces", "5");

  // Low-end mode: no dots (the setting is kept per browser, so turn it back off).
  const lowEnd = page
    .getByRole("contentinfo", { name: "Status bar" })
    .getByRole("button", { name: /Low-end/ });
  await lowEnd.click();
  await expect(lowEnd).toHaveAttribute("aria-pressed", "true");
  await expect(dots(page)).toHaveCount(0);
  await lowEnd.click();
  await expect(dots(page)).toHaveAttribute("data-pieces", "5");

  // Delete V1: no current, no dots.
  await canvas(page).click({ position: await at(page, -6, 2) });
  await page.keyboard.press("Delete");
  await expect(dots(page)).toHaveAttribute("data-pieces", "0");
});
