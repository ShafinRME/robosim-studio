import { expect, test, type Page } from "@playwright/test";
import { arduinoBlink, rsimFile, sixtyPartCircuit } from "./circuit-file";

/**
 * Day 31 "done when": 60 fps editing on a low-end laptop (ADR 027 §3).
 *
 * A 62-part circuit with 61 wires runs in the simulation while parts are dragged, the view is
 * panned and zoomed and a wire is drawn. Chromium's CPU is slowed to stand in for the slowest 8 GB
 * laptops sold (Pentium Silver / Celeron N class): 3× on a GitHub runner (the default); on a slower
 * computer set CPU_SLOWDOWN lower (2.5 on the owner's i7-8550U). Measure a production build
 * (E2E_PORT, ADR 027 §3): the dev server is several times slower. Timing test: runs alone, after
 * the others (the "isolated" project).
 */

const CPU_SLOWDOWN = Number(process.env.CPU_SLOWDOWN ?? 3);

type FrameStats = { fps: number; p95: number; worst: number; longTasks: number[] };

/** Records every frame and every main-thread task of 50 ms or more for `ms`. */
function measure(page: Page, ms: number): Promise<FrameStats> {
  return page.evaluate(
    (duration) =>
      new Promise<FrameStats>((resolve) => {
        const longTasks: number[] = [];
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) longTasks.push(Math.round(entry.duration));
        });
        observer.observe({ type: "longtask", buffered: false });
        const gaps: number[] = [];
        const start = performance.now();
        let last = start;
        const frame = (now: number) => {
          gaps.push(now - last);
          last = now;
          if (now - start < duration) requestAnimationFrame(frame);
          else {
            observer.disconnect();
            const sorted = [...gaps].sort((a, b) => a - b);
            const round = (x: number) => Math.round(x * 10) / 10;
            resolve({
              fps: round((gaps.length * 1000) / (now - start)),
              p95: round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
              worst: round(sorted[sorted.length - 1] ?? 0),
              longTasks,
            });
          }
        };
        requestAnimationFrame(frame);
      }),
    ms,
  );
}

/** Moves the mouse in a loop at ~60 events per second for `ms`. */
async function sweep(page: Page, from: { x: number; y: number }, ms: number) {
  const start = Date.now();
  for (let i = 0; Date.now() - start < ms; i++) {
    const t = i / 30;
    await page.mouse.move(from.x + Math.sin(t) * 120, from.y + Math.cos(t) * 60);
    await page.waitForTimeout(16);
  }
}

const canvas = (page: Page) => page.getByTestId("studio-canvas");
const header = (page: Page) => canvas(page).locator("span").filter({ hasText: "SCHEMATIC" });

const results: Record<string, FrameStats> = {};

function budget(label: string, stats: FrameStats) {
  results[label] = stats;
  test.info().annotations.push({
    type: "frame budget",
    description: `${label}: ${stats.fps} fps, p95 ${stats.p95} ms, worst ${stats.worst} ms, long tasks ${JSON.stringify(stats.longTasks)}`,
  });
  // Printed too, so a local run shows the numbers without opening the report.
  process.stdout.write(`[frame budget] ${label}: ${JSON.stringify(stats)}\n`);
  expect.soft(stats.fps, `${label}: frames per second`).toBeGreaterThanOrEqual(55);
  expect.soft(stats.p95, `${label}: 95 % of frames within`).toBeLessThanOrEqual(20);
  expect.soft(stats.longTasks, `${label}: tasks of 50 ms or more`).toEqual([]);
}

test.use({ viewport: { width: 1366, height: 768 } });

