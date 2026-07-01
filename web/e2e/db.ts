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

function run(...args: string[]): void {
  // shell: true needed on Windows where npx resolves to npx.cmd (not a binary).
  const result = spawnSync("npx", ["tsx", "e2e/db-cli.ts", ...args], {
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

// Create an active PlaybackLease row for a user (a force-release target).
export function makeLease(email: string): void {
  run("mklease", email);
}
