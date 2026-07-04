import { test, expect } from "@playwright/test";

import {
  resetUser,
  setRole,
  makeUser,
  makeLease,
  makeCourseForTeacher,
  removeCourse,
  PLAYABLE_COURSE_ID,
} from "./db";

// T11 — admin-direct enrollment E2E (Branch B). Proves the whole surface end to
// end against a real DB: an admin signs up through the UI, is promoted to admin,
// then enrolls a single student, bulk-enrolls several, and force-releases a
// stuck playback lease. Enroll targets are bare user rows (they never log in —
// the admin grants them access), so the assertions are on the admin's own screen
// (the result summary / the lease row disappearing), which exercises the full
// action → DB → response round-trip. Serial: one shared admin session.

const ADMIN_EMAIL = "e2e-admin@example.com";
const ADMIN_PASSWORD = "e2e-password-123";
const ADMIN_NAME = "E2E Admin";

// Bare enroll targets (created directly in the DB; no signup).
const SOLO_EMAIL = "e2e-solo-student@example.com";
const SOLO_NAME = "Solo Student";
const BULK_A_EMAIL = "e2e-bulk-a@example.com";
const BULK_A_NAME = "Bulk Alpha";
const BULK_B_EMAIL = "e2e-bulk-b@example.com";
const BULK_B_NAME = "Bulk Beta";
const LEASE_EMAIL = "e2e-lease-student@example.com";
const LEASE_NAME = "Lease Student";

const COURSE_TITLE = "The Complete Web Development Bootcamp";

// T3 — actor-scoped course-listing fixtures (T1/T2). Teacher A owns exactly
// one course (COURSE_X); the golden seed course (COURSE_TITLE, "Y") is owned
// by a different (seed) teacher, so it doubles as the "not mine" course
// without needing a second teacher signup.
const TEACHER_A_EMAIL = "e2e-ae-teacher-a@example.com";
const TEACHER_A_PASSWORD = "e2e-ae-password-123";
const TEACHER_A_NAME = "E2E AE Teacher A";

const TEACHER_EMPTY_EMAIL = "e2e-ae-teacher-empty@example.com";
const TEACHER_EMPTY_PASSWORD = "e2e-ae-password-123";
const TEACHER_EMPTY_NAME = "E2E AE Teacher Empty";

const COURSE_X_ID = "e2e-ae-course-x";
const COURSE_X_SLUG = "e2e-ae-course-x-slug";
const COURSE_X_TITLE = "E2E AE Course X (Teacher A)";

const ALL_EMAILS = [
  ADMIN_EMAIL,
  SOLO_EMAIL,
  BULK_A_EMAIL,
  BULK_B_EMAIL,
  LEASE_EMAIL,
  TEACHER_A_EMAIL,
  TEACHER_EMPTY_EMAIL,
];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // Drop the owned-course fixture BEFORE resetting its teacher: Course.teacher
  // has no cascade, so deleting the user first would fail the FK if a prior
  // run left the course row behind.
  removeCourse(COURSE_X_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
});

test.afterAll(async () => {
  removeCourse(COURSE_X_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
});

// Sign the admin up through the real UI (the only path that mints a Better-Auth
// password), then promote to admin in the DB.
test("an admin signs up and is promoted", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(ADMIN_NAME);
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(ADMIN_EMAIL, "admin");

  // The /admin subtree is now reachable (role read fresh per request).
  await page.goto("/admin/enroll");
  await expect(
    page.getByRole("heading", { name: "Enroll students" }),
  ).toBeVisible();
});

test("admin enrolls a single student", async ({ page }) => {
  makeUser(SOLO_EMAIL, SOLO_NAME);

  // Each Playwright test gets a fresh browser context (no shared cookies even
  // in serial mode — see course-site.spec.ts), so log in again.
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/admin/enroll");
  await page.selectOption("#course", { label: COURSE_TITLE });

  await page.getByPlaceholder(/Search by name or email/i).fill(SOLO_NAME);
  await page.getByRole("button", { name: /^Search$/ }).click();

  const row = page.locator("li", { hasText: SOLO_EMAIL });
  await row.getByRole("checkbox").check();
  await expect(page.getByText(/Selected students \(1\)/)).toBeVisible();

  await page.getByRole("button", { name: /Enroll 1 student/ }).click();

  await expect(page.getByRole("status")).toContainText(/Enrolled 1/);
});

