import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

// T8 — tiny, standalone DB CLI for the watch-inplace-switching e2e spec,
// mirroring e2e/db-cli.ts's shape (same reason it exists: Playwright's ESM
// test loader can't import the CommonJS-generated Prisma client, so seeding
// is delegated to a separate tsx process). Kept as its OWN file rather than
// adding a command to e2e/db-cli.ts so this task doesn't touch a helper
// every other e2e spec already depends on.
//
// Commands:
//   seed-inplace-course   upsert a 3-lesson course (A recorded, B NOT
//                         recorded/"coming soon", C recorded) used by
//                         watch-inplace-switching.spec.ts to exercise
//                         rail-swap / Continue-skips-coming-soon / fullscreen-
//                         persists / back-forward / new-tab / coming-soon-
//                         in-place journeys against a single fixture.
//
// bunnyVideoId for the two recorded lessons mirrors prisma/seed.ts's own
// pattern: read BUNNY_DEMO_VIDEO_ID from the environment so a developer
// running these (env-gated, see the spec file header) locally with a real
// Bunny library gets an actually-playable video; falls back to a placeholder
// id that will 404 against Bunny but still exercises the client-side
// swap/fullscreen/history behavior these journeys are really about.
const BUNNY_DEMO_VIDEO_ID =
  process.env.BUNNY_DEMO_VIDEO_ID ?? "REPLACE_WITH_REAL_BUNNY_VIDEO_ID";

export const INPLACE_COURSE_ID = "e2e-inplace-course";
export const INPLACE_COURSE_SLUG = "e2e-inplace-course-slug";
export const INPLACE_CHAPTER_ID = "e2e-inplace-chapter";
export const INPLACE_LESSON_A_ID = "e2e-inplace-lesson-a";
export const INPLACE_LESSON_B_ID = "e2e-inplace-lesson-b";
export const INPLACE_LESSON_C_ID = "e2e-inplace-lesson-c";
export const INPLACE_LESSON_A_TITLE = "Inplace Lesson A";
export const INPLACE_LESSON_B_TITLE = "Inplace Lesson B Unrecorded";
export const INPLACE_LESSON_C_TITLE = "Inplace Lesson C";

const [, , cmd] = process.argv;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  if (cmd === "seed-inplace-course") {
    // Reuse the golden seed course's teacher, same pattern as e2e/db-cli.ts's
    // other seed-*-course commands, so this doesn't assume a fixed admin id.
    const golden = await prisma.course.findUnique({
      where: { id: "seed-course" },
      select: { teacherId: true },
    });
    if (!golden) {
      throw new Error(
        `${cmd}: base seed course "seed-course" not found — run the Prisma seed first`,
      );
    }

    await prisma.course.upsert({
      where: { id: INPLACE_COURSE_ID },
      update: { title: "E2E In-Place Switching Course", slug: INPLACE_COURSE_SLUG },
      create: {
        id: INPLACE_COURSE_ID,
        title: "E2E In-Place Switching Course",
        slug: INPLACE_COURSE_SLUG,
        description:
          "3-lesson (recorded / not-recorded / recorded) fixture for the in-place lesson-switching e2e journeys (T8).",
        teacherId: golden.teacherId,
        accessType: "lifetime",
      },
    });

    await prisma.contentNode.upsert({
      where: { id: INPLACE_CHAPTER_ID },
      update: { title: "Section 1" },
      create: {
        id: INPLACE_CHAPTER_ID,
        courseId: INPLACE_COURSE_ID,
        type: "container",
        title: "Section 1",
        order: 0,
      },
    });

    // Lesson A — recorded, playable. Continue/rail-swap source.
    await prisma.contentNode.upsert({
      where: { id: INPLACE_LESSON_A_ID },
      update: {
        title: INPLACE_LESSON_A_TITLE,
        parentId: INPLACE_CHAPTER_ID,
        bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
        bunnyStatus: "finished",
      },
      create: {
        id: INPLACE_LESSON_A_ID,
        courseId: INPLACE_COURSE_ID,
        parentId: INPLACE_CHAPTER_ID,
        type: "lesson",
        title: INPLACE_LESSON_A_TITLE,
        order: 0,
        bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
        bunnyStatus: "finished",
      },
    });

    // Lesson B — title-only (bunnyVideoId/bunnyStatus deliberately left
    // null on both create AND update, mirroring db-cli.ts's
    // seed-unrecorded-course). The "not recorded yet" / coming-soon lesson
    // that Continue must skip and the rail must swap to in place.
    await prisma.contentNode.upsert({
      where: { id: INPLACE_LESSON_B_ID },
      update: {
        title: INPLACE_LESSON_B_TITLE,
        parentId: INPLACE_CHAPTER_ID,
        bunnyVideoId: null,
        bunnyStatus: null,
      },
      create: {
        id: INPLACE_LESSON_B_ID,
        courseId: INPLACE_COURSE_ID,
        parentId: INPLACE_CHAPTER_ID,
        type: "lesson",
        title: INPLACE_LESSON_B_TITLE,
        order: 1,
      },
    });

    // Lesson C — recorded, playable. Continue's expected target from A
    // (skipping B) and the rail-swap / back-forward / new-tab target.
    await prisma.contentNode.upsert({
      where: { id: INPLACE_LESSON_C_ID },
      update: {
        title: INPLACE_LESSON_C_TITLE,
        parentId: INPLACE_CHAPTER_ID,
        bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
        bunnyStatus: "finished",
      },
      create: {
        id: INPLACE_LESSON_C_ID,
        courseId: INPLACE_COURSE_ID,
        parentId: INPLACE_CHAPTER_ID,
        type: "lesson",
        title: INPLACE_LESSON_C_TITLE,
        order: 2,
        bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
        bunnyStatus: "finished",
      },
    });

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
