import { test, expect } from "@playwright/test";

import {
  resetUser,
  setRole,
  enroll,
  seedVideoCourse,
  removeCourse,
  VIDEO_COURSE_ID,
  VIDEO_LESSON_FINISHED_ID,
  VIDEO_LESSON_UPLOADING_ID,
} from "./db";

// PR-3A/T10 — proves the OUTCOME states a Bunny upload can leave a lesson in
// (finished / uploading / not-started) drive both the admin editor UI and the
// watch-page playability gate, end to end against a real DB.
// Extended for PR-3B/T5 (duration surfaced on a finished lesson row) and
// PR-3B/T2 (errored lesson surfaces "Upload failed" + a re-upload affordance).
//
// What this spec deliberately does NOT cover:
// - The real browser -> Bunny TUS byte-upload. That round trip
//   (createVideoAction + tus-js-client actually streaming bytes to Bunny's
//   storage endpoint) needs live Bunny credentials and a reachable Bunny API
//   — it cannot run in CI. It's covered manually via `/verify` with live
//   creds. This spec instead seeds the outcomes an upload can produce
//   directly and asserts the UI/gate react correctly to each — the
//   CI-runnable slice of T8 (editor affordances) + T6 (watch gate).
// - PR-3B's recurring poll -> "finished" flip (refreshStatusAction ->
//   resolveStatus -> getVideoStatus against live Bunny) — the status
//   transition itself needs a live/mocked Bunny API and cannot run in CI.
//   Covered manually via `/verify` with live BUNNY_STREAM_* creds.
// - PR-3B's best-effort `deleteVideo` cleanup on lesson/course delete — also
//   needs a live/mocked Bunny API to observe the outbound call succeeding or
//   being swallowed. Covered manually via `/verify` with live
//   BUNNY_STREAM_* creds.
// - PR-3 (interrupted-upload recovery): the expiry-FLOOR flip of a stale
//   "uploading" lesson to "errored" once its TUS signature deadline passes.
//   The flip is deliberately gated on a LIVE Bunny read that STILL reports
//   "uploading" past the deadline (a slow upload that actually reached
//   "finished" is kept — see applyExpiryFloor / resolveStatus). CI seeds fake
//   Bunny guids and has no live Bunny, so getVideoStatus errors and the
//   on-load reconcile can't flip here — the flip is proven by the
//   video-attach-core + course-tree unit tests, and exercised end to end
//   manually via `/verify` with live creds (real interrupt → deadline passes →
//   editor row flips to the "Upload failed" + Re-upload affordance already
//   asserted below for the seeded Errored Lesson).
//
// Two actors, serial (mirrors watch-not-recorded.spec.ts / admin-course-tree.spec.ts):
//   1. An admin viewing the editor — asserts the three lesson rows render
//      the correct video affordance (ready / processing / upload-prompt).
//   2. An enrolled student on the watch page — asserts the finished lesson
//      plays (watermark mounts) and the uploading lesson still gates to
//      "coming soon" despite already having a bunnyVideoId (the T6 gate).

const ADMIN_EMAIL = "e2e-video-admin@example.com";
const ADMIN_PASSWORD = "e2e-video-password-123";
const ADMIN_NAME = "E2E Video Admin";

const STUDENT_EMAIL = "e2e-video-student@example.com";
const STUDENT_PASSWORD = "e2e-video-password-123";
const STUDENT_NAME = "E2E Video Student";

const ALL_EMAILS = [ADMIN_EMAIL, STUDENT_EMAIL];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // Drop the course fixture BEFORE resetting users, mirroring
  // admin-course-tree.spec.ts's teardown ordering (Course.teacher has no
  // cascade, so a stale course row would fail the FK if reset ran first).
  removeCourse(VIDEO_COURSE_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
  seedVideoCourse();
});

test.afterAll(async () => {
  removeCourse(VIDEO_COURSE_ID);
  for (const email of ALL_EMAILS) await resetUser(email);
});

test("admin editor: the three lessons render their correct video affordance", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(ADMIN_NAME);
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder(/Password/).fill(ADMIN_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  setRole(ADMIN_EMAIL, "admin");

  await page.goto(`/admin/courses/${VIDEO_COURSE_ID}`);

  await expect(page.getByText("Finished Lesson")).toBeVisible();
  await expect(page.getByText("Video ready")).toBeVisible();
  // PR-3B/T5 — duration surfaces on a finished lesson row: seeded
  // durationSeconds: 120 -> formatLessonDuration(120) -> "2 min".
  await expect(page.getByText("2 min")).toBeVisible();

  await expect(page.getByText("Uploading Lesson")).toBeVisible();
  await expect(page.getByText("Processing…")).toBeVisible();

  await expect(page.getByText("Title Only Lesson")).toBeVisible();
  await expect(page.getByLabel(/Upload video for Title Only Lesson/)).toBeAttached();

  // PR-3B/T2 — an errored lesson surfaces a role="alert" failure message and
  // a re-upload affordance (not just the plain upload-prompt above).
  await expect(page.getByText("Errored Lesson")).toBeVisible();
  await expect(page.getByText("Upload failed")).toBeVisible();
  await expect(page.getByLabel(/Re-upload video for Errored Lesson/)).toBeAttached();
});

test("enrolled student: finished lesson plays, uploading lesson still gates to coming-soon", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByPlaceholder("Name").fill(STUDENT_NAME);
  await page.getByPlaceholder("Email").fill(STUDENT_EMAIL);
  await page.getByPlaceholder(/Password/).fill(STUDENT_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await enroll(STUDENT_EMAIL, VIDEO_COURSE_ID);

  // bunnyStatus "finished" -> playable: the player mounts (watermark visible).
  await page.goto(`/watch/${VIDEO_LESSON_FINISHED_ID}`);
  await expect(page.getByTestId("watermark")).toBeVisible();

  // bunnyStatus "uploading" -> guid present but NOT finished -> still gated
  // to "coming soon", no <video> element. This is the T6 gate proof: a
  // bunnyVideoId alone is not enough.
  await page.goto(`/watch/${VIDEO_LESSON_UPLOADING_ID}`);
  await expect(page.getByRole("heading", { name: "Coming soon" })).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
});