test(`editing 62 parts while the circuit runs keeps 60 fps with the CPU ${CPU_SLOWDOWN}× slower`, async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(sixtyPartCircuit()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(header(page)).toContainText("62 parts");
  await expect(canvas(page).locator("[data-wire]")).toHaveCount(61);
  await canvas(page).focus();
  await page.keyboard.press("f");

  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
  await page.waitForTimeout(1000);
  budget("idle (running)", await measure(page, 2000));

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("no layout");
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  // 1. Drag all 62 parts and 61 wires.
  await canvas(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(header(page)).toContainText("selected");
  const part = await canvas(page).locator("[data-part]").nth(10).boundingBox();
  if (!part) throw new Error("no part");
  const grab = { x: part.x + part.width / 2, y: part.y + part.height / 2 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  const drag = measure(page, 2000);
  await sweep(page, grab, 2000);
  budget("drag 62 parts + 61 wires", await drag);
  await page.mouse.up();
  await page.keyboard.press("Escape");

  // 1b. Drag one LED: its two wires stretch with it (rubber-banding, ADR 009).
  const led = await canvas(page).locator('[data-part="d10"]').boundingBox();
  if (!led) throw new Error("no LED10");
  const ledAt = { x: led.x + led.width / 2, y: led.y + led.height / 2 };
  await page.mouse.move(ledAt.x, ledAt.y);
  await page.mouse.down();
  const stretch = measure(page, 2000);
  await sweep(page, ledAt, 2000);
  budget("drag one LED, 2 wires stretch", await stretch);
  await page.mouse.up();
  await page.keyboard.press("ControlOrMeta+z");

  // 2. Pan with the middle button.
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down({ button: "middle" });
  const pan = measure(page, 2000);
  await sweep(page, centre, 2000);
  budget("pan", await pan);
  await page.mouse.up({ button: "middle" });

  // 3. Zoom in and out with the wheel.
  const zoom = measure(page, 2000);
  const started = Date.now();
  for (let i = 0; Date.now() - started < 2000; i++) {
    await page.mouse.wheel(0, i % 20 < 10 ? -60 : 60);
    await page.waitForTimeout(16);
  }
  budget("wheel zoom", await zoom);

  // 4. Draw a wire: the preview follows the mouse.
  await page.keyboard.press("w");
  await expect(canvas(page)).toHaveAttribute("data-tool", "wire");
  await page.mouse.click(box.x + 60, box.y + 80);
  await expect(canvas(page).getByTestId("wire-preview")).toBeVisible();
  const wire = measure(page, 2000);
  await sweep(page, { x: box.x + 240, y: box.y + 200 }, 2000);
  budget("draw a wire", await wire);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  // The simulation kept running through all of it.
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
});

// Day 34 (ADR 028 §4, ADR 029): an Arduino sketch runs in the simulation worker (one CPU core for
// the emulated chip) while the circuit is edited: the main thread must keep its 60 fps.
test(`editing while an Arduino sketch runs keeps 60 fps with the CPU ${CPU_SLOWDOWN}× slower`, async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/studio");
  const tabs = page.getByRole("tablist", { name: "Open projects" }).getByRole("tab");
  await expect(tabs).toHaveText(["Untitled"]);
  await page.getByTestId("import-project-input").setInputFiles(rsimFile(arduinoBlink()));
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await canvas(page).focus();
  await page.keyboard.press("f");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByRole("contentinfo", { name: "Status bar" })).toContainText(
    "Circuit simulation from t = 0, real time.",
  );

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
  await page.waitForTimeout(1000);
  budget("sketch running, idle", await measure(page, 2000));

  // Drag the LED while it blinks: its wires stretch, its light follows the program.
  const led = await canvas(page).locator('[data-part="d1"]').boundingBox();
  if (!led) throw new Error("no LED1");
  const ledAt = { x: led.x + led.width / 2, y: led.y + led.height / 2 };
  await page.mouse.move(ledAt.x, ledAt.y);
  await page.mouse.down();
  const drag = measure(page, 2000);
  await sweep(page, ledAt, 2000);
  budget("sketch running, drag the LED", await drag);
  await page.mouse.up();
  await page.keyboard.press("ControlOrMeta+z");

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("no layout");
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down({ button: "middle" });
  const pan = measure(page, 2000);
  await sweep(page, centre, 2000);
  budget("sketch running, pan", await pan);
  await page.mouse.up({ button: "middle" });

  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
});
