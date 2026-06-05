import { test, expect } from "@playwright/test";

// Smoke test that proves the Playwright harness boots the app and drives it.
// The six demo-critical flows (login→play→watermark, resume, 2nd-device boot,
// cap lockout, token-expiry continuity, unenrolled denied) land here later.
test("home page renders the platform landing", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Online Course Platform" })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Get started" })
  ).toBeVisible();
});
