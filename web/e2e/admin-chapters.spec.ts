import { test, expect, type Page, type BrowserContext } from "@playwright/test";

import { resetUser, setRole, removeCourse } from "./db";
import {
  seedChaptersCourse,
  CH_COURSE_ID,
  CH_READY_LESSON_ID,
  CH_READY_LESSON_TITLE,
  CH_NOT_READY_LESSON_ID,
  CH_NOT_READY_LESSON_TITLE,
  CH_CHAPTER_1_TITLE,
  CH_CHAPTER_2_TITLE,
} from "./admin-chapters-db";

// T6 (PR-B) — chapter-authoring E2E: a teacher opens their finished lesson's
// chapters surface and drives capture / title-edit / delete / duplicate-second
// / move-reorder, plus the not-ready-blocked gate.
//
// CI-DEFERRED — DO NOT REMOVE THE GATE BELOW. Journeys (a)-(c) drive the lean
// T5 authoring player, which mints against Bunny and loads a REAL HLS stream
// (Capture reads the live <video> playhead; move/jump seek it). There is no
// live Bunny video reachable from CI, so — exactly like
// watch-inplace-switching.spec.ts — this whole file is gated to SKIP (not fail)
// unless explicitly opted into locally:
//
//   E2E_LIVE_VIDEO=1 npx playwright test e2e/admin-chapters.spec.ts
//
// (process.env.CI is also checked directly, belt-and-suspenders.)
//
// To actually see (a)-(c) PASS locally:
//   1. `npm run dev` against a DATABASE_URL whose Prisma seed has run
//      (`seed-course` must exist — the fixture borrows nothing from it but the
//      dev DB should be seeded).
//   2. Set BUNNY_DEMO_VIDEO_ID to a real, `finished` Bunny video guid (the same
//      var prisma/seed.ts reads). Without it, the ready lesson's video 404s and
//      the capture/move journeys time out — but journey (d) (not-ready gate,
//      no player) still passes regardless.
test.skip(
  !!process.env.CI || !process.env.E2E_LIVE_VIDEO,
  "chapter-authoring E2E needs a live video fixture — run locally with E2E_LIVE_VIDEO=1",
);

const TEACHER_EMAIL = "e2e-chapters-teacher@example.com";
const TEACHER_PASSWORD = "e2e-chapters-password-123";
const TEACHER_NAME = "E2E Chapters Teacher";

test.describe.configure({ mode: "serial" });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  // Drop the owned-course fixture BEFORE resetting its teacher: Course.teacher
  // has no cascade, so deleting the user first would fail the FK.
  removeCourse(CH_COURSE_ID);
  await resetUser(TEACHER_EMAIL);
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  removeCourse(CH_COURSE_ID);
  await resetUser(TEACHER_EMAIL);
  await context.close();
});

// Chapters route for the ready lesson.
const readyChaptersUrl = `/admin/courses/${CH_COURSE_ID}/lessons/${CH_READY_LESSON_ID}/chapters`;
const notReadyChaptersUrl = `/admin/courses/${CH_COURSE_ID}/lessons/${CH_NOT_READY_LESSON_ID}/chapters`;

/** Seek the authoring player's <video> to a whole second so a following
 *  Capture/Move reads a deterministic playhead. Needs the real video loaded. */
async function seekVideoTo(seconds: number) {
  await page.evaluate((s) => {
    const el = document.querySelector<HTMLVideoElement>('[data-testid="authoring-video"]');
    if (el) el.currentTime = s;
  }, seconds);
}

test("a teacher signs up, is promoted, and owns the chapters fixture", async () => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(TEACHER_NAME);
  await page.getByPlaceholder("Email").fill(TEACHER_EMAIL);
  await page.getByPlaceholder(/Password/).fill(TEACHER_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(TEACHER_EMAIL, "teacher");
  seedChaptersCourse(TEACHER_EMAIL);
});

