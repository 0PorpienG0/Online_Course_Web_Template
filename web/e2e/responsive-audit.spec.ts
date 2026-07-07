import { test, expect, type Page } from "@playwright/test";

import {
  resetUser,
  setRole,
  PLAYABLE_COURSE_ID,
  PLAYABLE_COURSE_SLUG,
  PLAYABLE_LESSON_ID,
} from "./db";

// Mobile-viewport horizontal-overflow AUDIT (responsive-mobile-polish branch).
//
// Investigation-only spec: walks every authenticated (app) route at a
// 360x800 mobile viewport and measures document-level horizontal overflow
// (documentElement.scrollWidth vs clientWidth). This is NOT a "does the
// route render" smoke test — auth/role coverage for that already exists in
// dashboard.spec.ts / admin-hub.spec.ts / admin-enroll.spec.ts. This file's
// only job is to catch page-level horizontal scroll on narrow phones and
// name the offending element, so it doubles as a regression guard once the
// flagged pages are fixed (each route gets its own expect.soft assertion
// that fails again if overflow ever comes back).
//
// One shared admin session (same idiom as admin-hub.spec.ts): admin can
// reach every route in the list, so there is no need for a second
// student/teacher session just to prove student-only pages render (that's
// already covered elsewhere).

const ADMIN_EMAIL = "e2e-responsive-audit-admin@example.com";
const ADMIN_PASSWORD = "e2e-ra-password-123";
const ADMIN_NAME = "E2E Responsive Audit Admin";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await resetUser(ADMIN_EMAIL);
});

test.afterAll(async () => {
  await resetUser(ADMIN_EMAIL);
});

type OverflowInfo = {
  scrollWidth: number;
  clientWidth: number;
  overflow: number;
  widest: { tag: string; cls: string; right: number; left: number } | null;
};

async function measureOverflow(page: Page): Promise<OverflowInfo> {
  return page.evaluate(() => {
    const de = document.documentElement;
    const overflow = de.scrollWidth - de.clientWidth;
    let widest: OverflowInfo["widest"] = null;
    if (overflow > 0) {
      const vw = de.clientWidth;
      for (const el of Array.from(document.querySelectorAll("*"))) {
        const r = el.getBoundingClientRect();
        if (r.right > vw + 1 || r.left < -1) {
          widest = {
            tag: el.tagName,
            cls: (el.className || "").toString().slice(0, 120),
            right: Math.round(r.right),
            left: Math.round(r.left),
          };
          break; // first offender in DOM order is usually the culprit container
        }
      }
    }
    return { scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, overflow, widest };
  });
}

const results: string[] = [];

async function auditRoute(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const info = await measureOverflow(page);

  if (info.overflow > 1) {
    const w = info.widest;
    const desc = w ? `${w.tag}.${w.cls}` : "(no element found >viewport — check nested scroll containers)";
    results.push(`ROUTE ${path} overflow=${info.overflow}px widest=${desc}`);
  } else {
    results.push(`ROUTE ${path} OK`);
  }

  // Regression guard: this assertion is what will fail once a page overflows
  // again after being fixed. Soft so one failing route doesn't abort the
  // rest of the audit run.
  expect.soft(info.overflow, `${path} overflow=${info.overflow}px widest=${JSON.stringify(info.widest)}`).toBeLessThanOrEqual(1);
}

test("audit: no page-level horizontal overflow at 360x800 across authenticated routes", async ({
  browser,
}) => {
  // 14 full page loads + networkidle waits, sequentially, against a real dev
  // server — comfortably exceeds Playwright's 30s default single-test timeout
  // even when every route is healthy.
  test.setTimeout(120_000);

  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await context.newPage();

  // --- sign up + promote to admin (staff can reach every route below) ---
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(ADMIN_NAME);
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(ADMIN_EMAIL, "admin");
  // Role is read fresh per request server-side, but the client route cache
  // for the just-loaded "/" may still reflect the pre-promotion role — force
  // a hard reload before continuing so /admin is reachable this same session.
  await page.reload();

  const routes = [
    "/",
    "/courses",
    `/courses/${PLAYABLE_COURSE_SLUG}`,
    "/account",
    "/account/change-password",
    "/admin",
    "/admin/courses",
    "/admin/courses/new",
    `/admin/courses/${PLAYABLE_COURSE_ID}`,
    "/admin/enroll",
    "/admin/leases",
    "/admin/register",
    "/admin/revoke",
    `/watch/${PLAYABLE_LESSON_ID}`,
  ];

  for (const route of routes) {
    await auditRoute(page, route);
  }

  console.log("\n=== RESPONSIVE OVERFLOW AUDIT (360x800) ===");
  for (const line of results) console.log(line);
  console.log("=== END AUDIT ===\n");

  await context.close();
});
