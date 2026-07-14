import { spawnSync } from "node:child_process";

// E2E DB helper. Playwright runs in a loader that can't import the
// CommonJS-generated Prisma client, so DB work is delegated to db-cli.ts run via
// tsx (the same toolchain the seed uses). These wrappers shell out to it.
// Playwright's working directory is the web/ project root, so the relative path
// to the CLI resolves there.

// The golden playable course + lessons, from the seed.
export const PLAYABLE_COURSE_ID = "seed-course";
export const PLAYABLE_COURSE_SLUG = "web-development-bootcamp";
export const PLAYABLE_LESSON_ID = "seed-node-lesson-1";
export const FILLER_LESSON_ID = "seed-course-design-lesson-1";

// PR2/T4 sidebar-rail fixtures — courses distinct from the golden 2-lesson
// seed course, upserted on demand by the tests that need them (see
// seedSoloCourse / seedChapterlessCourse below).
export const SOLO_COURSE_ID = "e2e-solo-course";
export const SOLO_COURSE_SLUG = "e2e-solo-lesson-course";
export const SOLO_CHAPTER_ID = "e2e-solo-chapter";
export const SOLO_LESSON_ID = "e2e-solo-lesson";

export const CHAPTERLESS_COURSE_ID = "e2e-chapterless-course";
export const CHAPTERLESS_COURSE_SLUG = "e2e-chapterless-course";
export const CHAPTERLESS_LESSON_ID = "e2e-chapterless-lesson";

// T6 — a title-only lesson (bunnyVideoId still null) fixture for the
// watch-page "coming soon" branch.
export const UNRECORDED_COURSE_ID = "e2e-unrecorded-course";
export const UNRECORDED_COURSE_SLUG = "e2e-unrecorded-course-slug";
export const UNRECORDED_CHAPTER_ID = "e2e-unrecorded-chapter";
export const UNRECORDED_LESSON_ID = "e2e-unrecorded-lesson";

// Responsive-audit T1 — a course + lesson with a long, mostly space-less
// title (a single unbroken ~70-char run) so the audit actually exercises the
// title-overflow fixes on the admin editor/list, course detail, and watch
// back-link — the golden seed course's short title can never catch a
// regression there. bunnyStatus "finished" so the watch page mounts the real
// player instead of gating to "coming soon" (mirrors seedSoloCourse).
export const LONG_TITLE_COURSE_ID = "e2e-long-title-course";
export const LONG_TITLE_COURSE_SLUG = "e2e-long-title-course-slug";
export const LONG_TITLE_CHAPTER_ID = "e2e-long-title-chapter";
export const LONG_TITLE_LESSON_ID = "e2e-long-title-lesson";
export const LONG_TITLE_COURSE_TITLE =
  "Supercalifragilisticexpialidociousmasterclassinfullstackwebdevelopment";
export const LONG_TITLE_LESSON_TITLE =
  "Supercalifragilisticexpialidociousintroductiontoasynchronousjavascriptprogramming";

// T10 — three lessons carrying the outcomes an upload can leave behind
// (finished / uploading / not-yet-started), for the admin editor + watch-gate
// e2e fixture. See db-cli.ts's seed-video-course for the shape.
export const VIDEO_COURSE_ID = "e2e-video-course";
export const VIDEO_COURSE_SLUG = "e2e-video-course-slug";
export const VIDEO_SECTION_ID = "e2e-video-section";
export const VIDEO_LESSON_FINISHED_ID = "e2e-video-lesson-finished";
export const VIDEO_LESSON_UPLOADING_ID = "e2e-video-lesson-uploading";
export const VIDEO_LESSON_TITLE_ONLY_ID = "e2e-video-lesson-title-only";
// PR-3B/T2 — a fourth lesson carrying bunnyStatus:"errored", for the
// re-upload affordance fixture (admin editor "Upload failed" + re-upload input).
export const VIDEO_LESSON_ERRORED_ID = "e2e-video-lesson-errored";

function run(...args: string[]): void {
  // shell: true needed on Windows where npx resolves to npx.cmd (a batch
  // file — Windows can't CreateProcess a .cmd directly without cmd.exe).
  // But shell:true on Windows builds the child command by joining
  // [file, ...args] with a plain space (no per-arg escaping), so any arg
  // containing a space (e.g. a two-word fixture name like "Solo Student")
  // silently splits into two argv entries and gets truncated by db-cli.ts's
  // positional parsing. Quote args that contain whitespace ourselves so
  // cmd.exe sees them as one token.
  const quoted = args.map((a) => (/\s/.test(a) ? `"${a}"` : a));
  const result = spawnSync("npx", ["tsx", "e2e/db-cli.ts", ...quoted], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`db-cli exited ${result.status}: ${args.join(" ")}`);
}

