import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";

import { PrismaClient } from "../src/generated/prisma/client";

// E2E DB CLI, run via `tsx` from the Playwright helper (e2e/db.ts). It lives in
// its own process because the generated Prisma client is CommonJS and Playwright's
// ESM test loader can't import it — tsx (which the seed also uses) can. Commands:
//   reset   <email>             delete the user + cascade (fresh-signup baseline)
//   enroll  <email> <courseId>  grant an active, uncapped enrollment
//   setrole <email> <role>      set a user's role (promote to teacher/admin)
//   mkuser  <email> <name>      create a bare student user (an enroll target)
//   mkauthuser <email> <name> <password> [role]
//                              create/replace an authenticatable user — one
//                              that can log in through the real /login form
//                              with the given email+password. Reset-then-
//                              create, so idempotent across reruns. role
//                              defaults to "student" (also accepts
//                              "teacher"/"admin"). See the command body below
//                              for why it hashes+upserts directly instead of
//                              calling auth.api.createUser.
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
//   seed-long-title-course <courseId> <slug> <chapterId> <lessonId>
//                           <courseTitle> <lessonTitle>
//                              upsert a course + one finished lesson whose
//                              titles are caller-supplied (long, mostly
//                              space-less runs) — responsive-audit T1 fixture
//                              for the title-overflow regression guard.
//   seed-video-course <courseId> <slug> <sectionId> <finishedLessonId>
//                     <uploadingLessonId> <titleOnlyLessonId> <erroredLessonId>
//                              upsert a course with ONE section + FOUR
//                              lessons: one bunnyStatus:"finished" (playable),
//                              one bunnyStatus:"uploading" (still gated
//                              coming-soon per T6), one title-only
//                              (bunnyVideoId null), and one bunnyStatus:"errored"
//                              (re-upload affordance, PR-3B/T2) — PR-3A/T10 +
//                              PR-3B/T2 admin editor + watch-gate e2e fixture.
//                              The real byte-upload round trip needs live
//                              Bunny creds and is covered by manual /verify,
//                              not this fixture.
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
  if (cmd === "seed-long-title-course") {
    const golden = await prisma.course.findUnique({
      where: { id: "seed-course" },
      select: { teacherId: true },
    });
    if (!golden) {
      throw new Error(
        `${cmd}: base seed course "seed-course" not found — run the Prisma seed first`,
      );
    }

    const [courseId, slug, chapterId, lessonId, courseTitle, lessonTitle] = args;
    await prisma.course.upsert({
      where: { id: courseId },
      update: { title: courseTitle, slug },
      create: {
        id: courseId,
        title: courseTitle,
        slug,
        description: "Long-title fixture for the responsive-audit e2e regression guard (T1).",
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
      update: {
        title: lessonTitle,
        parentId: chapterId,
        bunnyVideoId: "e2e-long-title-video",
        bunnyStatus: "finished",
      },
      create: {
        id: lessonId,
        courseId,
        parentId: chapterId,
        type: "lesson",
        title: lessonTitle,
        order: 0,
        bunnyVideoId: "e2e-long-title-video",
        bunnyStatus: "finished",
      },
    });
    return;
  }
  if (cmd === "seed-video-course") {
    const golden = await prisma.course.findUnique({
      where: { id: "seed-course" },
      select: { teacherId: true },
    });
    if (!golden) {
      throw new Error(
        `${cmd}: base seed course "seed-course" not found — run the Prisma seed first`,
      );
    }

    const [
      courseId,
      slug,
      sectionId,
      finishedLessonId,
      uploadingLessonId,
      titleOnlyLessonId,
      erroredLessonId,
    ] = args;
    await prisma.course.upsert({
      where: { id: courseId },
      update: { title: "E2E Video Course", slug },
      create: {
        id: courseId,
        title: "E2E Video Course",
        slug,
        description: "Video upload-outcome fixture for e2e admin editor + watch-gate tests (T10).",
        teacherId: golden.teacherId,
        accessType: "lifetime",
      },
    });
    await prisma.contentNode.upsert({
      where: { id: sectionId },
      update: { title: "Section 1" },
      create: {
        id: sectionId,
        courseId,
        type: "container",
        title: "Section 1",
        order: 0,
      },
    });
    await prisma.contentNode.upsert({
      where: { id: finishedLessonId },
      update: {
        title: "Finished Lesson",
        parentId: sectionId,
        bunnyVideoId: "e2e-video-finished",
        bunnyStatus: "finished",
        durationSeconds: 120,
      },
      create: {
        id: finishedLessonId,
        courseId,
        parentId: sectionId,
        type: "lesson",
        title: "Finished Lesson",
        order: 0,
        bunnyVideoId: "e2e-video-finished",
        bunnyStatus: "finished",
        durationSeconds: 120,
      },
    });
    await prisma.contentNode.upsert({
      where: { id: uploadingLessonId },
      update: {
        title: "Uploading Lesson",
        parentId: sectionId,
        bunnyVideoId: "e2e-video-uploading",
        bunnyStatus: "uploading",
      },
      create: {
        id: uploadingLessonId,
        courseId,
        parentId: sectionId,
        type: "lesson",
        title: "Uploading Lesson",
        order: 1,
        bunnyVideoId: "e2e-video-uploading",
        bunnyStatus: "uploading",
      },
    });
    await prisma.contentNode.upsert({
      where: { id: titleOnlyLessonId },
      // bunnyVideoId/bunnyStatus deliberately left null on both create and
      // update — the title-only "no video yet" branch.
      update: { title: "Title Only Lesson", parentId: sectionId, bunnyVideoId: null, bunnyStatus: null },
      create: {
        id: titleOnlyLessonId,
        courseId,
        parentId: sectionId,
        type: "lesson",
        title: "Title Only Lesson",
        order: 2,
      },
    });
    await prisma.contentNode.upsert({
      where: { id: erroredLessonId },
      update: {
        title: "Errored Lesson",
        parentId: sectionId,
        bunnyVideoId: "e2e-video-errored",
        bunnyStatus: "errored",
      },
      create: {
        id: erroredLessonId,
        courseId,
        parentId: sectionId,
        type: "lesson",
        title: "Errored Lesson",
        order: 3,
        bunnyVideoId: "e2e-video-errored",
        bunnyStatus: "errored",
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
        update: {
          title: "Only Lesson",
          parentId: chapterId,
          bunnyVideoId: "e2e-fixture-video",
          bunnyStatus: "finished",
        },
        create: {
          id: lessonId,
          courseId,
          parentId: chapterId,
          type: "lesson",
          title: "Only Lesson",
          order: 0,
          bunnyVideoId: "e2e-fixture-video",
          bunnyStatus: "finished",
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
      update: {
        title: "Orphan Lesson",
        parentId: null,
        bunnyVideoId: "e2e-fixture-video",
        bunnyStatus: "finished",
      },
      create: {
        id: lessonId,
        courseId,
        parentId: null,
        type: "lesson",
        title: "Orphan Lesson",
        order: 0,
        bunnyVideoId: "e2e-fixture-video",
        bunnyStatus: "finished",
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
  if (cmd === "mkauthuser") {
    const [email, name, password, role = "student"] = args;

    // Idempotent: delete any existing row first (cascades to its account/
    // session rows, same as "reset" above) so a rerun always yields a known
    // password, then create fresh.
    await prisma.user.deleteMany({ where: { email } });

    // We'd strongly prefer to call auth.api.createUser (the same admin-
    // provisioning path src/features/admin/stores.ts's createStudent uses)
    // instead of reimplementing account creation here. That's not possible
    // from this script: src/features/auth/auth.ts starts with
    // `import "server-only"`, and that package's non-"react-server" export
    // (node_modules/server-only/index.js) unconditionally throws
    // "This module cannot be imported from a Client Component module." the
    // instant it's required — verified empirically by importing
    // src/features/auth/auth.ts under `tsx` directly, which throws before any
    // DB call is even attempted. tsx has no bundler "react-server" condition
    // to satisfy the guard, so importing `auth` (or anything that transitively
    // imports auth.ts) from this CLI is a dead end.
    //
    // Fallback (this block): hash the password with the exact function
    // better-auth's own request context would use, then write the user +
    // credential account rows ourselves. This is provably equivalent, not a
    // guess:
    //   - node_modules/better-auth/dist/context/create-context.mjs:174-176
    //     wires `ctx.context.password.hash = options.emailAndPassword?.
    //     password?.hash || hashPassword` (the same `hashPassword` exported
    //     from the public `better-auth/crypto` subpath, which carries no
    //     "server-only" guard). auth.ts's `emailAndPassword` block never sets
    //     a custom `password.hash`, so `ctx.context.password.hash` IS this
    //     `hashPassword` — byte-identical output to what auth.api.createUser
    //     would have produced.
    //   - node_modules/better-auth/dist/plugins/admin/routes.mjs:161-176
    //     (createUser's handler) creates the user, then links a "credential"
    //     account via `internalAdapter.linkAccount({ accountId: user.id,
    //     providerId: "credential", password: hashedPassword, userId:
    //     user.id })` — mirrored below (accountId === the user's own id, not
    //     a separate identifier; that's specific to the "credential"
    //     provider).
    //   - node_modules/better-auth/dist/api/routes/sign-in.mjs:211-229 (the
    //     handler the real /login form posts to) looks up
    //     `user.accounts.find(a => a.providerId === "credential")` and
    //     verifies its `password` field with the matching `verifyPassword` —
    //     it never inspects `accountId`, so this round-trips through the real
    //     sign-in form. (Confirmed by an end-to-end hashPassword/verifyPassword
    //     roundtrip run through this same `better-auth/crypto` import.)
    const userId = `e2e-${email}`;
    const hashedPassword = await hashPassword(password);
    await prisma.user.create({
      data: {
        id: userId,
        email,
        name,
        emailVerified: true,
        role: role as "student" | "teacher" | "admin",
      },
    });
    await prisma.account.create({
      data: {
        id: `e2e-account-${email}`,
        userId,
        accountId: userId,
        providerId: "credential",
        password: hashedPassword,
      },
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