test("admin bulk-enrolls several students", async ({ page }) => {
  makeUser(BULK_A_EMAIL, BULK_A_NAME);
  makeUser(BULK_B_EMAIL, BULK_B_NAME);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/admin/enroll");
  await page.selectOption("#course", { label: COURSE_TITLE });

  // Both share the "Bulk" name prefix, so one search returns both.
  await page.getByPlaceholder(/Search by name or email/i).fill("Bulk");
  await page.getByRole("button", { name: /^Search$/ }).click();

  await page.locator("li", { hasText: BULK_A_EMAIL }).getByRole("checkbox").check();
  await page.locator("li", { hasText: BULK_B_EMAIL }).getByRole("checkbox").check();
  await expect(page.getByText(/Selected students \(2\)/)).toBeVisible();

  await page.getByRole("button", { name: /Enroll 2 students/ }).click();

  await expect(page.getByRole("status")).toContainText(/Enrolled 2/);
});

test("admin force-releases a stuck playback lease", async ({ page }) => {
  makeUser(LEASE_EMAIL, LEASE_NAME);
  makeLease(LEASE_EMAIL);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/admin/leases");
  await expect(
    page.getByRole("heading", { name: "Active playback leases" }),
  ).toBeVisible();

  const row = page.locator("li", { hasText: LEASE_EMAIL });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: /Release/ }).click();

  // The released lease drops out of the list.
  await expect(page.locator("li", { hasText: LEASE_EMAIL })).toHaveCount(0);
});

// T3 — actor-scoped course listing (T1/T2). The dropdown is a UI convenience
// filter; the real authorization gate is still authorizeAdminAction in
// enroll-core.ts (unchanged) — these tests only cover what's offered to pick.

test("teacher sees only their own course in the enroll dropdown", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(TEACHER_A_NAME);
  await page.getByPlaceholder("Email").fill(TEACHER_A_EMAIL);
  await page.getByPlaceholder(/Password/).fill(TEACHER_A_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(TEACHER_A_EMAIL, "teacher");
  makeCourseForTeacher(COURSE_X_ID, COURSE_X_SLUG, COURSE_X_TITLE, TEACHER_A_EMAIL);

  await page.goto("/admin/enroll");
  await expect(
    page.getByRole("heading", { name: "Enroll students" }),
  ).toBeVisible();

  const options = page.locator("#course option");
  await expect(options.filter({ hasText: COURSE_X_TITLE })).toHaveCount(1);
  // COURSE_TITLE (the golden seed course) belongs to a different teacher —
  // must not appear in teacher A's scoped dropdown.
  await expect(options.filter({ hasText: COURSE_TITLE })).toHaveCount(0);
});

test("admin sees courses from every teacher in the enroll dropdown", async ({ page }) => {
  // Reuses the shared e2e admin promoted in the first test in this file, and
  // relies on COURSE_X (owned by teacher A) still existing from the previous
  // test — proves admin scope isn't limited to a single teacher's courses.
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/admin/enroll");
  const options = page.locator("#course option");
  await expect(options.filter({ hasText: COURSE_TITLE })).toHaveCount(1);
  await expect(options.filter({ hasText: COURSE_X_TITLE })).toHaveCount(1);
});

test("teacher with no courses sees the empty-state instead of the enroll form", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(TEACHER_EMPTY_NAME);
  await page.getByPlaceholder("Email").fill(TEACHER_EMPTY_EMAIL);
  await page.getByPlaceholder(/Password/).fill(TEACHER_EMPTY_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(TEACHER_EMPTY_EMAIL, "teacher");

  await page.goto("/admin/enroll");
  await expect(
    page.getByRole("heading", { name: "Enroll students" }),
  ).toBeVisible();
  await expect(
    page.getByText(/No courses available to enroll into/i),
  ).toBeVisible();
  await expect(page.locator("#course")).toHaveCount(0);
});