// Delete the e2e user (cascade removes its sessions/accounts/enrollments) so each
// run starts from a clean signup.
export function resetUser(email: string): void {
  run("reset", email);
}

// Grant the (already signed-up) e2e user an active, uncapped enrollment.
export function enroll(email: string, courseId: string): void {
  run("enroll", email, courseId);
}

// Upsert a course with exactly ONE chapter + ONE lesson (fixed ids above) —
// the "rail absent, single lesson" fixture (T4 case 3). Idempotent: safe to
// call from every test run against the shared dev DB.
export function seedSoloCourse(): void {
  run("seed-solo-course", SOLO_COURSE_ID, SOLO_COURSE_SLUG, SOLO_CHAPTER_ID, SOLO_LESSON_ID);
}

// Upsert a course with a single lesson that has NO parent chapter at all
// (zero containers) — the closest reachable analog to getCourseOutline
// returning null for an existing, watchable lesson (T4 case 4 / gap G4; see
// the comment in db-cli.ts for why a true null outline isn't reachable here).
export function seedChapterlessCourse(): void {
  run("seed-chapterless-course", CHAPTERLESS_COURSE_ID, CHAPTERLESS_COURSE_SLUG, CHAPTERLESS_LESSON_ID);
}

// Upsert a course with ONE chapter + ONE title-only lesson (bunnyVideoId left
// null) — the "watch page shows coming-soon, no player" fixture (PR2/T6).
export function seedUnrecordedCourse(): void {
  run(
    "seed-unrecorded-course",
    UNRECORDED_COURSE_ID,
    UNRECORDED_COURSE_SLUG,
    UNRECORDED_CHAPTER_ID,
    UNRECORDED_LESSON_ID,
  );
}

// Upsert a course with ONE chapter + ONE lesson, both carrying a long,
// mostly space-less title — the responsive-audit long-title fixture (T1).
export function seedLongTitleCourse(): void {
  run(
    "seed-long-title-course",
    LONG_TITLE_COURSE_ID,
    LONG_TITLE_COURSE_SLUG,
    LONG_TITLE_CHAPTER_ID,
    LONG_TITLE_LESSON_ID,
    LONG_TITLE_COURSE_TITLE,
    LONG_TITLE_LESSON_TITLE,
  );
}

// Upsert a course with ONE section + FOUR lessons covering the outcomes an
// upload can leave behind: finished (playable), uploading (still gated
// coming-soon per T6), title-only (no video yet), and errored (re-upload
// affordance) — PR-3A/T10 + PR-3B/T2 fixture.
export function seedVideoCourse(): void {
  run(
    "seed-video-course",
    VIDEO_COURSE_ID,
    VIDEO_COURSE_SLUG,
    VIDEO_SECTION_ID,
    VIDEO_LESSON_FINISHED_ID,
    VIDEO_LESSON_UPLOADING_ID,
    VIDEO_LESSON_TITLE_ONLY_ID,
    VIDEO_LESSON_ERRORED_ID,
  );
}

// Promote a user to a staff role (teacher/admin). The role is read fresh from
// Prisma on the next admin action/layout request, so no re-login is needed.
export function setRole(email: string, role: "student" | "teacher" | "admin"): void {
  run("setrole", email, role);
}

// Create a bare student user (no password/account) purely as a search+enroll
// target — the admin enrolls them; they never need to log in.
export function makeUser(email: string, name: string): void {
  run("mkuser", email, name);
}

// Seed an authenticatable user (email+password sign-in works through the real
// /login form) directly in the DB — the e2e replacement for the removed
// public self-signup flow. Idempotent (reset-then-create): safe to call at
// the top of every spec/beforeAll. Role defaults to "student".
export function seedAuthUser(
  email: string,
  name: string,
  password: string,
  role: "student" | "teacher" | "admin" = "student",
): void {
  run("mkauthuser", email, name, password, role);
}

// Upsert a bare course (no content nodes) owned by the given (already
// signed-up) teacher — T3 fixture for actor-scoped course-listing e2e
// coverage on /admin/enroll (teacher sees only owned courses; admin sees all).
export function makeCourseForTeacher(
  courseId: string,
  slug: string,
  title: string,
  teacherEmail: string,
): void {
  run("mkcourse", courseId, slug, title, teacherEmail);
}

// Delete a course fixture (cascades to its content nodes/enrollments). Call
// BEFORE resetUser(teacherEmail) in teardown — Course.teacher has no cascade,
// so deleting the owning teacher first would fail the FK while the course
// row still exists.
export function removeCourse(courseId: string): void {
  run("rmcourse", courseId);
}

// Create an active PlaybackLease row for a user (a force-release target).
export function makeLease(email: string): void {
  run("mklease", email);
}
