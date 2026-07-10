import { spawnSync } from "node:child_process";

// T6 (PR-B) — Playwright-side wrapper around admin-chapters-db-cli.ts, mirroring
// e2e/watch-inplace-db.ts's run() helper (same Windows npx/.cmd shell:true
// rationale as e2e/db.ts). Kept as its own file so this task never has to touch
// e2e/db.ts. Fixture ids are DUPLICATED (not imported) from the CLI for the same
// reason watch-inplace-db.ts duplicates its ids — importing the CLI here would
// run its side-effecting Prisma connect during test collection.

export const CH_COURSE_ID = "e2e-chapters-course";
export const CH_COURSE_SLUG = "e2e-chapters-course-slug";
export const CH_READY_LESSON_ID = "e2e-chapters-lesson-ready";
export const CH_READY_LESSON_TITLE = "Chaptered Lesson";
export const CH_NOT_READY_LESSON_ID = "e2e-chapters-lesson-notready";
export const CH_NOT_READY_LESSON_TITLE = "Unready Lesson";
export const CH_CHAPTER_1_TITLE = "Existing Chapter";
export const CH_CHAPTER_1_START = 10;
export const CH_CHAPTER_2_TITLE = "Later Chapter";
export const CH_CHAPTER_2_START = 50;

function run(...args: string[]): void {
  const quoted = args.map((a) => (/\s/.test(a) ? `"${a}"` : a));
  const result = spawnSync("npx", ["tsx", "e2e/admin-chapters-db-cli.ts", ...quoted], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`admin-chapters-db-cli exited ${result.status}: ${args.join(" ")}`);
  }
}

// Upsert the chapters fixture course, OWNED BY the given signed-up teacher.
// Idempotent — safe against the shared dev DB.
export function seedChaptersCourse(teacherEmail: string): void {
  run("seed-chapters-course", teacherEmail);
}
