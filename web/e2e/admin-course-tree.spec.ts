import { test, expect, type Page, type BrowserContext } from "@playwright/test";

import { resetUser, setRole, makeCourseForTeacher, removeCourse, seedAuthUser } from "./db";
import { signIn } from "./auth";

// T5-ui — admin course-tree-authoring E2E. Proves the tree editor end to end
// against a real DB: a teacher opens their course's editor (a bare course with
// no content nodes, from the mkcourse fixture — same fixture admin-courses.spec.ts
// uses for actor-scoped listing), adds a section, adds a lesson under it,
// reorders two lessons, then deletes a lesson and a section, asserting the
// tree reflects each change. Serial: one shared teacher session, mirroring
// admin-courses.spec.ts / admin-provisioning.spec.ts's single-BrowserContext
// pattern.
//
// V4 row anatomy — reorder stays inline (move up/down), but rename/publish/
// delete now live behind a per-row kebab menu, and every aria-label in this
// row is Thai. These label builders are copied literally (not imported) from
// features/admin/ui/course-tree-row.tsx, matching this suite's existing
// convention of asserting against real strings rather than reaching into
// app source from e2e/.
const sectionKebabLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบท "${title}"`;
const sectionDeleteLabel = (title: string) => `ลบบท "${title}"`;
const lessonMoveUpLabel = (title: string) => `ย้ายบทเรียน "${title}" ขึ้น`;
const lessonMoveDownLabel = (title: string) => `ย้ายบทเรียน "${title}" ลง`;
const lessonKebabLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบทเรียน "${title}"`;
const lessonDeleteLabel = (title: string) => `ลบบทเรียน "${title}"`;

// tree-row-v4-refinements (3b) — "Add row" now inserts a local-only draft
// (no server call) that renders through the SAME rename-form as an
// in-progress rename; only Save actually fires createSectionAction/
// createLessonAction. Copied literally from course-tree-row.tsx, same
// convention as the labels above. The draft's rename-input aria-label is
// `Rename section ${title}` / `Rename lesson ${title}` with `title` still
// "" (blank until Save reconciles it) — matched below with a regex that
// tolerates the trailing space rather than asserting on it.
const addSectionRowLabel = () => `เพิ่มบทใหม่`;
const addLessonRowLabel = (sectionTitle: string) => `เพิ่มบทเรียนใหม่ในบท "${sectionTitle}"`;
const DRAFT_SECTION_INPUT = /^rename section\s*$/i;
const DRAFT_LESSON_INPUT = /^rename lesson\s*$/i;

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
  seedAuthUser(TEACHER_EMAIL, TEACHER_NAME, TEACHER_PASSWORD);
  await signIn(page, TEACHER_EMAIL, TEACHER_PASSWORD);

  setRole(TEACHER_EMAIL, "teacher");
  makeCourseForTeacher(COURSE_ID, COURSE_SLUG, COURSE_TITLE, TEACHER_EMAIL);
});

test("the editor shows the empty state for a course with no content", async () => {
  await page.goto(`/admin/courses/${COURSE_ID}`);
  await expect(page.getByRole("heading", { name: COURSE_TITLE })).toBeVisible();
  await expect(page.getByText(/no sections yet/i)).toBeVisible();
});

test("adds a section and a lesson under it", async () => {
  await page.getByLabel(addSectionRowLabel()).click();
  await page.getByLabel(DRAFT_SECTION_INPUT).fill(SECTION_TITLE);
  await page.getByRole("button", { name: /^save$/i }).click();

  await expect(page.getByRole("heading", { name: SECTION_TITLE })).toBeVisible();
  await expect(page.getByText(/no sections yet/i)).toHaveCount(0);

  await page.getByLabel(addLessonRowLabel(SECTION_TITLE)).click();
  await page.getByLabel(DRAFT_LESSON_INPUT).fill(LESSON_A_TITLE);
  await page.getByRole("button", { name: /^save$/i }).click();

  await expect(page.getByText(LESSON_A_TITLE)).toBeVisible();
});

test("adds a second lesson and reorders it above the first", async () => {
  await page.getByLabel(addLessonRowLabel(SECTION_TITLE)).click();
  await page.getByLabel(DRAFT_LESSON_INPUT).fill(LESSON_B_TITLE);
  await page.getByRole("button", { name: /^save$/i }).click();
  await expect(page.getByText(LESSON_B_TITLE)).toBeVisible();

  // Lesson A is first (up disabled), Lesson B is last (down disabled).
  await expect(page.getByLabel(lessonMoveUpLabel(LESSON_A_TITLE))).toBeDisabled();
  await expect(page.getByLabel(lessonMoveDownLabel(LESSON_B_TITLE))).toBeDisabled();

  await page.getByLabel(lessonMoveUpLabel(LESSON_B_TITLE)).click();

  // Lesson B is now first, so its own "up" button becomes disabled.
  await expect(page.getByLabel(lessonMoveUpLabel(LESSON_B_TITLE))).toBeDisabled();
  await expect(page.getByLabel(lessonMoveUpLabel(LESSON_A_TITLE))).toBeEnabled();
});

test("deletes a lesson, then deletes the section, back to the empty state", async () => {
  // V4 row anatomy — delete lives behind the row's kebab menu.
  await page.getByLabel(lessonKebabLabel(LESSON_A_TITLE)).click();
  await page.getByRole("menuitem", { name: lessonDeleteLabel(LESSON_A_TITLE) }).click();
  await page.getByRole("button", { name: /confirm delete/i }).click();
  await expect(page.getByText(LESSON_A_TITLE)).toHaveCount(0);
  await expect(page.getByText(LESSON_B_TITLE)).toBeVisible();

  await page.getByLabel(sectionKebabLabel(SECTION_TITLE)).click();
  await page.getByRole("menuitem", { name: sectionDeleteLabel(SECTION_TITLE) }).click();
  await page.getByRole("button", { name: /confirm delete/i }).click();

  await expect(page.getByRole("heading", { name: SECTION_TITLE })).toHaveCount(0);
  await expect(page.getByText(LESSON_B_TITLE)).toHaveCount(0);
  await expect(page.getByText(/no sections yet/i)).toBeVisible();
});
