import { spawnSync } from "node:child_process";

// T8 — tiny Playwright-side wrapper around watch-inplace-db-cli.ts, mirroring
// e2e/db.ts's run() helper exactly (same Windows npx/.cmd shell:true
// rationale — see the comment on run() in e2e/db.ts). Kept as its own file so
// this task never has to touch e2e/db.ts, which every other e2e spec already
// depends on.
//
// The fixture ids are DUPLICATED (not imported) from watch-inplace-db-cli.ts
// deliberately: that file's top-level `main()` connects Prisma and imports
// the CommonJS-generated Prisma client, which — per e2e/db.ts's own comment —
// Playwright's ESM test loader cannot import. Importing it here would run
// that side-effecting module during test collection. Keep these in sync with
// the identical block at the top of watch-inplace-db-cli.ts if either changes.

export const INPLACE_COURSE_ID = "e2e-inplace-course";
export const INPLACE_COURSE_SLUG = "e2e-inplace-course-slug";
export const INPLACE_CHAPTER_ID = "e2e-inplace-chapter";
export const INPLACE_LESSON_A_ID = "e2e-inplace-lesson-a";
export const INPLACE_LESSON_B_ID = "e2e-inplace-lesson-b";
export const INPLACE_LESSON_C_ID = "e2e-inplace-lesson-c";
export const INPLACE_LESSON_A_TITLE = "Inplace Lesson A";
export const INPLACE_LESSON_B_TITLE = "Inplace Lesson B Unrecorded";
export const INPLACE_LESSON_C_TITLE = "Inplace Lesson C";

function run(...args: string[]): void {
  const quoted = args.map((a) => (/\s/.test(a) ? `"${a}"` : a));
  const result = spawnSync("npx", ["tsx", "e2e/watch-inplace-db-cli.ts", ...quoted], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`watch-inplace-db-cli exited ${result.status}: ${args.join(" ")}`);
  }
}

// Upsert the 3-lesson (recorded / not-recorded / recorded) fixture course
// used by watch-inplace-switching.spec.ts. Idempotent: safe to call from
// every test run against the shared dev DB.
export function seedInplaceCourse(): void {
  run("seed-inplace-course");
}
