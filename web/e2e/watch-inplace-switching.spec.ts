import { test, expect, type Page } from "@playwright/test";

import { enroll, resetUser } from "./db";
import {
  seedInplaceCourse,
  INPLACE_COURSE_ID,
  INPLACE_LESSON_A_ID,
  INPLACE_LESSON_B_ID,
  INPLACE_LESSON_C_ID,
  INPLACE_LESSON_A_TITLE,
  INPLACE_LESSON_B_TITLE,
  INPLACE_LESSON_C_TITLE,
} from "./watch-inplace-db";

// T8 — 7 E2E journeys for /watch's IN-PLACE lesson switching (WatchShell,
// src/features/player/watch-shell.tsx): rail-swap-in-place, Continue-skips-
// coming-soon, fullscreen persistence (native + iOS pseudo), browser
// back/forward, Cmd/Ctrl/middle-click new-tab, and coming-soon-in-place.
//
// CI-DEFERRED — DO NOT REMOVE THE GATE BELOW. Every journey here drives a
// REAL, Bunny-minted HLS video (autoplay, seek-to-near-end + native `ended`,
// entering/persisting real and pseudo fullscreen across a lesson swap).
// There is no live Bunny video reachable from CI, and programmatic
// Fullscreen-API grants are unreliable in a headless runner — so this whole
// file is gated to SKIP (not fail) unless explicitly opted into locally:
//
//   E2E_LIVE_VIDEO=1 npx playwright test e2e/watch-inplace-switching.spec.ts
//
// (process.env.CI is also checked directly, belt-and-suspenders, so a CI
// runner that somehow has E2E_LIVE_VIDEO set never exercises this file.)
//
// To actually see these PASS locally (not just run):
//   1. `npm run dev` against a DATABASE_URL that has already run the Prisma
//      seed (`seed-course` must exist — watch-inplace-db-cli.ts's fixture
//      course borrows that seed's teacher).
//   2. Set BUNNY_DEMO_VIDEO_ID in the environment to a real, `finished`
//      Bunny video guid — the same variable prisma/seed.ts reads. Without
//      it, the two "recorded" fixture lessons (A/C) carry a placeholder id
//      that 404s against Bunny: the page still renders and the rail/URL/
//      history assertions still pass, but anything gated on the video
//      actually loading/playing/ending (journeys 2-5) will time out.
//
// Fixture (e2e/watch-inplace-db-cli.ts, seedInplaceCourse): one course, one
// chapter, three lessons in order — A (recorded), B (NOT recorded / "coming
// soon"), C (recorded). B sitting between two recorded lessons is what lets
// journey 2 prove Continue actually SKIPS an unrecorded lesson rather than
// just "goes to the next row".
test.skip(
  !!process.env.CI || !process.env.E2E_LIVE_VIDEO,
  "in-place switching E2E needs a live video fixture — run locally with E2E_LIVE_VIDEO=1",
);

declare global {
  interface Window {
    /** Planted by plantNavMarker() — an in-memory (non-persisted) global, so
     * it only survives while the SPA stays on the same document. A full
     * page reload (the bug in-place switching replaces) wipes it. */
    __navMarker?: string;
  }
}

const EMAIL = "e2e-inplace-student@example.com";
const PASSWORD = "e2e-password-123";
const NAME = "E2E Inplace Student";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  resetUser(EMAIL);
  seedInplaceCourse();
});

test.afterAll(async () => {
  resetUser(EMAIL);
});

// ---------------------------------------------------------------------------
// Shared helpers — mirror watch-not-recorded.spec.ts's inline auth flow.
// ---------------------------------------------------------------------------

async function signUp(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(NAME);
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
}

async function login(page: Page) {
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder(/Password/).fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
}

async function plantNavMarker(page: Page) {
  await page.evaluate(() => {
    window.__navMarker = "still-here";
  });
}

/** Asserts the SPA never underwent a full document navigation since
 * plantNavMarker() ran — a real navigation would tear down the JS realm and
 * wipe this in-memory global; pushState-based in-place switching does not. */
async function expectNoFullReload(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__navMarker)).toBe("still-here");
}

/** Rail row locator for a given lesson title (course-outline.tsx renders
 * each watch-mode row as a plain `<a href="/watch/{id}">`; title + status
 * pills all fold into its accessible name, so a substring regex is enough
 * to disambiguate the three fixture lessons). */
function railRow(page: Page, title: string) {
  return page.getByRole("link", { name: new RegExp(title) });
}

/** Seeks the current lesson's video to just short of its end and lets real
 * playback carry it over the `ended` threshold, so PlayerCore's end card
 * (`lesson-complete-card`) appears through the actual seek/duration/ended
 * plumbing rather than a synthetic event. Needs a real, short Bunny video —
 * see the file-header prerequisites. */
