import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

// T6 (PR-B) — standalone DB CLI for admin-chapters.spec.ts, mirroring
// e2e/watch-inplace-db-cli.ts's shape (Playwright's ESM loader can't import the
// CommonJS-generated Prisma client, so seeding runs in a separate tsx process).
// Kept its OWN file so this task never touches e2e/db-cli.ts, which every other
// spec depends on.
//
// Command:
//   seed-chapters-course <teacherEmail>
//     Upsert a course OWNED BY the given (already-signed-up) e2e teacher — the
//     chapter-authoring surface gates on manageCourse ownership, so the course
//     must belong to the teacher who logs in (unlike the student-facing watch
//     fixtures, which reuse the golden seed teacher). Contents:
//       - one section container
//       - a READY lesson (bunnyStatus "finished", durationSeconds 120) carrying
//         TWO pre-existing chapters at 0:10 and 0:50 — the duplicate-second and
//         move-reorder journeys need existing markers
//       - a NOT-READY lesson (bunnyStatus "uploading") — the not-ready-blocked
//         journey
//
// The ready lesson's bunnyVideoId mirrors prisma/seed.ts / watch-inplace-db-cli:
// read BUNNY_DEMO_VIDEO_ID so a developer running this env-gated spec locally
// with a real Bunny library gets a playable video; the placeholder 404s against
// Bunny but the not-ready-blocked journey (no player) still works regardless.
const BUNNY_DEMO_VIDEO_ID =
  process.env.BUNNY_DEMO_VIDEO_ID ?? "REPLACE_WITH_REAL_BUNNY_VIDEO_ID";

export const CH_COURSE_ID = "e2e-chapters-course";
export const CH_COURSE_SLUG = "e2e-chapters-course-slug";
export const CH_SECTION_ID = "e2e-chapters-section";
export const CH_READY_LESSON_ID = "e2e-chapters-lesson-ready";
export const CH_READY_LESSON_TITLE = "Chaptered Lesson";
export const CH_NOT_READY_LESSON_ID = "e2e-chapters-lesson-notready";
export const CH_NOT_READY_LESSON_TITLE = "Unready Lesson";
export const CH_CHAPTER_1_ID = "e2e-chapters-ch1";
export const CH_CHAPTER_1_TITLE = "Existing Chapter";
export const CH_CHAPTER_1_START = 10;
export const CH_CHAPTER_2_ID = "e2e-chapters-ch2";
export const CH_CHAPTER_2_TITLE = "Later Chapter";
export const CH_CHAPTER_2_START = 50;

const [, , cmd, teacherEmail] = process.argv;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  if (cmd === "seed-chapters-course") {
    if (!teacherEmail) throw new Error("seed-chapters-course: <teacherEmail> required");
    const teacher = await prisma.user.findUnique({ where: { email: teacherEmail } });
    if (!teacher) {
      throw new Error(
        `seed-chapters-course: no user for ${teacherEmail} (sign up / mkuser first)`,
      );
    }

    await prisma.course.upsert({
      where: { id: CH_COURSE_ID },
      update: { title: "E2E Chapters Course", slug: CH_COURSE_SLUG, teacherId: teacher.id },
      create: {
        id: CH_COURSE_ID,
        title: "E2E Chapters Course",
        slug: CH_COURSE_SLUG,
        description: "Chapter-authoring fixture (T6): a finished lesson with markers + a not-ready lesson.",
        teacherId: teacher.id,
        accessType: "lifetime",
      },
    });

    await prisma.contentNode.upsert({
      where: { id: CH_SECTION_ID },
      update: { title: "Section 1" },
      create: {
        id: CH_SECTION_ID,
        courseId: CH_COURSE_ID,
        type: "container",
        title: "Section 1",
        order: 0,
      },
    });

    // READY lesson — finished video + a known duration so the server's
    // out-of-range gate is real. Carries the two pre-existing chapters below.
    await prisma.contentNode.upsert({
      where: { id: CH_READY_LESSON_ID },
      update: {
        title: CH_READY_LESSON_TITLE,
        parentId: CH_SECTION_ID,
        bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
        bunnyStatus: "finished",
        durationSeconds: 120,
      },
      create: {
        id: CH_READY_LESSON_ID,
        courseId: CH_COURSE_ID,
        parentId: CH_SECTION_ID,
        type: "lesson",
        title: CH_READY_LESSON_TITLE,
        order: 0,
        bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
        bunnyStatus: "finished",
        durationSeconds: 120,
      },
    });

    // NOT-READY lesson — a video is attached but still uploading, so the
    // authoring route must gate to "video not ready" and the tree editor must
    // show its "Edit chapters" entry disabled.
    await prisma.contentNode.upsert({
      where: { id: CH_NOT_READY_LESSON_ID },
      update: {
        title: CH_NOT_READY_LESSON_TITLE,
        parentId: CH_SECTION_ID,
        bunnyVideoId: "e2e-chapters-notready-video",
        bunnyStatus: "uploading",
      },
      create: {
        id: CH_NOT_READY_LESSON_ID,
        courseId: CH_COURSE_ID,
        parentId: CH_SECTION_ID,
        type: "lesson",
        title: CH_NOT_READY_LESSON_TITLE,
        order: 1,
        bunnyVideoId: "e2e-chapters-notready-video",
        bunnyStatus: "uploading",
      },
    });

    // Two pre-existing chapters on the ready lesson (0:10 and 0:50).
    for (const ch of [
      { id: CH_CHAPTER_1_ID, startSeconds: CH_CHAPTER_1_START, title: CH_CHAPTER_1_TITLE },
      { id: CH_CHAPTER_2_ID, startSeconds: CH_CHAPTER_2_START, title: CH_CHAPTER_2_TITLE },
    ]) {
      await prisma.chapter.upsert({
        where: { id: ch.id },
        update: { lessonId: CH_READY_LESSON_ID, startSeconds: ch.startSeconds, title: ch.title },
        create: {
          id: ch.id,
          lessonId: CH_READY_LESSON_ID,
          startSeconds: ch.startSeconds,
          title: ch.title,
        },
      });
    }

    return;
  }

  throw new Error(`unknown command: ${cmd}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
