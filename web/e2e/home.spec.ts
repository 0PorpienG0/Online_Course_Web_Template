import { test, expect } from "@playwright/test";

// Smoke test that proves the Playwright harness boots the app and drives it.
// Closed-app pivot: the marketing landing at "/" was deleted — "/" is now the
// gated learner dashboard. A logged-out visitor gets bounced straight to
// /login (no dashboard content to see). The full gated dashboard/hero/course
// coverage lives in dashboard.spec.ts; this just asserts the gate itself.
test("home page gate: logged-out visitor is redirected to /login", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});
