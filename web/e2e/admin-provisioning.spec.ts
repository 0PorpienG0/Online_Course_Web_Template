import { test, expect, type Page, type BrowserContext } from "@playwright/test";

import { resetUser, setRole, makeUser, enroll, PLAYABLE_COURSE_ID } from "./db";

// T10 — admin-provisioning E2E. Proves the whole surface end to end against a
// real DB: admin register (create student acct, temp-password shown-once),
// user-first admin revoke UI, and client change-password on /account. Serial:
// most tests share one admin session; the ★ critical regression here is that
// registerStudentAction must NOT swap the admin's own session to the
// freshly-created student (createUser runs server-side and must not touch the
// calling admin's cookies).
//
// NOTE on session sharing: Playwright's default `page` fixture creates a
// fresh, cookie-less BrowserContext for every test() — even inside a
// `describe.configure({ mode: "serial" })` block, which only guarantees
// ordering, not shared state. Since these tests deliberately log in once and
// reuse that session across tests, we open a single BrowserContext/Page in
// beforeAll (via the `browser` fixture) and reuse it for every test in this
// file, closing it in afterAll. `page.context().clearCookies()` still works
// as the "log out" step because it operates on that same shared context.

const ADMIN_EMAIL = "e2e-ap-admin@example.com";
const ADMIN_PASSWORD = "e2e-ap-password-123";
const ADMIN_NAME = "E2E AP Admin";

const NEW_STUDENT_EMAIL = "e2e-ap-newstudent@example.com";
const NEW_STUDENT_NAME = "E2E AP New Student";

const REGRESSION_EMAIL = "e2e-ap-regression@example.com";
const REGRESSION_NAME = "E2E AP Regression";
const REGRESSION_PASSWORD = "e2e-ap-password-123";

const REVOKE_EMAIL = "e2e-ap-revoke@example.com";
const REVOKE_NAME = "E2E AP Revoke Target";

const ACCOUNT_EMAIL = "e2e-ap-account@example.com";
const ACCOUNT_NAME = "E2E AP Account";
const ACCOUNT_PASSWORD = "e2e-ap-password-123";
const ACCOUNT_NEW_PASSWORD = "e2e-ap-new-password-456";

const COURSE_TITLE = "The Complete Web Development Bootcamp";

const ALL_EMAILS = [
  ADMIN_EMAIL,
  NEW_STUDENT_EMAIL,
  REGRESSION_EMAIL,
  REVOKE_EMAIL,
  ACCOUNT_EMAIL,
];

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

// Sign the admin up through the real UI (the only path that mints a
// Better-Auth password), then promote to admin in the DB.
test("an admin signs up and is promoted", async () => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(ADMIN_NAME);
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(ADMIN_EMAIL, "admin");

  // The /admin subtree is now reachable (role read fresh per request).
  await page.goto("/admin/register");
  await expect(
    page.getByRole("heading", { name: /Register a student/i }),
  ).toBeVisible();

  // Nav now shows the staff-only links.
  await expect(page.getByRole("link", { name: "Register" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Revoke" })).toBeVisible();
});

// ★ CRITICAL regression: registering a student must not swap the admin's own
// session to the freshly-created student.
test("admin registers a new student; temp password works; admin session is not swapped", async () => {
  await page.goto("/admin/register");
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

  // ★ Without clearing cookies, the admin must still be recognized as admin —
  // i.e. NOT bounced to /courses (which would happen if the session had been
  // swapped to the new student, who has role "student").
  await page.goto("/admin/register");
  await expect(
    page.getByRole("heading", { name: /Register a student/i }),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/\/courses/);

  // Prove the temp password actually provisioned a working, correctly-hashed
  // account: log out, sign in as the new student with the temp password.
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(NEW_STUDENT_EMAIL);
  await page.getByPlaceholder(/Password/).fill(tempPw!);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
});

// ★ A3 regression: a brand-new user can still sign up AND sign back in after
// the admin() plugin + banned-column migration (the plugin reads `banned` on
// every sign-in). Independent of the admin session.
test("login-after-plugin regression: sign up then sign back in", async () => {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(REGRESSION_NAME);
  await page.getByPlaceholder("Email").fill(REGRESSION_EMAIL);
  await page.getByPlaceholder(/Password/).fill(REGRESSION_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(REGRESSION_EMAIL);
  await page.getByPlaceholder(/Password/).fill(REGRESSION_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
});

test("admin revokes a student's enrollment (user-first UI)", async () => {
  // The previous test logged out; sign back in as admin.
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  makeUser(REVOKE_EMAIL, REVOKE_NAME);
  enroll(REVOKE_EMAIL, PLAYABLE_COURSE_ID);

  await page.goto("/admin/revoke");
  await page.getByPlaceholder(/Search by name or email/i).fill(REVOKE_EMAIL);
  await page.getByRole("button", { name: /^Search$/ }).click();

  const row = page.locator("li", { hasText: REVOKE_EMAIL });
  await row.getByRole("button").click();

  const courseRow = page.locator("li", { hasText: COURSE_TITLE });
  await expect(courseRow).toBeVisible();

  await courseRow.getByRole("button", { name: /Revoke/ }).click();

  await expect(page.locator("li", { hasText: COURSE_TITLE })).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(/Revoked/);
});

test("change password happy path on /account", async () => {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(ACCOUNT_NAME);
  await page.getByPlaceholder("Email").fill(ACCOUNT_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ACCOUNT_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/account");
  await page.getByRole("link", { name: "Change password" }).click();
  await expect(page).toHaveURL(/\/account\/change-password$/);
  await page.getByLabel("Current password").fill(ACCOUNT_PASSWORD);
  await page.getByLabel("New password", { exact: true }).fill(ACCOUNT_NEW_PASSWORD);
  await page.getByLabel("Confirm new password").fill(ACCOUNT_NEW_PASSWORD);
  await page.getByRole("button", { name: /Change password/ }).click();

  await expect(page.getByRole("status")).toContainText(/Password changed/);

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(ACCOUNT_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ACCOUNT_NEW_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
});
