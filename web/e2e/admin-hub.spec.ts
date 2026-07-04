import { test, expect, type Page, type BrowserContext } from "@playwright/test";

import { resetUser, setRole } from "./db";

// admin-hub E2E. Proves the role-aware /admin hub (adminSurfacesForRole) end
// to end against a real DB, and locks in the teacher-can-register capability
// flip (teachers may now Register new student accounts, but NOT reach
// Leases/force-release, which stays admin-only):
//
//   1. a teacher's hub is filtered to Enroll/Register/Revoke, no Leases
//   2. an admin's hub shows all four surfaces
//   3. a teacher can actually complete a registration end to end (insurance
//      that the capability flip isn't just a UI label — the underlying
//      action really allows it)
//
// Assertions are scoped to <main> (the hub's own content) to disambiguate
// from the header nav, which renders the same role-filtered surface list.
//
// Serial + shared session, same pattern as admin-provisioning.spec.ts: tests
// 1 and 3 reuse one signed-in teacher session; test 2 switches to a fresh
// admin session via clearCookies.

const TEACHER_EMAIL = "e2e-ah-teacher@example.com";
const TEACHER_PASSWORD = "e2e-ah-password-123";
const TEACHER_NAME = "E2E AH Teacher";

const ADMIN_EMAIL = "e2e-ah-admin@example.com";
const ADMIN_PASSWORD = "e2e-ah-password-123";
const ADMIN_NAME = "E2E AH Admin";

const NEW_STUDENT_EMAIL = "e2e-ah-newstudent@example.com";
const NEW_STUDENT_NAME = "E2E AH New Student";

const ALL_EMAILS = [TEACHER_EMAIL, ADMIN_EMAIL, NEW_STUDENT_EMAIL];

test.describe.configure({ mode: "serial" });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  for (const email of ALL_EMAILS) await resetUser(email);
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  for (const email of ALL_EMAILS) await resetUser(email);
  await context.close();
});

test("teacher hub is role-filtered: Enroll/Register/Revoke, no Leases", async () => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(TEACHER_NAME);
  await page.getByPlaceholder("Email").fill(TEACHER_EMAIL);
  await page.getByPlaceholder(/Password/).fill(TEACHER_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(TEACHER_EMAIL, "teacher");

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();

  // Assert on the card HEADINGS (exact labels) not the link accessible names:
  // a link's name concatenates its description, and "…enrolled in" on the
  // Revoke card substring-collides with "Enroll". Headings carry only the label.
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Enroll", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Register", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Revoke", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Leases", exact: true })).toHaveCount(0);
});

// ★ Security-boundary insurance: proves the teacher-can-register capability
// flip works end to end (server action, not just the hub UI showing a card).
test("teacher can complete a registration via the hub", async () => {
  const main = page.locator("main");
  await main.locator('a[href="/admin/register"]').click();
  await expect(page).toHaveURL(/\/admin\/register/);
  await expect(
    page.getByRole("heading", { name: /Register a student/i }),
  ).toBeVisible();

  await page.getByLabel("Name").fill(NEW_STUDENT_NAME);
  await page.getByLabel("Email").fill(NEW_STUDENT_EMAIL);
  await page.getByRole("button", { name: /Register student/ }).click();

  const status = page.getByRole("status");
  // createUser hashes the temp password server-side, which can take longer
  // than the default 5s assertion timeout under a real dev server.
  await expect(status).toBeVisible({ timeout: 15_000 });
  await expect(status).toContainText(/temporary password/i);

  const tempPw = (await page.locator("code").first().textContent())?.trim();
  expect(tempPw).toBeTruthy();
  expect((tempPw ?? "").length).toBeGreaterThanOrEqual(12);
});

test("admin hub shows all four surfaces", async () => {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(ADMIN_NAME);
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(ADMIN_EMAIL, "admin");

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();

  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Enroll", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Register", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Revoke", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Leases", exact: true })).toBeVisible();
});