// ---------------------------------------------------------------------------
// (a) capture -> set title -> delete
// ---------------------------------------------------------------------------
test("(a) capture a chapter, set its title, then delete it", async () => {
  await page.goto(readyChaptersUrl);
  await expect(page.getByRole("heading", { name: /edit chapters/i })).toBeVisible();
  await expect(page.getByTestId("authoring-video")).toBeVisible();

  // Capture at 0:00 (no collision with the 0:10 / 0:50 seeds).
  await seekVideoTo(0);
  await page.getByRole("button", { name: /capture chapter/i }).click();

  // Optimistic placeholder row appears, then user retitles it.
  await expect(page.getByText("New chapter")).toBeVisible();
  await page.getByRole("button", { name: /edit title for new chapter/i }).click();
  const input = page.getByLabel(/chapter title for new chapter/i);
  await input.fill("My Intro");
  await page.getByRole("button", { name: /^save$/i }).click();
  await expect(page.getByText("My Intro")).toBeVisible();

  // Delete it — list returns to just the two seeded chapters.
  await page.getByRole("button", { name: /delete chapter my intro/i }).click();
  await expect(page.getByText("My Intro")).toHaveCount(0);
  await expect(page.getByTestId("chapter-row")).toHaveCount(2);
});

// ---------------------------------------------------------------------------
// (b) duplicate-second UX
// ---------------------------------------------------------------------------
test("(b) capturing at a second that already has a chapter shows an inline message, list unchanged", async () => {
  await page.goto(readyChaptersUrl);
  await expect(page.getByTestId("authoring-video")).toBeVisible();
  await expect(page.getByTestId("chapter-row")).toHaveCount(2);

  // Existing Chapter sits at 0:10 — capture there.
  await seekVideoTo(10);
  await page.getByRole("button", { name: /capture chapter/i }).click();

  await expect(page.getByRole("alert")).toContainText(/already exists at that second/i);
  // Rolled back — still exactly the two seeded chapters.
  await expect(page.getByTestId("chapter-row")).toHaveCount(2);
});

// ---------------------------------------------------------------------------
// (c) move-to-playhead reorder
// ---------------------------------------------------------------------------
test("(c) moving a chapter to a new second reorders the list by time", async () => {
  await page.goto(readyChaptersUrl);
  await expect(page.getByTestId("authoring-video")).toBeVisible();

  // Initial order: Existing Chapter (0:10) before Later Chapter (0:50).
  let rows = page.getByTestId("chapter-row");
  await expect(rows.nth(0)).toContainText(CH_CHAPTER_1_TITLE);
  await expect(rows.nth(1)).toContainText(CH_CHAPTER_2_TITLE);

  // Move Existing Chapter to 1:10 (70s) — now after Later Chapter.
  await seekVideoTo(70);
  await page.getByRole("button", { name: new RegExp(`move ${CH_CHAPTER_1_TITLE} to current time`, "i") }).click();

  rows = page.getByTestId("chapter-row");
  await expect(rows.nth(0)).toContainText(CH_CHAPTER_2_TITLE);
  await expect(rows.nth(1)).toContainText(CH_CHAPTER_1_TITLE);
  await expect(page.getByText("1:10")).toBeVisible();
});

// ---------------------------------------------------------------------------
// (d) not-ready blocked
// ---------------------------------------------------------------------------
test("(d) a not-ready lesson disables the tree entry and its route shows 'video not ready'", async () => {
  // In the course-tree editor: ready lesson's entry is a link, the not-ready
  // lesson's is a disabled button.
  await page.goto(`/admin/courses/${CH_COURSE_ID}`);
  await expect(
    page.getByRole("link", { name: new RegExp(`edit chapters for ${CH_READY_LESSON_TITLE}`, "i") }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: new RegExp(`edit chapters for ${CH_NOT_READY_LESSON_TITLE}`, "i") }),
  ).toBeDisabled();

  // Direct navigation to the not-ready lesson's chapters route: the not-ready
  // card, and NO player.
  await page.goto(notReadyChaptersUrl);
  await expect(page.getByTestId("chapters-video-not-ready")).toBeVisible();
  await expect(page.getByRole("heading", { name: /video not ready/i })).toBeVisible();
  await expect(page.getByTestId("authoring-video")).toHaveCount(0);
});
