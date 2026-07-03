import { test, expect } from "@playwright/test";

import {
  enroll,
  resetUser,
  seedChapterlessCourse,
  seedSoloCourse,
  CHAPTERLESS_COURSE_ID,
  CHAPTERLESS_LESSON_ID,
  PLAYABLE_COURSE_ID,
  PLAYABLE_COURSE_SLUG,
  PLAYABLE_LESSON_ID,
  SOLO_COURSE_ID,
  SOLO_LESSON_ID,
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
  // Closed-app pivot: there is no more landing/catalog to click through —
  // /courses is itself gated now. Go straight at the course detail route.
  await page.goto(`/courses/${PLAYABLE_COURSE_SLUG}`);

  // The detail page is gated — a logged-out visitor bounces straight to
  // /login with a returnTo back to the course they tried to open.
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  expect(decodeURIComponent(page.url())).toContain(
    `/courses/${PLAYABLE_COURSE_SLUG}`,
  );
});

test("gated watch: logged-out visitor to /watch/[lessonId] bounces to /login with returnTo (regression)", async ({
  page,
}) => {
  await page.goto(`/watch/${PLAYABLE_LESSON_ID}`);

  await expect(page).toHaveURL(/\/login\?returnTo=/);
  expect(decodeURIComponent(page.url())).toContain(
    `/watch/${PLAYABLE_LESSON_ID}`,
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

  // Regression (PR2/T5): the detail page's progress header — "N / M lessons"
  // text + progress bar — still renders after OutlineProgressHeader was
  // extracted out of this page's inline markup (E1). Nothing completed yet
  // in this run, so it reads "0 / 2 lessons" (toBeAttached, not toBeVisible:
  // at 0% completion the bar's fill div is 0px wide).
  await expect(page.getByTestId("outline-progress-bar")).toBeAttached();
  await expect(page.getByText("0 / 2 lessons")).toBeVisible();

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

test("watch page: multi-lesson course shows the sidebar rail with progress and marks the current lesson (PR2/T4)", async ({
  page,
}) => {
  // Re-affirm the enrollment granted earlier in the (serial) suite rather than
  // relying on test order — enroll() is an idempotent upsert.
  await enroll(EMAIL, PLAYABLE_COURSE_ID);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(`/watch/${PLAYABLE_LESSON_ID}`);

  // Rail present (>= 2 lessons in the course): progress header + outline.
  // Nothing has been completed yet in this run, so it reads "0 / 2 lessons".
  // (toBeAttached, not toBeVisible: at 0% completion the bar's fill div is
  // 0px wide, which Playwright's visibility check treats as hidden even
  // though its track/container is on screen.)
  await expect(page.getByTestId("outline-progress-bar")).toBeAttached();
  await expect(page.getByText("0 / 2 lessons")).toBeVisible();

  // The rail lists both lessons — the other lesson is a visible second row.
  const otherLessonRow = page.getByRole("link", { name: /Lesson 2 — Main/ });
  await expect(otherLessonRow).toBeVisible();

  // The current lesson's row is marked "Now playing" with aria-current="page".
  const currentLessonRow = page.getByRole("link", { name: /Lesson 1 — Intro/ });
  await expect(currentLessonRow).toHaveAttribute("aria-current", "page");
  await expect(currentLessonRow.getByText("Now playing")).toBeVisible();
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

test("watch page: single-lesson course shows no sidebar rail (PR2/T4)", async ({
  page,
}) => {
  seedSoloCourse();
  await enroll(EMAIL, SOLO_COURSE_ID);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(`/watch/${SOLO_LESSON_ID}`);

  // Exactly one lesson in the course -> no rail: no progress bar, no
  // "Now playing" row, no second lesson link. The player still renders.
  await expect(page.getByTestId("outline-progress-bar")).toHaveCount(0);
  await expect(page.getByText("Now playing")).toHaveCount(0);
  await expect(page.getByTestId("watermark")).toBeVisible();
});

test("watch page: a course with no chapters at all shows no sidebar rail (PR2/T4 gap G4)", async ({
  page,
}) => {
  // getCourseOutline (get-course-outline.ts) only ever returns a JS `null`
  // when the Course row itself is missing — unreachable here because
  // ContentNode.courseId is a real FK, so a lesson can't exist without its
  // course. The closest DB state reachable through this route's happy path
  // is a lesson with NO parent chapter/container at all: mapRowsToOutline
  // then produces `chapters: []`, so flattenLessons/showRail behave exactly
  // as the "null outline" gap describes (zero lessons to browse -> no rail).
  seedChapterlessCourse();
  await enroll(EMAIL, CHAPTERLESS_COURSE_ID);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(`/watch/${CHAPTERLESS_LESSON_ID}`);

  await expect(page.getByTestId("outline-progress-bar")).toHaveCount(0);
  await expect(page.getByText("Now playing")).toHaveCount(0);
  await expect(page.getByTestId("watermark")).toBeVisible();
});
