import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

// E2E DB CLI, run via `tsx` from the Playwright helper (e2e/db.ts). It lives in
// its own process because the generated Prisma client is CommonJS and Playwright's
// ESM test loader can't import it — tsx (which the seed also uses) can. Commands:
//   reset   <email>             delete the user + cascade (fresh-signup baseline)
//   enroll  <email> <courseId>  grant an active, uncapped enrollment
//   setrole <email> <role>      set a user's role (promote to teacher/admin)
//   mkuser  <email> <name>      create a bare student user (an enroll target)
//   mklease <email>             create a PlaybackLease row (force-release target)
//   seed-solo-course <courseId> <slug> <chapterId> <lessonId>
//                              upsert a course with exactly ONE chapter + ONE
//                              lesson (PR2/T4 "rail absent — single lesson" fixture)
//   seed-chapterless-course <courseId> <slug> <lessonId>
//                              upsert a course with a lesson that has NO parent
//                              container at all (zero chapters). getCourseOutline
//                              never actually returns null once a lesson row
//                              exists (Course/ContentNode FK guarantees the course
//                              row exists too) — this is the closest reachable
//                              analog to "no chapters/lessons at all" (PR2/T4
//                              gap G4 "rail absent — outline null" fixture).
//   seed-unrecorded-course <courseId> <slug> <chapterId> <lessonId>
//                              upsert a course with ONE chapter + ONE
//                              title-only lesson (bunnyVideoId left null) —
//                              PR2/T6 "watch page shows coming-soon, no
//                              player" fixture.
//   mkcourse <courseId> <slug> <title> <teacherEmail>
//                              upsert a bare course (no content nodes) owned by
//                              the given (already signed-up) teacher — T3
//                              fixture for actor-scoped enroll-course-listing
//                              e2e coverage. Fails if the teacher email has no
//                              user row yet (sign them up / mkuser first).
const [, , cmd, ...args] = process.argv;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  if (cmd === "reset") {
    await prisma.user.deleteMany({ where: { email: args[0] } });
    return;
  }
  if (cmd === "enroll") {
    const [email, courseId] = args;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new Error(`enroll: no user for ${email} (sign up first)`);
    await prisma.enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      update: { watchCapSeconds: null, expiresAt: null, watchSecondsUsed: 0 },
      create: { userId: user.id, courseId, watchCapSeconds: null },
    });
    return;
  }
  if (cmd === "seed-unrecorded-course") {
    const golden = await prisma.course.findUnique({
      where: { id: "seed-course" },
      select: { teacherId: true },
    });
    if (!golden) {
      throw new Error(
        `${cmd}: base seed course "seed-course" not found — run the Prisma seed first`,
      );
    }

    const [courseId, slug, chapterId, lessonId] = args;
    await prisma.course.upsert({
      where: { id: courseId },
      update: { title: "E2E Unrecorded Lesson Course", slug },
      create: {
        id: courseId,
        title: "E2E Unrecorded Lesson Course",
        slug,
        description: "Title-only lesson fixture for e2e watch-page tests (T6).",
        teacherId: golden.teacherId,
        accessType: "lifetime",
      },
    });
    await prisma.contentNode.upsert({
      where: { id: chapterId },
      update: { title: "Section 1" },
      create: {
        id: chapterId,
        courseId,
        type: "container",
        title: "Section 1",
        order: 0,
      },
    });
    await prisma.contentNode.upsert({
      where: { id: lessonId },
      // bunnyVideoId deliberately left null (never set on create OR update) —
      // that's the whole point of the fixture: a title-only lesson PR-3
      // hasn't recorded a video for yet.
      update: { title: "Not Recorded Yet", parentId: chapterId, bunnyVideoId: null },
      create: {
        id: lessonId,
        courseId,
        parentId: chapterId,
        type: "lesson",
        title: "Not Recorded Yet",
        order: 0,
      },
    });
    return;
  }
  if (cmd === "seed-solo-course" || cmd === "seed-chapterless-course") {
    // Reuse the existing golden course's teacher rather than assuming a fixed
    // admin id — decouples this fixture from exactly how the base seed was run.
    const golden = await prisma.course.findUnique({
      where: { id: "seed-course" },
      select: { teacherId: true },
    });
    if (!golden) {
      throw new Error(
        `${cmd}: base seed course "seed-course" not found — run the Prisma seed first`,
      );
    }

    if (cmd === "seed-solo-course") {
      const [courseId, slug, chapterId, lessonId] = args;
      await prisma.course.upsert({
        where: { id: courseId },
        update: { title: "E2E Solo Lesson Course", slug },
        create: {
          id: courseId,
          title: "E2E Solo Lesson Course",
          slug,
          description: "Single-lesson course fixture for e2e sidebar tests.",
          teacherId: golden.teacherId,
          accessType: "lifetime",
        },
      });
      await prisma.contentNode.upsert({
        where: { id: chapterId },
        update: { title: "Section 1" },
        create: {
          id: chapterId,
          courseId,
          type: "container",
          title: "Section 1",
          order: 0,
        },
      });
      await prisma.contentNode.upsert({
        where: { id: lessonId },
        update: { title: "Only Lesson", parentId: chapterId },
        create: {
          id: lessonId,
          courseId,
          parentId: chapterId,
          type: "lesson",
          title: "Only Lesson",
          order: 0,
          bunnyVideoId: "e2e-fixture-video",
        },
      });
      return;
    }

    // seed-chapterless-course
    const [courseId, slug, lessonId] = args;
    await prisma.course.upsert({
      where: { id: courseId },
      update: { title: "E2E Chapterless Course", slug },
      create: {
        id: courseId,
        title: "E2E Chapterless Course",
        slug,
        description: "No-chapter course fixture for e2e sidebar tests.",
        teacherId: golden.teacherId,
        accessType: "lifetime",
      },
    });
    await prisma.contentNode.upsert({
      where: { id: lessonId },
      update: { title: "Orphan Lesson", parentId: null },
      create: {
        id: lessonId,
        courseId,
        parentId: null,
        type: "lesson",
        title: "Orphan Lesson",
        order: 0,
        bunnyVideoId: "e2e-fixture-video",
      },
    });
    return;
  }
  if (cmd === "mkcourse") {
    const [courseId, slug, title, teacherEmail] = args;
    const teacher = await prisma.user.findUnique({ where: { email: teacherEmail } });
    if (!teacher) {
      throw new Error(`mkcourse: no user for ${teacherEmail} (sign up / mkuser first)`);
    }
    await prisma.course.upsert({
      where: { id: courseId },
      update: { title, slug, teacherId: teacher.id },
      create: {
        id: courseId,
        title,
        slug,
        description: "E2E fixture course (no content).",
        teacherId: teacher.id,
        accessType: "lifetime",
      },
    });
    return;
  }
  if (cmd === "setrole") {
    const [email, role] = args;
    await prisma.user.update({
      where: { email },
      data: { role: role as "student" | "teacher" | "admin" },
    });
    return;
  }
  if (cmd === "mkuser") {
    const [email, name] = args;
    await prisma.user.upsert({
      where: { email },
      update: { name },
      create: { id: `e2e-${email}`, email, name, emailVerified: true },
    });
    return;
  }
  if (cmd === "rmcourse") {
    // ContentNode/Enrollment both cascade on courseId FK, so a plain
    // deleteMany is enough. Used before resetUser(teacherEmail) in T3 e2e
    // teardown, since Course.teacher has no cascade — deleting the teacher
    // user first would fail the FK while an owned course row still exists.
    const [courseId] = args;
    await prisma.course.deleteMany({ where: { id: courseId } });
    return;
  }
  if (cmd === "mklease") {
    const [email] = args;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new Error(`mklease: no user for ${email} (create it first)`);
    await prisma.playbackLease.upsert({
      where: { userId: user.id },
      update: { lastSeenAt: new Date() },
      create: { userId: user.id, playbackToken: "e2e-token", lastSeenAt: new Date() },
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
