import { test, expect, type Page } from "@playwright/test";

import {
  resetUser,
  setRole,
  enroll,
  seedLongTitleCourse,
  removeCourse,
  PLAYABLE_COURSE_ID,
  PLAYABLE_COURSE_SLUG,
  PLAYABLE_LESSON_ID,
  LONG_TITLE_COURSE_ID,
  LONG_TITLE_COURSE_SLUG,
  LONG_TITLE_LESSON_ID,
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
  // Drop the long-title course fixture BEFORE resetting the user (mirrors
  // admin-course-video.spec.ts's teardown ordering — Course.teacher has no
  // cascade, so a stale course row would fail the FK if reset ran first).
  removeCourse(LONG_TITLE_COURSE_ID);
  await resetUser(ADMIN_EMAIL);
});

test.afterAll(async () => {
  removeCourse(LONG_TITLE_COURSE_ID);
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
        // A CSS `transform` repositions the element visually without
        // affecting layout/scrollWidth (e.g. the mobile drawer's
        // `-translate-x-full` when closed, which sits off-canvas at a large
        // negative rect.left). Such an element can never be the actual
        // scrollWidth contributor, so skip it — otherwise it's always the
        // first DOM-order match and gets falsely blamed as the culprit on
        // every overflowing route.
        if (getComputedStyle(el).transform !== "none") continue;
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

async function auditRoute(
  page: Page,
  path: string,
  options?: {
    // Distinct label for the results log/assertion when a route is audited
    // more than once under different states (e.g. plain vs. search results).
    label?: string;
    // Drive additional interaction (e.g. fill + submit a search box) after
    // the route has loaded and settled, before measuring overflow.
    afterLoad?: (page: Page) => Promise<void>;
  },
): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  if (options?.afterLoad) await options.afterLoad(page);
  const info = await measureOverflow(page);
  const label = options?.label ?? path;

  if (info.overflow > 1) {
    const w = info.widest;
    const desc = w ? `${w.tag}.${w.cls}` : "(no element found >viewport — check nested scroll containers)";
    results.push(`ROUTE ${label} overflow=${info.overflow}px widest=${desc}`);
  } else {
    results.push(`ROUTE ${label} OK`);
  }

  // Regression guard: this assertion is what will fail once a page overflows
  // again after being fixed. Soft so one failing route doesn't abort the
  // rest of the audit run.
  expect.soft(info.overflow, `${label} overflow=${info.overflow}px widest=${JSON.stringify(info.widest)}`).toBeLessThanOrEqual(1);
}

test("audit: no page-level horizontal overflow at 360x800 across authenticated routes", async ({
  browser,
}) => {
  // ~19 full page loads + networkidle waits, sequentially, against a real dev
  // server — comfortably exceeds Playwright's 30s default single-test timeout
  // even when every route is healthy.
  test.setTimeout(150_000);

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

  // Long-title fixture (T1): a course + lesson whose titles are long,
  // mostly space-less runs (see db.ts LONG_TITLE_COURSE_TITLE/LESSON_TITLE).
  // Seeded before the route walk below so /admin/courses' list audit already
  // includes it, and the admin is enrolled so /courses/[slug] and
  // /watch/[lessonId] render the real title-bearing page instead of the
  // generic NoAccessCard.
  seedLongTitleCourse();
  enroll(ADMIN_EMAIL, LONG_TITLE_COURSE_ID);

  const routes = [
    "/",
    "/courses",
    `/courses/${PLAYABLE_COURSE_SLUG}`,
    `/courses/${LONG_TITLE_COURSE_SLUG}`,
    "/account",
    "/account/change-password",
    "/admin",
    "/admin/courses",
    "/admin/courses/new",
    `/admin/courses/${PLAYABLE_COURSE_ID}`,
    `/admin/courses/${LONG_TITLE_COURSE_ID}`,
    "/admin/enroll",
    "/admin/leases",
    "/admin/register",
    "/admin/revoke",
    `/watch/${PLAYABLE_LESSON_ID}`,
    `/watch/${LONG_TITLE_LESSON_ID}`,
  ];

  for (const route of routes) {
    await auditRoute(page, route);
  }

  // Admin search states: a fresh page load never renders the search-result
  // rows this audit needs to guard (the admin search-row overflow fix), so
  // drive the search interaction for /admin/enroll and /admin/revoke before
  // measuring. Search on the admin's own email — guaranteed to exist and
  // match exactly one row, so the results list reliably renders regardless
  // of what else lives in the shared dev DB.
  await auditRoute(page, "/admin/enroll", {
    label: "/admin/enroll (search results)",
    afterLoad: async (p) => {
      await p.getByPlaceholder(/Search by name or email/i).fill(ADMIN_EMAIL);
      await p.getByRole("button", { name: /^Search$/ }).click();
      await expect(p.getByText(ADMIN_EMAIL)).toBeVisible();
    },
  });

  await auditRoute(page, "/admin/revoke", {
    label: "/admin/revoke (search results)",
    afterLoad: async (p) => {
      await p.getByPlaceholder(/Search by name or email/i).fill(ADMIN_EMAIL);
      await p.getByRole("button", { name: /^Search$/ }).click();
      await expect(p.getByText(ADMIN_EMAIL)).toBeVisible();
    },
  });

  console.log("\n=== RESPONSIVE OVERFLOW AUDIT (360x800) ===");
  for (const line of results) console.log(line);
  console.log("=== END AUDIT ===\n");

  await context.close();
});
