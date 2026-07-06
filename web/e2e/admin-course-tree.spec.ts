import { test, expect, type Page, type BrowserContext } from "@playwright/test";

import { resetUser, setRole, makeCourseForTeacher, removeCourse } from "./db";

// T5-ui — admin course-tree-authoring E2E. Proves the tree editor end to end
// against a real DB: a teacher opens their course's editor (a bare course with
// no content nodes, from the mkcourse fixture — same fixture admin-courses.spec.ts
// uses for actor-scoped listing), adds a section, adds a lesson under it,
// reorders two lessons, then deletes a lesson and a section, asserting the
// tree reflects each change. Serial: one shared teacher session, mirroring
// admin-courses.spec.ts / admin-provisioning.spec.ts's single-BrowserContext
// pattern.

const TEACHER_EMAIL = "e2e-act-teacher@example.com";
const TEACHER_PASSWORD = "e2e-act-password-123";
const TEACHER_NAME = "E2E ACT Teacher";

const COURSE_ID = "e2e-act-course";
const COURSE_SLUG = "e2e-act-course-slug";
const COURSE_TITLE = "E2E ACT Course";

const SECTION_TITLE = "Getting Started";
const LESSON_A_TITLE = "Welcome Video";
const LESSON_B_TITLE = "Setup Guide";

const ALL_EMAILS = [TEACHER_EMAIL];

test.describe.configure({ mode: "serial" });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  // Drop the owned-course fixture BEFORE resetting its teacher: Course.teacher
  // has no cascade, so deleting the user first would fail the FK if a prior
  // run left the course row behind.
  removeCourse(COURSE_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  removeCourse(COURSE_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
  await context.close();
});

test("a teacher signs up, is promoted, and owns a bare course fixture", async () => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(TEACHER_NAME);
  await page.getByPlaceholder("Email").fill(TEACHER_EMAIL);
  await page.getByPlaceholder(/Password/).fill(TEACHER_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(TEACHER_EMAIL, "teacher");
  makeCourseForTeacher(COURSE_ID, COURSE_SLUG, COURSE_TITLE, TEACHER_EMAIL);
});

test("the editor shows the empty state for a course with no content", async () => {
  await page.goto(`/admin/courses/${COURSE_ID}`);
  await expect(page.getByRole("heading", { name: COURSE_TITLE })).toBeVisible();
  await expect(page.getByText(/no sections yet/i)).toBeVisible();
});

test("adds a section and a lesson under it", async () => {
  await page.getByLabel(/new section title/i).fill(SECTION_TITLE);
  await page.getByRole("button", { name: /add section/i }).click();

  await expect(page.getByRole("heading", { name: SECTION_TITLE })).toBeVisible();
  await expect(page.getByText(/no sections yet/i)).toHaveCount(0);

  await page.getByLabel(new RegExp(`new lesson title for ${SECTION_TITLE}`, "i")).fill(LESSON_A_TITLE);
  await page.getByRole("button", { name: /^add lesson$/i }).click();

  await expect(page.getByText(LESSON_A_TITLE)).toBeVisible();
});

test("adds a second lesson and reorders it above the first", async () => {
  await page.getByLabel(new RegExp(`new lesson title for ${SECTION_TITLE}`, "i")).fill(LESSON_B_TITLE);
  await page.getByRole("button", { name: /^add lesson$/i }).click();
  await expect(page.getByText(LESSON_B_TITLE)).toBeVisible();

  // Lesson A is first (up disabled), Lesson B is last (down disabled).
  await expect(page.getByRole("button", { name: new RegExp(`move lesson ${LESSON_A_TITLE} up`, "i") })).toBeDisabled();
  await expect(page.getByRole("button", { name: new RegExp(`move lesson ${LESSON_B_TITLE} down`, "i") })).toBeDisabled();

  await page.getByRole("button", { name: new RegExp(`move lesson ${LESSON_B_TITLE} up`, "i") }).click();

  // Lesson B is now first, so its own "up" button becomes disabled.
  await expect(page.getByRole("button", { name: new RegExp(`move lesson ${LESSON_B_TITLE} up`, "i") })).toBeDisabled();
  await expect(page.getByRole("button", { name: new RegExp(`move lesson ${LESSON_A_TITLE} up`, "i") })).toBeEnabled();
});

test("deletes a lesson, then deletes the section, back to the empty state", async () => {
  await page.getByRole("button", { name: new RegExp(`delete lesson ${LESSON_A_TITLE}`, "i") }).click();
  await page.getByRole("button", { name: /confirm delete/i }).click();
  await expect(page.getByText(LESSON_A_TITLE)).toHaveCount(0);
  await expect(page.getByText(LESSON_B_TITLE)).toBeVisible();

  await page.getByRole("button", { name: new RegExp(`delete section ${SECTION_TITLE}`, "i") }).click();
  await page.getByRole("button", { name: /confirm delete/i }).click();

  await expect(page.getByRole("heading", { name: SECTION_TITLE })).toHaveCount(0);
  await expect(page.getByText(LESSON_B_TITLE)).toHaveCount(0);
  await expect(page.getByText(/no sections yet/i)).toBeVisible();
});
