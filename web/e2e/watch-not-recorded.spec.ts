import { test, expect } from "@playwright/test";

import {
  enroll,
  resetUser,
  seedUnrecordedCourse,
  UNRECORDED_COURSE_ID,
  UNRECORDED_COURSE_SLUG,
  UNRECORDED_LESSON_ID,
} from "./db";

// PR2/T6 — a title-only lesson (bunnyVideoId still null; PR-3 hasn't
// recorded a video for it yet) must render a "coming soon" watch page, not
// crash trying to mount <CoursePlayer> against a nonexistent video. Fixture:
// seedUnrecordedCourse() upserts one chapter + one lesson with no
// bunnyVideoId. Serial, mirroring course-site.spec.ts's shared-student
// pattern.

const EMAIL = "e2e-unrecorded-student@example.com";
const PASSWORD = "e2e-password-123";
const NAME = "E2E Unrecorded Student";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await resetUser(EMAIL);
  seedUnrecordedCourse();
});

test.afterAll(async () => {
  await resetUser(EMAIL);
});

test("enrolled student opens a lesson with no recorded video: sees 'coming soon', no player, no crash", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(NAME);
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await enroll(EMAIL, UNRECORDED_COURSE_ID);

  await page.goto(`/watch/${UNRECORDED_LESSON_ID}`);

  // Coming-soon card, not the player.
  await expect(
    page.getByRole("heading", { name: "Coming soon" }),
  ).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
  await expect(page.getByTestId("watermark")).toHaveCount(0);
});

test("outline rows for an unrecorded lesson show a 'coming soon' marker and no play CTA", async ({
  page,
}) => {
  // Re-affirm the enrollment granted in the previous (serial) test rather
  // than relying on ordering — enroll() is an idempotent upsert.
  await enroll(EMAIL, UNRECORDED_COURSE_ID);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  // The course-home outline is where a viewer discovers the lesson before
  // clicking into /watch — assert the row itself carries the not-ready hint.
  await page.goto(`/courses/${UNRECORDED_COURSE_SLUG}`);
  const lessonRow = page.getByRole("link", { name: /Not Recorded Yet/ });
  await expect(lessonRow).toBeVisible();
  await expect(lessonRow.getByText("Coming soon")).toBeVisible();
  await expect(lessonRow.getByText(/^(Start|Resume|Rewatch)$/)).toHaveCount(0);
});
