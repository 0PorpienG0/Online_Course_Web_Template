import { test, expect } from "@playwright/test";

import {
  enroll,
  resetUser,
  setRole,
  PLAYABLE_COURSE_ID,
  PLAYABLE_LESSON_ID,
} from "./db";

// T10 — dashboard/gate E2E coverage for the closed-app pivot (no returnTo:
// every gated route bounces to a bare /login, and /login itself bounces an
// authenticated visitor back to "/").
// Serial + a single shared throwaway student across the file, same idiom as
// course-site.spec.ts: each test builds on the DB state left by the previous
// one (signup -> enroll -> real progress -> role promotion), and
// single-active-session would otherwise let parallel logins revoke each
// other. Real signup runs through the UI (the only path that mints a
// Better-Auth password); enrollment/role changes go straight through the
// db.ts CLI helpers.

const EMAIL = "e2e-dashboard-student@example.com";
const PASSWORD = "e2e-password-123";
const NAME = "E2E Dashboard Student";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await resetUser(EMAIL);
});

test.afterAll(async () => {
  await resetUser(EMAIL);
});

test("gate: logged-out / redirects to /login; a fresh 0-enrollment signup sees the closed-app empty state", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);

  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(NAME);
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();

  // Signup logs the user in and lands them on "/" — now the gated dashboard.
  await expect(page).toHaveURL(/\/$/);

  // Zero enrollments -> the closed-app empty state (dashboard-empty-state.tsx
  // copy), not a browse/marketing affordance — access here is admin-assigned,
  // not self-serve.
  await expect(
    page.getByRole("heading", { name: "No courses yet" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Access to courses is assigned by an administrator. Contact your instructor to get enrolled.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Browse courses" }),
  ).toHaveCount(0);
  // Not staff yet, so the empty-state's "Go to admin" shortcut is absent too.
  await expect(page.getByRole("link", { name: "Go to admin" })).toHaveCount(
    0,
  );
});

test("resume from hero: real progress on lesson 1 surfaces a continue action that deep-links into /watch", async ({
  page,
}) => {
  await enroll(EMAIL, PLAYABLE_COURSE_ID);

  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  // Stamp real progress the same way course-site.spec.ts's "finish lesson 1"
  // test does: the placeholder Bunny env won't decode/play a real stream, so
  // dispatch a synthetic `ended` DOM event directly on the <video> element —
  // the same event CoursePlayer's onEnded handler listens for — which stamps
  // a LessonProgress row.
  await page.goto(`/watch/${PLAYABLE_LESSON_ID}`);
  const video = page.locator("video");
  await expect(video).toHaveCount(1);
  await video.evaluate((v) => v.dispatchEvent(new Event("ended")));

  await page.goto("/");

  // The hero's primary action deep-links into the watch route. Not asserting
  // the exact label or which lesson it lands on (position-restore /
  // continue-vs-resume wording is unit-covered) — just that it's a real
  // /watch/<lessonId> link and that clicking it navigates there.
  const heroLink = page.locator('a[href^="/watch/"]').first();
  await expect(heroLink).toBeVisible();
  const href = await heroLink.getAttribute("href");
  expect(href).toMatch(/^\/watch\/[\w-]+$/);

  await heroLink.click();
  await expect(page).toHaveURL(/\/watch\/[\w-]+/);
});

test("student is blocked from /admin; promoting to admin reveals the link and the route", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  // A plain student never sees the Admin sidebar link...
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

  // ...and a direct hit on /admin/enroll is bounced away by the admin
  // layout's guard (resolveAdminAccess "deny" -> /courses for a
  // student/no-role visitor).
  await page.goto("/admin/enroll");
  await expect(page).toHaveURL(/\/courses/);

  // Promote to admin — role is read fresh per request, no re-login needed —
  // and both the link and the route become reachable.
  setRole(EMAIL, "admin");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Admin" })).toBeVisible();

  await page.goto("/admin/enroll");
  await expect(
    page.getByRole("heading", { name: "Enroll students" }),
  ).toBeVisible();
});

test("login when already authenticated bounces to / (no sign-in form shown)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  // Already signed in — a direct hit on /login should bounce straight back
  // to "/" rather than render the sign-in form (no returnTo anywhere).
  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/);
});
