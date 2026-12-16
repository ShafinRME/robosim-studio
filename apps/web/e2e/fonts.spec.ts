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
    // Load every Plex face itself (not the metric-matched "Fallback" faces next/font adds, which
    // point at local("Arial") and fail on machines without Arial, such as Linux CI).
    const plex = [...document.fonts].filter(
      (f) => /plex(Sans|Mono)/.test(f.family) && !/fallback/i.test(f.family),
    );
    const results = await Promise.all(
      plex.map((face) =>
        face.load().then(
          () => `${face.family}|${face.weight}|loaded`,
          () => `${face.family}|${face.weight}|failed`,
        ),
      ),
    );
    const mono = document.querySelector(".font-mono");
    return {
      results,
      body: getComputedStyle(document.body).fontFamily,
      mono: mono ? getComputedStyle(mono).fontFamily : "",
    };
  });
  // next/font names the faces after the variables in layout.tsx (plexSans, plexMono).
  expect(fonts.results).toHaveLength(6); // Sans 400–700, Mono 400–500
  expect(
    fonts.results.every((r) => r.endsWith("|loaded")),
    fonts.results.join(", "),
  ).toBe(true);
  expect(fonts.results).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/plexSans.*\|400\|loaded$/),
      expect.stringMatching(/plexSans.*\|600\|loaded$/),
      expect.stringMatching(/plexMono.*\|400\|loaded$/),
    ]),
  );
  expect(fonts.body).toMatch(/^"?[_\w]*plexSans/);
  expect(fonts.mono).toMatch(/^"?[_\w]*plexMono/);
  expect(external).toEqual([]);
});
