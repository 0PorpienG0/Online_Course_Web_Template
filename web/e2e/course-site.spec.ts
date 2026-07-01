import { test, expect } from "@playwright/test";

import {
  enroll,
  resetUser,
  PLAYABLE_COURSE_ID,
  PLAYABLE_COURSE_SLUG,
  PLAYABLE_LESSON_ID,
} from "./db";

// LE-8 / T8 — course-site click-path E2E (placeholder-level, no Bunny). Proves
// the site + flow today: landing -> catalog -> gated detail -> gated watch,
// across all three access states (logged-out, enrolled, not-enrolled), plus
// the enrolled course-home accordion and the end-of-video -> next-lesson hop.
//
// Rewritten for the course-details redesign (T6/T7): /courses/[slug] is now
// GATED (logged-out -> /login; not-enrolled -> "No access yet"; enrolled -> a
// chapter/lesson accordion "course home", not a public flat lesson list).
//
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

test("gated detail: logged-out course link bounces to /login (regression)", async ({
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

  // The detail page is gated now — a logged-out visitor bounces straight to
  // /login with a returnTo back to the course they clicked.
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  expect(decodeURIComponent(page.url())).toContain(
    `/courses/${PLAYABLE_COURSE_SLUG}`,
  );
});

test("not-enrolled: a fresh account is denied both the course home and the player", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(NAME);
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();

  // Signup logs the user in and lands them on the landing page.
  await expect(page).toHaveURL(/\/$/);

  // The fresh account is enrolled in nothing → the course-home gate refuses.
  await page.goto(`/courses/${PLAYABLE_COURSE_SLUG}`);
  await expect(
    page.getByRole("heading", { name: "No access yet" }),
  ).toBeVisible();

  // ...and so does the watch-page gate.
  await page.goto(`/watch/${PLAYABLE_LESSON_ID}`);
  await expect(
    page.getByRole("heading", { name: "No access yet" }),
  ).toBeVisible();
});

test("enrolled: course home renders the chapter/lesson accordion; a lesson row opens the watch page", async ({
  page,
}) => {
  // Grant access to the user signed up in the previous (serial) test.
  await enroll(EMAIL, PLAYABLE_COURSE_ID);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  // Enrolled → the course-home renders: title, "Chapters" section, and a
  // lesson row for Lesson 1 with a "Start" action label (first chapter is
  // open by default in "detail" mode).
  await page.goto(`/courses/${PLAYABLE_COURSE_SLUG}`);
  await expect(
    page.getByRole("heading", { name: "The Complete Web Development Bootcamp" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /Chapters/ }),
  ).toBeVisible();

  const lessonRow = page.getByRole("link", { name: /Lesson 1 — Intro/ });
  await expect(lessonRow).toBeVisible();
  await expect(lessonRow.getByText(/^(Start|Resume|Rewatch)$/)).toBeVisible();

  // Click the lesson-1 row → it's a whole-row Link to /watch/{lessonId}.
  await lessonRow.click();
  await expect(page).toHaveURL(new RegExp(`/watch/${PLAYABLE_LESSON_ID}`));

  const watermark = page.getByTestId("watermark");
  await expect(watermark).toBeVisible();
  await expect(watermark).toContainText(EMAIL);
});

test("finish lesson 1: the end-of-video card advances to lesson 2", async ({
  page,
}) => {
  // Each Playwright test gets a fresh browser context (no shared cookies even in
  // serial mode), so log in again. The enrollment granted in the previous test
  // persists in the DB (only cleaned up in afterAll), so this session is enrolled.
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(`/watch/${PLAYABLE_LESSON_ID}`);

  const video = page.locator("video");
  await expect(video).toHaveCount(1);

  // The placeholder Bunny env won't actually decode/play a real stream, so we
  // dispatch a synthetic `ended` DOM event directly on the <video> element —
  // the same event CoursePlayer's onEnded handler listens for.
  await video.evaluate((v) => v.dispatchEvent(new Event("ended")));

  const endCard = page.getByTestId("lesson-complete-card");
  await expect(endCard).toBeVisible();
  await expect(endCard.getByText("Lesson complete")).toBeVisible();
  const continueButton = endCard.getByRole("button", {
    name: /continue to next lesson/i,
  });
  await expect(continueButton).toBeVisible();

  await continueButton.click();
  await expect(page).toHaveURL(/\/watch\/seed-node-lesson-2/);
});
