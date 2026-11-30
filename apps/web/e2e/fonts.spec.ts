import { expect, test } from "@playwright/test";

/**
 * The studio's typefaces (ADR 002) are stored in the repo and served by our own origin. A failed
 * Google Fonts download once made next/font fall back to a wider system font and broke the layout
 * (Day 17): this test fails if the real fonts are not the ones in use, or if anything is requested
 * from a font server.
 */
test("IBM Plex Sans and Mono load from our own origin and are the fonts in use", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) external.push(url.href);
  });
  await page.goto("/studio");
  await expect(page.getByTestId("studio-canvas")).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    // Make sure the weights the studio uses are loaded, then report which faces are ready.
    await Promise.all(
      ["400", "500", "600"].map((w) =>
        document.fonts.load(`${w} 14px ${getComputedStyle(document.body).fontFamily}`),
      ),
    );
    const loaded = [...document.fonts]
      .filter((f) => f.status === "loaded" && !/fallback/i.test(f.family))
      .map((f) => `${f.family}|${f.weight}`);
    const mono = document.querySelector(".font-mono");
    return {
      loaded,
      body: getComputedStyle(document.body).fontFamily,
      mono: mono ? getComputedStyle(mono).fontFamily : "",
    };
  });
  // next/font names the faces after the variables in layout.tsx (plexSans, plexMono).
  expect(fonts.loaded).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/plexSans.*\|400$/),
      expect.stringMatching(/plexSans.*\|500$/),
      expect.stringMatching(/plexSans.*\|600$/),
    ]),
  );
  expect(fonts.body).toMatch(/^"?[_\w]*plexSans/);
  expect(fonts.mono).toMatch(/^"?[_\w]*plexMono/);
  await page.evaluate(() =>
    document.fonts.load(
      `400 14px ${getComputedStyle(document.querySelector(".font-mono")!).fontFamily}`,
    ),
  );
  const monoLoaded = await page.evaluate(() =>
    [...document.fonts].some((f) => /plexMono/.test(f.family) && f.status === "loaded"),
  );
  expect(monoLoaded).toBe(true);
  expect(external).toEqual([]);
});
