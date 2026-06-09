import { test, expect } from "@playwright/test";

// Smoke test that proves the Playwright harness boots the app and drives it.
// The full landing → catalog → detail → watch click-path lives in
// course-site.spec.ts; this just asserts the course-site landing renders.
test("home page renders the course-site landing", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /curious to capable/i }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Browse courses" }),
  ).toBeVisible();
});
