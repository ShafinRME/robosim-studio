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
