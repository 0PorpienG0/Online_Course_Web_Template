import { test, expect, type Page, type BrowserContext } from "@playwright/test";

import { resetUser, setRole, makeCourseForTeacher, removeCourse, seedAuthUser } from "./db";
import { signIn } from "./auth";

// T3 — admin course-authoring E2E. Proves the whole surface end to end
// against a real DB: an admin signs up, is promoted, creates a course
// through the /admin/courses/new form, is redirected straight to that
// course's editor, edits its metadata, and the edit survives a reload. Also
// covers the list-level scoping already proven at the enroll-dropdown level
// in admin-enroll.spec.ts (T1/T2): a teacher sees only their own courses,
// an admin sees every course. Serial: one shared admin session, mirroring
// admin-provisioning.spec.ts's single-BrowserContext pattern.

const ADMIN_EMAIL = "e2e-ac-admin@example.com";
const ADMIN_PASSWORD = "e2e-ac-password-123";
const ADMIN_NAME = "E2E AC Admin";

const TEACHER_A_EMAIL = "e2e-ac-teacher-a@example.com";
const TEACHER_A_PASSWORD = "e2e-ac-password-123";
const TEACHER_A_NAME = "E2E AC Teacher A";

const COURSE_X_ID = "e2e-ac-course-x";
const COURSE_X_SLUG = "e2e-ac-course-x-slug";
const COURSE_X_TITLE = "E2E AC Course X (Teacher A)";

const NEW_COURSE_TITLE = "E2E AC Brand New Course";
const NEW_COURSE_DESCRIPTION = "A description added during editing.";

const ALL_EMAILS = [ADMIN_EMAIL, TEACHER_A_EMAIL];

test.describe.configure({ mode: "serial" });

let context: BrowserContext;
let page: Page;
let createdCourseId: string | null = null;

