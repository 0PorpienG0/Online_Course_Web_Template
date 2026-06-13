import { test, expect } from "@playwright/test";

import {
  enroll,
  resetUser,
  PLAYABLE_COURSE_ID,
  PLAYABLE_COURSE_SLUG,
  PLAYABLE_LESSON_ID,
  FILLER_LESSON_ID,
} from "./db";

// LE-8 — course-site click-path E2E (placeholder-level, no Bunny). Proves the
// site + flow today: landing -> catalog -> detail -> gated watch, across all
// three access states (logged-out, enrolled, not-enrolled) and a filler course.
// Real signup runs through the UI (the only path that mints a Better-Auth
// password); the enrollment is granted directly in the DB. Serial because the
// tests share one throwaway student and single-active-session would otherwise
// let parallel logins revoke each other.

const EMAIL = "e2e-student@example.com";
const PASSWORD = "e2e-password-123";
const NAME = "E2E Student";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await resetUser(EMAIL);
});

test.afterAll(async () => {
  await resetUser(EMAIL);
});

test("public click-path: landing → catalog → detail → Start watching bounces to login", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /curious to capable/i }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Browse courses" }).click();
  await expect(page).toHaveURL(/\/courses$/);

  await page
    .getByRole("link", { name: /The Complete Web Development Bootcamp/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/courses/${PLAYABLE_COURSE_SLUG}$`));
  await expect(
    page.getByRole("heading", { name: "The Complete Web Development Bootcamp" }),
  ).toBeVisible();

  // Logged out → Start watching bounces to /login with a returnTo back here.
  await page.getByRole("link", { name: "Start watching" }).first().click();
  await expect(page).toHaveURL(/\/login\?returnTo=/);
});

test("not-enrolled: a fresh account is denied the player", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(NAME);
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();

  // Signup logs the user in and lands them on the landing page.
  await expect(page).toHaveURL(/\/$/);

  // The fresh account is enrolled in nothing → the gate refuses.
  await page.goto(`/watch/${PLAYABLE_LESSON_ID}`);
  await expect(
    page.getByRole("heading", { name: "No access yet" }),
  ).toBeVisible();
});

test("enrolled: the player shows the viewer's watermark; filler course dead-ends", async ({
  page,
}) => {
  // Grant access to the user signed up in the previous (serial) test.
  await enroll(EMAIL, PLAYABLE_COURSE_ID);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  // Enrolled → the placeholder player renders with the viewer's identity in the
  // watermark (shown, not told).
  await page.goto(`/watch/${PLAYABLE_LESSON_ID}`);
  const watermark = page.getByTestId("watermark");
  await expect(watermark).toBeVisible();
  await expect(watermark).toContainText(EMAIL);
  await expect(watermark).toContainText(NAME);
  await expect(page.getByText(/Now playing:/)).toBeVisible();

  // A filler course the user is NOT enrolled in dead-ends gracefully.
  await page.goto(`/watch/${FILLER_LESSON_ID}`);
  await expect(
    page.getByRole("heading", { name: "No access yet" }),
  ).toBeVisible();
});
