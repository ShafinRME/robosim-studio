import { expect, test } from "@playwright/test";

// Guards the security headers set in next.config.ts. If one disappears, CI fails.
test("pages are served with security headers", async ({ request }) => {
  const response = await request.get("/");
  expect(response.ok()).toBe(true);
  const h = response.headers();

  const csp = h["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("base-uri 'self'");
  // connect-src: our own origin and the compile service's exact origin (ADR 031), nothing wider.
  const connect = /connect-src ([^;]*)/.exec(csp)?.[1]?.trim().split(/\s+/) ?? [];
  // (The dev server adds ws: wss: for hot reload; production builds never do.)
  expect(connect.filter((source) => source !== "ws:" && source !== "wss:")).toEqual([
    "'self'",
    "http://localhost:3200",
  ]);

  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  // Only features browsers know: an unknown one is a console warning on every page (Day 31).
  expect(h["permissions-policy"]).not.toContain("interest-cohort");
  expect(h["strict-transport-security"]).toContain("max-age=");
  // Served over http://localhost here: no upgrade to https, or Safari loads no script (Day 31).
  expect(h["content-security-policy"]).not.toContain("upgrade-insecure-requests");
  expect(h["x-powered-by"]).toBeUndefined();
});

// The CSP forbids eval. A library that only tries it (zod's fast path, Day 37) is a violation
// Firefox logs as an error: no page may cause one, also with the Code panel open. (The dev server
// allows eval for hot reload, so this bites in CI, which runs the production build.)
test("the studio causes no Content Security Policy violation", async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __cspViolations: string[] }).__cspViolations = seen;
    document.addEventListener("securitypolicyviolation", (event) =>
      seen.push(`${event.violatedDirective} ${event.sourceFile}:${event.lineNumber}`),
    );
  });
  await page.goto("/studio");
  await expect(page.getByTestId("studio-canvas")).toBeVisible();
  await page.getByRole("tab", { name: "Code" }).click();
  // The panel loads its chunk (CodeMirror is in it once a sketch is shown; Day 37 e2e covers that).
  await expect(page.getByText("No board in this circuit")).toBeVisible();
  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
  );
  expect(violations).toEqual([]);
});