async function forcePlaybackToEnd(page: Page) {
  const video = page.locator("video");
  await expect(video).toBeVisible();
  await page.evaluate(async () => {
    const el = document.querySelector("video");
    if (!el) return;
    el.muted = true;
    el.currentTime = Math.max(0, (el.duration || 1) - 0.35);
    await el.play().catch(() => {});
  });
  await expect(page.getByTestId("lesson-complete-card")).toBeVisible({ timeout: 15_000 });
}

// ---------------------------------------------------------------------------
// 1. Rail swap in place
// ---------------------------------------------------------------------------

test("1. rail swap in place: clicking a different recorded lesson swaps without a full navigation", async ({
  page,
}) => {
  await signUp(page);
  enroll(EMAIL, INPLACE_COURSE_ID);

  await page.goto(`/watch/${INPLACE_LESSON_A_ID}`);
  await expect(page.getByTestId("lesson-title-overlay")).toContainText(INPLACE_LESSON_A_TITLE);

  await plantNavMarker(page);

  // Plain left-click on lesson C's rail row — course-outline.tsx's
  // onSelectLesson intercepts it (preventDefault) instead of letting the
  // <a href> perform a real navigation.
  await railRow(page, INPLACE_LESSON_C_TITLE).click();

  // URL updated via pushState (WatchShell.handleSelect), not a document nav.
  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));
  await expectNoFullReload(page);

  // Title overlay updates to C, and C's rail row now shows as current.
  await expect(page.getByTestId("lesson-title-overlay")).toContainText(INPLACE_LESSON_C_TITLE);
  const currentRow = railRow(page, INPLACE_LESSON_C_TITLE);
  await expect(currentRow).toHaveAttribute("aria-current", "page");
  await expect(currentRow.getByText("Now playing")).toBeVisible();
});

// ---------------------------------------------------------------------------
// 2. Continue -> next RECORDED lesson (skips the coming-soon one)
// ---------------------------------------------------------------------------

test("2. Continue on the end card advances to the next RECORDED lesson, skipping the coming-soon one, and autoplays", async ({
  page,
}) => {
  await login(page);
  await page.goto(`/watch/${INPLACE_LESSON_A_ID}`);

  await forcePlaybackToEnd(page);
  await page.getByRole("button", { name: "Continue to next lesson" }).click();

  // Lands on C, not B — nextRecordedInFlattenedOrder (outline-core.ts) skips
  // B because it has no recorded video.
  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));
  await expect(page.getByTestId("lesson-title-overlay")).toContainText(INPLACE_LESSON_C_TITLE);
  await expect(page.getByTestId("watch-shell-coming-soon")).toHaveCount(0);

  // Continue always requests autoplay (WatchShell.handleRequestNext).
  await expect
    .poll(() => page.locator("video").evaluate((el: HTMLVideoElement) => el.paused))
    .toBe(false);
});

// ---------------------------------------------------------------------------
// 3. Fullscreen persists across a swap (native Fullscreen API)
// ---------------------------------------------------------------------------

test("3. native fullscreen persists across an in-place swap (Continue)", async ({ page }) => {
  await login(page);
  await page.goto(`/watch/${INPLACE_LESSON_A_ID}`);

  // Reveal the auto-hiding control bar, then enter fullscreen.
  await page.locator("video").hover();
  await page.getByRole("button", { name: "Enter fullscreen" }).first().click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);

  // Identity check: capture the exact fullscreen element now, and prove
  // it's the SAME node after the swap — this is T1's whole point (the
  // course-player.tsx FRAME div that owns the fullscreen container never
  // unmounts on a lessonId change; only the keyed PlayerCore inside it does).
  const fsElBefore = await page.evaluateHandle(() => document.fullscreenElement);

  await forcePlaybackToEnd(page);
  await page.getByRole("button", { name: "Continue to next lesson" }).click();
  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));

  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  const stillSameElement = await page.evaluate(
    (el) => document.fullscreenElement === el,
    fsElBefore,
  );
  expect(stillSameElement).toBe(true);
});

// ---------------------------------------------------------------------------
// 4. Fullscreen persists across a swap (iOS pseudo-fullscreen)
// ---------------------------------------------------------------------------

