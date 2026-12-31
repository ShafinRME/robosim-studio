import { expect, test, type Page } from "@playwright/test";

const tab = (page: Page, name: string) => page.locator(".dv-tab", { hasText: name });
const groupOf = (page: Page, name: string) =>
  page.locator(".dv-groupview").filter({ has: tab(page, name) });

test.describe("studio workspace", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test.beforeEach(async ({ page }) => {
    await page.goto("/studio");
    await expect(tab(page, "Canvas")).toBeVisible();
  });

  test("loads without errors and shows the default layout", async ({ page }) => {
    // The reload must not cut off what is still being fetched ahead: WebKit calls that an error.
    await page.waitForLoadState("networkidle");
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.reload();

    await expect(page).toHaveTitle("Studio · RoboSim Studio");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("RoboSim Studio workspace");
    for (const name of ["Explorer", "Parts", "Canvas", "Inspector", "Console"]) {
      await expect(tab(page, name)).toBeVisible();
    }
    // Five panels in four groups (Explorer and Parts share the left column).
    await expect(page.locator(".dv-groupview")).toHaveCount(4);
    // Side columns open at their default widths, also on a first visit.
    const width = async (name: string) => (await groupOf(page, name).boundingBox())?.width ?? 0;
    await expect.poll(() => width("Explorer")).toBeLessThan(300);
    await expect.poll(() => width("Inspector")).toBeLessThan(300);
    await expect(page.getByTestId("studio-canvas")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a group can be floated and docked back", async ({ page }) => {
    await groupOf(page, "Inspector").getByRole("button", { name: "Float this group" }).click();
    await expect(
      page.locator(".dv-resize-container").filter({ has: tab(page, "Inspector") }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Dock back into the layout" }).click();
    await expect(page.getByRole("button", { name: "Dock back into the layout" })).toHaveCount(0);
    await expect(page.locator(".dv-groupview")).toHaveCount(4);
  });

  test("after a group was maximized, the tabs of the others need no arrow (Day 48)", async ({
    page,
  }) => {
    // The left column just wide enough for its two tabs.
    const sash = (await page.locator(".dv-sash").first().boundingBox())!;
    await page.mouse.move(sash.x + 1, 300);
    await page.mouse.down();
    await page.mouse.move(sash.x - 6, 300, { steps: 4 });
    await page.mouse.up();
    const arrow = page.locator(".dv-tabs-overflow-dropdown-root");
    await expect(arrow).toHaveCount(0);
    await groupOf(page, "Canvas").getByRole("button", { name: "Maximize this group" }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Restore layout" }).click();
    await page.waitForTimeout(500);
    await expect(arrow).toHaveCount(0);
    await expect(tab(page, "Parts")).toBeVisible();
  });

  test("a group can be maximized and restored", async ({ page }) => {
    const canvasWidth = async () => (await groupOf(page, "Canvas").boundingBox())?.width ?? 0;
    const before = await canvasWidth();

    await groupOf(page, "Canvas").getByRole("button", { name: "Maximize this group" }).click();
    await expect(page.getByRole("button", { name: "Restore layout" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(canvasWidth).toBeGreaterThan(1300);

    await page.getByRole("button", { name: "Restore layout" }).click();
    await expect.poll(canvasWidth).toBeLessThan(before + 2);
  });

  test("dragging a tab onto another group's tab strip joins them as tabs", async ({ page }) => {
    await tab(page, "Console").dragTo(tab(page, "Canvas"));

    // The Oscilloscope tab stays in the row the Console left: still 4 groups.
    await expect(page.locator(".dv-groupview")).toHaveCount(4);
    await expect(groupOf(page, "Canvas")).toContainText("Console");
  });

  test("the layout is saved and restored after a reload", async ({ page }) => {
    await tab(page, "Console").dragTo(tab(page, "Canvas"));
    await groupOf(page, "Inspector").getByRole("button", { name: "Float this group" }).click();
    await expect(page.getByRole("button", { name: "Dock back into the layout" })).toBeVisible();

    await page.reload();
    await expect(tab(page, "Canvas")).toBeVisible();
    await expect(groupOf(page, "Canvas")).toContainText("Console");
    await expect(page.getByRole("button", { name: "Dock back into the layout" })).toBeVisible();
    await expect(page.locator(".dv-groupview")).toHaveCount(4);
  });

  test("a panel added to an older saved layout stays after the next reload", async ({ page }) => {
    // A layout saved before the Serial Monitor existed: drop its tab, as if from Day 37.
    await tab(page, "Oscilloscope").click(); // a change, so the layout gets saved
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("robosim-layout") !== null))
      .toBe(true);
    await page.evaluate(() => {
      type Node = { type: string; data: unknown };
      type Leaf = { views: string[]; activeView?: string };
      const strip = (node: Node) => {
        if (node.type === "leaf") {
          const leaf = node.data as Leaf;
          leaf.views = leaf.views.filter((v) => v !== "serial");
          if (leaf.activeView === "serial") leaf.activeView = leaf.views[0];
        } else (node.data as Node[]).forEach(strip);
      };
      const saved = JSON.parse(localStorage.getItem("robosim-layout") ?? "{}") as {
        layout: { grid: { root: Node }; panels: Record<string, unknown> };
      };
      strip(saved.layout.grid.root);
      delete saved.layout.panels.serial;
      localStorage.setItem("robosim-layout", JSON.stringify(saved));
      localStorage.setItem(
        "robosim-panels-offered",
        JSON.stringify(["parts", "scope", "breadboard", "analysis", "code"]),
      );
    });
    await page.reload();
    await expect(tab(page, "Serial Monitor")).toBeAttached();
    // Saved at once, not only if something moves later (it was lost before Day 38).
    expect(
      await page.evaluate(() => localStorage.getItem("robosim-layout")?.includes('"serial"')),
    ).toBe(true);
    await page.reload();
    await expect(tab(page, "Canvas")).toBeVisible();
    await expect(tab(page, "Serial Monitor")).toBeAttached();
  });

  test("Reset layout restores the default panels", async ({ page, browserName }) => {
    await groupOf(page, "Explorer").getByRole("button", { name: "Float this group" }).click();
    await tab(page, "Console").dragTo(tab(page, "Canvas"));
    // Playwright's WebKit never ends its synthetic drag (no dragend), so the next press is not a
    // pointerdown; one neutral click on the status bar ends it. Real Safari ends drags itself.
    if (browserName === "webkit")
      await page
        .getByRole("contentinfo", { name: "Status bar" })
        .click({ position: { x: 300, y: 5 } });

    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: "Reset layout" }).click();
    await expect(page.locator(".dv-groupview")).toHaveCount(4);
    await expect(page.getByRole("button", { name: "Dock back into the layout" })).toHaveCount(0);

    await page.reload();
    await expect(page.locator(".dv-groupview")).toHaveCount(4);
  });

  const badLayouts: [name: string, value: string][] = [
    ["corrupt JSON", "{broken"],
    [
      "an unknown panel type",
      JSON.stringify({
        version: 1,
        layout: { panels: { x: { id: "x", contentComponent: "iframe" } } },
      }),
    ],
    ["a future version", JSON.stringify({ version: 99, layout: {} })],
  ];
  for (const [name, value] of badLayouts) {
    test(`a saved layout with ${name} is ignored`, async ({ page }) => {
      // Leave the studio first: it saves its layout when the page closes.
      await page.goto("/");
      await page.evaluate((v) => localStorage.setItem("robosim-layout", v), value);
      const errors: string[] = [];
      page.on("pageerror", (error) => {
        // WebKit reports Next.js's page prefetch cancelled by the navigation (Day 31): harmless.
        if (/_rsc=.*access control checks/.test(error.message)) return;
        errors.push(error.message);
      });

      await page.goto("/studio");
      await expect(
        page.getByRole("contentinfo", { name: "Status bar" }).getByRole("status"),
      ).toContainText("so the default layout is shown");
      await expect(page.locator(".dv-groupview")).toHaveCount(4);
      for (const panel of ["Explorer", "Canvas", "Inspector", "Console"]) {
        await expect(tab(page, panel)).toBeVisible();
      }
      expect(errors).toEqual([]);
    });
  }

  test("dragging a tab onto a group's edge splits it", async ({ page }) => {
    // Drop the Inspector on the top edge of the canvas: it leaves the right column and splits the
    // canvas column, ending up above the canvas.
    const content = groupOf(page, "Canvas").locator(".dv-content-container");
    const box = await content.boundingBox();
    if (!box) throw new Error("canvas group not visible");
    await tab(page, "Inspector").dragTo(content, {
      targetPosition: { x: box.width / 2, y: 12 },
    });

    await expect(page.locator(".dv-groupview")).toHaveCount(4);
    const top = async (name: string) => (await groupOf(page, name).boundingBox())?.y ?? 0;
    await expect
      .poll(async () => (await top("Canvas")) - (await top("Inspector")))
      .toBeGreaterThan(50);
  });
});