test.beforeAll(async ({ browser }) => {
  // Drop the owned-course fixture BEFORE resetting its teacher: Course.teacher
  // has no cascade, so deleting the user first would fail the FK if a prior
  // run left the course row behind.
  removeCourse(COURSE_X_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  if (createdCourseId) removeCourse(createdCourseId);
  removeCourse(COURSE_X_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
  await context.close();
});

// Sign the admin up through the real UI (the only path that mints a
// Better-Auth password), then promote to admin in the DB.
test("an admin signs up and is promoted", async () => {
  seedAuthUser(ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD);
  await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD);

  setRole(ADMIN_EMAIL, "admin");

  // The /admin subtree is now reachable (role read fresh per request). The
  // list page's own heading is Thai post-redesign (PageTitle "คอร์สทั้งหมด");
  // the admin layout's own nav header was removed (redundant with the /admin
  // hub's quick-actions strip and the app sidebar's single "Admin" entry).
  await page.goto("/admin/courses");
  await expect(page.getByRole("heading", { name: "คอร์สทั้งหมด" })).toBeVisible();
});

test("admin creates a course and is redirected to its editor", async () => {
  await page.goto("/admin/courses/new");
  await expect(page.getByRole("heading", { name: "New course" })).toBeVisible();

  await page.getByLabel("Title").fill(NEW_COURSE_TITLE);
  // Admin actor: the teacher picker is present; assign the course to the
  // admin's own account (D2 allows an admin's client-supplied teacherId to
  // be used as-is, including themself).
  await page.selectOption("#teacher", { label: `${ADMIN_NAME} (${ADMIN_EMAIL})` });

  await page.getByRole("button", { name: /Create course/ }).click();

  await expect(page).toHaveURL(/\/admin\/courses\/[^/]+$/);
  await expect(page.getByRole("heading", { name: NEW_COURSE_TITLE })).toBeVisible();

  const url = page.url();
  createdCourseId = url.split("/admin/courses/")[1] ?? null;
  expect(createdCourseId).toBeTruthy();
});

test("admin edits the new course's metadata and it persists on reload", async () => {
  expect(createdCourseId).toBeTruthy();
  await page.goto(`/admin/courses/${createdCourseId}`);

  // Post-redesign the editor is tabbed (V1 underline composition, defaults to
  // the "เนื้อหา" content tab) — metadata fields live in the "รายละเอียด"
  // (Details) panel and are hidden until that tab is activated.
  await page.getByRole("tab", { name: "รายละเอียด" }).click();

  await page.getByLabel("Description").fill(NEW_COURSE_DESCRIPTION);
  await page.getByLabel("Price (THB)").fill("990");
  await page.getByRole("button", { name: /Save changes/ }).click();

  await expect(page.getByRole("status")).toContainText(/Saved/);

  // Reload resets the Tabs to its uncontrolled defaultValue ("เนื้อหา") —
  // re-activate "รายละเอียด" before re-checking the persisted field values.
  await page.reload();
  await page.getByRole("tab", { name: "รายละเอียด" }).click();
  await expect(page.getByLabel("Description")).toHaveValue(NEW_COURSE_DESCRIPTION);
  await expect(page.getByLabel("Price (THB)")).toHaveValue("990");
});

test("admin course editor offers a back link to the courses list", async () => {
  expect(createdCourseId).toBeTruthy();
  await page.goto(`/admin/courses/${createdCourseId}`);

  const backLink = page.getByRole("link", { name: "คอร์สทั้งหมด" });
  await expect(backLink).toBeVisible();
  await backLink.click();

  await expect(page).toHaveURL(/\/admin\/courses$/);
  await expect(page.getByRole("heading", { name: "คอร์สทั้งหมด" })).toBeVisible();
});

test("teacher sees only their own course in the courses list", async () => {
  await page.context().clearCookies();
  seedAuthUser(TEACHER_A_EMAIL, TEACHER_A_NAME, TEACHER_A_PASSWORD);
  await signIn(page, TEACHER_A_EMAIL, TEACHER_A_PASSWORD);

  setRole(TEACHER_A_EMAIL, "teacher");
  makeCourseForTeacher(COURSE_X_ID, COURSE_X_SLUG, COURSE_X_TITLE, TEACHER_A_EMAIL);

  await page.goto("/admin/courses");
  await expect(page.getByRole("heading", { name: "คอร์สทั้งหมด" })).toBeVisible();

  await expect(page.getByRole("link", { name: COURSE_X_TITLE })).toBeVisible();
  // The admin-owned course from the earlier tests belongs to a different
  // actor — must not appear in teacher A's scoped list.
  await expect(page.getByRole("link", { name: NEW_COURSE_TITLE })).toHaveCount(0);

  // No "New course" teacher picker needed to prove scoping — the new-course
  // form itself has no teacher select for a teacher actor.
  await page.goto("/admin/courses/new");
  await expect(page.locator("#teacher")).toHaveCount(0);
});

test("admin sees courses from every teacher in the courses list", async () => {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/admin/courses");
  await expect(page.getByRole("link", { name: COURSE_X_TITLE })).toBeVisible();
  await expect(page.getByRole("link", { name: NEW_COURSE_TITLE })).toBeVisible();
});

// T4 — type-to-confirm delete. Still on the admin session from the previous
// test: admin owns NEW_COURSE_TITLE (assigned to themself in the "creates a
// course" test above), so this exercises the owner-delete path, not the
// non-owner-refusal path (that's proven at the core-test level in
// delete-course-core.test.ts).
test("admin deletes the course via type-to-confirm; wrong title keeps the button disabled", async () => {
  expect(createdCourseId).toBeTruthy();
  await page.goto(`/admin/courses/${createdCourseId}`);

  // Post-redesign the delete UI is click-to-reveal: the "โซนอันตราย" (Danger)
  // tab starts with a plain "ลบคอร์ส" button; clicking it reveals the
  // original CourseDeleteSection block (unchanged internals — still English,
  // still gated by exact-title retype) below.
  await page.getByRole("tab", { name: "โซนอันตราย" }).click();
  await page.getByRole("button", { name: "ลบคอร์ส" }).click();

  const deleteButton = page.getByRole("button", { name: /Delete course/ });
  await expect(deleteButton).toBeDisabled();

  await page.getByLabel(/Type .* to confirm/).fill("Not The Right Title");
  await expect(deleteButton).toBeDisabled();

  await page.getByLabel(/Type .* to confirm/).fill(NEW_COURSE_TITLE);
  await expect(deleteButton).toBeEnabled();
  await deleteButton.click();

  await expect(page).toHaveURL(/\/admin\/courses$/);
  await expect(page.getByRole("link", { name: NEW_COURSE_TITLE })).toHaveCount(0);

  // Deleted for real — this test's own afterAll removeCourse(createdCourseId)
  // call becomes a harmless no-op.
  createdCourseId = null;
});