test("4. pseudo-fullscreen (no Fullscreen API, e.g. iOS Safari) persists across an in-place swap", async ({
  page,
}) => {
  // Force useFullscreen's detectNativeApi() (use-fullscreen.ts) down the
  // same branch iPhone Safari (<16.4) takes: neither the standard nor the
  // webkit-prefixed element Fullscreen API is available -> mode:"pseudo"
  // (fixed inset-0 + body scroll-lock instead of a real fullscreen request).
  // Installed via addInitScript so it's in place before the app's own script
  // runs its one-time detection on mount.
  await page.addInitScript(() => {
    Object.defineProperty(document, "fullscreenEnabled", {
      get: () => false,
      configurable: true,
    });
    Object.defineProperty(document, "webkitFullscreenEnabled", {
      get: () => undefined,
      configurable: true,
    });
  });

  await login(page);
  await page.goto(`/watch/${INPLACE_LESSON_A_ID}`);

  await page.locator("video").hover();
  await page.getByRole("button", { name: "Enter fullscreen" }).first().click();

  // Pseudo mode's always-visible exit-X (player-core.tsx, only rendered when
  // isPseudoFullscreen) is the clearest signal it engaged.
  await expect(page.getByRole("button", { name: "Exit fullscreen" }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");

  await forcePlaybackToEnd(page);
  await page.getByRole("button", { name: "Continue to next lesson" }).click();
  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));

  // Still pseudo-fullscreen: body scroll-lock retained, exit-X still there,
  // and the FRAME's containerClass (course-player.tsx) is still the
  // fixed-inset-0 pseudo layout, not the windowed aspect-video one.
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  await expect(page.getByRole("button", { name: "Exit fullscreen" }).first()).toBeVisible();
  await expect(page.locator("div.fixed.inset-0.z-50")).toBeVisible();
});

// ---------------------------------------------------------------------------
// 5. Browser back/forward move between lessons in place
// ---------------------------------------------------------------------------

test("5. browser back/forward move between lessons in place, no full reload", async ({ page }) => {
  await login(page);
  await page.goto(`/watch/${INPLACE_LESSON_A_ID}`);
  await plantNavMarker(page);

  await railRow(page, INPLACE_LESSON_C_TITLE).click();
  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_A_ID}$`));
  await expectNoFullReload(page);
  await expect(page.getByTestId("lesson-title-overlay")).toContainText(INPLACE_LESSON_A_TITLE);
  // Popstate restore is deliberately NOT autoplayed (WatchShell's popstate
  // handler passes autoPlay:false) — resuming mid-lecture on autopilot after
  // a deliberate back-navigation would be surprising. Paused at A's saved
  // position instead.
  await expect
    .poll(() => page.locator("video").evaluate((el: HTMLVideoElement) => el.paused))
    .toBe(true);

  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));
  await expectNoFullReload(page);
  await expect(page.getByTestId("lesson-title-overlay")).toContainText(INPLACE_LESSON_C_TITLE);
});

// ---------------------------------------------------------------------------
// 6. Cmd/Ctrl-click (and middle-click) opens a fresh tab
// ---------------------------------------------------------------------------

test("6. Ctrl/Cmd-click and middle-click a rail row open a NEW tab; the current page stays put", async ({
  page,
  context,
}) => {
  await login(page);
  await page.goto(`/watch/${INPLACE_LESSON_A_ID}`);

  const rowC = railRow(page, INPLACE_LESSON_C_TITLE);

  // Ctrl/Cmd-click ("ControlOrMeta" maps to Ctrl on Windows/Linux, Cmd on
  // macOS) — course-outline.tsx's onClick only preventDefault()s a plain
  // click; a modified click falls through to the real `href`, and a real
  // browser opens that in a new tab/window.
  const [ctrlPage] = await Promise.all([
    context.waitForEvent("page"),
    rowC.click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await ctrlPage.waitForLoadState();
  expect(ctrlPage.url()).toMatch(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));
  expect(page.url()).toMatch(new RegExp(`/watch/${INPLACE_LESSON_A_ID}$`));
  await ctrlPage.close();

  // Middle-click — same "let the real href through" contract, a different
  // gesture browsers also open in a new tab.
  const [middlePage] = await Promise.all([
    context.waitForEvent("page"),
    rowC.click({ button: "middle" }),
  ]);
  await middlePage.waitForLoadState();
  expect(middlePage.url()).toMatch(new RegExp(`/watch/${INPLACE_LESSON_C_ID}$`));
  expect(page.url()).toMatch(new RegExp(`/watch/${INPLACE_LESSON_A_ID}$`));
  await middlePage.close();
});

// ---------------------------------------------------------------------------
// 7. Coming-soon lesson swaps in place too
// ---------------------------------------------------------------------------

test("7. clicking a not-recorded rail lesson swaps in place to the coming-soon card, no player, no full reload", async ({
  page,
}) => {
  await login(page);
  await page.goto(`/watch/${INPLACE_LESSON_A_ID}`);
  await plantNavMarker(page);

  await railRow(page, INPLACE_LESSON_B_TITLE).click();

  await expect(page).toHaveURL(new RegExp(`/watch/${INPLACE_LESSON_B_ID}$`));
  await expectNoFullReload(page);

  await expect(page.getByTestId("watch-shell-coming-soon")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coming soon" })).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
});
