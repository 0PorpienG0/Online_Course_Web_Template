import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

// Seed for the Phase 1 demo (A4). Idempotent: re-runnable via fixed ids /
// upserts. NOTE: no Better Auth credentials are created here — Lane B wires
// auth and provisions login (password hashes). These rows give the demo its
// course, content, and the two enrollments (uncapped + 2-min capped lockout).

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set — add it to web/.env before seeding");
}

// Placeholder until Lane C's Bunny spike uploads a real video. Set
// BUNNY_DEMO_VIDEO_ID in .env and re-run seed to fill in the real id.
const BUNNY_DEMO_VIDEO_ID =
  process.env.BUNNY_DEMO_VIDEO_ID ?? "REPLACE_WITH_REAL_BUNNY_VIDEO_ID";

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  const admin = await prisma.user.upsert({
    where: { email: "admin@example.com" },
    update: { role: "admin", name: "Demo Admin" },
    create: {
      id: "seed-admin",
      email: "admin@example.com",
      name: "Demo Admin",
      role: "admin",
      emailVerified: true,
    },
  });

  const studentUncapped = await prisma.user.upsert({
    where: { email: "student-uncapped@example.com" },
    update: { role: "student", name: "Uncapped Student" },
    create: {
      id: "seed-student-uncapped",
      email: "student-uncapped@example.com",
      name: "Uncapped Student",
      role: "student",
      emailVerified: true,
    },
  });

  const studentCapped = await prisma.user.upsert({
    where: { email: "student-capped@example.com" },
    update: { role: "student", name: "Capped Student" },
    create: {
      id: "seed-student-capped",
      email: "student-capped@example.com",
      name: "Capped Student",
      role: "student",
      emailVerified: true,
    },
  });

  // Three courses so the catalog reads stocked (Lane E reframe). Only the first
  // is the golden playable path (lessons carry a real bunnyVideoId + the two
  // enrollments below); the other two are catalog filler — real detail pages
  // whose "Start watching" dead-ends gracefully on the not-enrolled message.
  // priceTHB / thumbnailUrl are display-only (Phase 4 wires payments). The third
  // course leaves priceTHB null on purpose to exercise the "no tag" path.
  // Admin owns all courses (CONTEXT §5).
  const course = await prisma.course.upsert({
    where: { id: "seed-course" },
    update: {
      title: "The Complete Web Development Bootcamp",
      slug: "web-development-bootcamp",
      teacherId: admin.id,
      priceTHB: 1990,
    },
    create: {
      id: "seed-course",
      title: "The Complete Web Development Bootcamp",
      slug: "web-development-bootcamp",
      description:
        "Go from zero to deploying full-stack web apps. HTML, CSS, JavaScript, React, and a real backend — built project by project.",
      teacherId: admin.id,
      accessType: "lifetime",
      priceTHB: 1990,
    },
  });

  // Filler course #1 — has a price + thumbnail-less card (gradient placeholder).
  const designCourse = await prisma.course.upsert({
    where: { id: "seed-course-design" },
    update: { title: "UI/UX Design Foundations", slug: "ui-ux-design-foundations" },
    create: {
      id: "seed-course-design",
      title: "UI/UX Design Foundations",
      slug: "ui-ux-design-foundations",
      description:
        "Design interfaces people understand at a glance — hierarchy, type, colour, and the handoff to engineering.",
      teacherId: admin.id,
      accessType: "lifetime",
      priceTHB: 1490,
    },
  });

  // Filler course #2 — priceTHB null on purpose (catalog shows no price tag).
  const dataCourse = await prisma.course.upsert({
    where: { id: "seed-course-data" },
    update: { title: "Data Science with Python", slug: "data-science-with-python" },
    create: {
      id: "seed-course-data",
      title: "Data Science with Python",
      slug: "data-science-with-python",
      description:
        "Turn raw data into decisions: pandas, visualisation, and your first machine-learning models in Python.",
      teacherId: admin.id,
      accessType: "lifetime",
      priceTHB: null,
    },
  });

  // Flat-ish tree: one container + two lessons (real shape, used flat).
  const section = await prisma.contentNode.upsert({
    where: { id: "seed-node-section" },
    update: { title: "Section 1" },
    create: {
      id: "seed-node-section",
      courseId: course.id,
      type: "container",
      title: "Section 1",
      order: 0,
    },
  });

  await prisma.contentNode.upsert({
    where: { id: "seed-node-lesson-1" },
    update: { bunnyVideoId: BUNNY_DEMO_VIDEO_ID, bunnyStatus: "finished" },
    create: {
      id: "seed-node-lesson-1",
      courseId: course.id,
      parentId: section.id,
      type: "lesson",
      title: "Lesson 1 — Intro (preview)",
      order: 0,
      bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
      bunnyStatus: "finished",
      isPreview: true,
    },
  });

  await prisma.contentNode.upsert({
    where: { id: "seed-node-lesson-2" },
    update: { bunnyVideoId: BUNNY_DEMO_VIDEO_ID, bunnyStatus: "finished" },
    create: {
      id: "seed-node-lesson-2",
      courseId: course.id,
      parentId: section.id,
      type: "lesson",
      title: "Lesson 2 — Main",
      order: 1,
      bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
      bunnyStatus: "finished",
      isPreview: false,
    },
  });

  // Chapters for lesson 2 only (lesson 1 stays chapterless to demo the
  // continuous-rail fallback). Fixed ids + upsert keep this idempotent.
  const lesson2Chapters = [
    { id: "seed-ch-l2-1", startSeconds: 0, title: "Introduction" },
    { id: "seed-ch-l2-2", startSeconds: 150, title: "Core concept" },
    { id: "seed-ch-l2-3", startSeconds: 420, title: "Worked example" },
    { id: "seed-ch-l2-4", startSeconds: 780, title: "Hands-on walkthrough" },
    { id: "seed-ch-l2-5", startSeconds: 1170, title: "Common pitfalls" },
    { id: "seed-ch-l2-6", startSeconds: 1440, title: "Recap" },
  ];
  for (const ch of lesson2Chapters) {
    await prisma.chapter.upsert({
      where: { id: ch.id },
      update: { startSeconds: ch.startSeconds, title: ch.title },
      create: {
        id: ch.id,
        lessonId: "seed-node-lesson-2",
        startSeconds: ch.startSeconds,
        title: ch.title,
      },
    });
  }

  // Filler courses get real lesson lists (so detail pages look stocked) but no
  // bunnyVideoId — nobody is enrolled in them, so "Start watching" lands on the
  // not-enrolled message rather than a player. Data only; no enrollments.
  const fillerCourses: { course: { id: string }; titles: [string, string] }[] = [
    {
      course: designCourse,
      titles: ["Visual hierarchy & layout", "Type, colour & contrast"],
    },
    {
      course: dataCourse,
      titles: ["Wrangling data with pandas", "Your first model"],
    },
  ];
  for (const { course: filler, titles } of fillerCourses) {
    const fillerSection = await prisma.contentNode.upsert({
      where: { id: `${filler.id}-section` },
      update: { title: "Section 1" },
      create: {
        id: `${filler.id}-section`,
        courseId: filler.id,
        type: "container",
        title: "Section 1",
        order: 0,
      },
    });
    for (const [i, title] of titles.entries()) {
      await prisma.contentNode.upsert({
        where: { id: `${filler.id}-lesson-${i + 1}` },
        update: { title },
        create: {
          id: `${filler.id}-lesson-${i + 1}`,
          courseId: filler.id,
          parentId: fillerSection.id,
          type: "lesson",
          title,
          order: i,
        },
      });
    }
  }

  // (a) uncapped enrollment — the normal demo path.
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: studentUncapped.id, courseId: course.id } },
    update: { watchCapSeconds: null },
    create: {
      userId: studentUncapped.id,
      courseId: course.id,
      watchCapSeconds: null,
    },
  });

  // (b) capped enrollment — 120s budget for the 2-min lockout demo (D4).
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: studentCapped.id, courseId: course.id } },
    update: { watchCapSeconds: 120, watchSecondsUsed: 0, lastBeatAt: null },
    create: {
      userId: studentCapped.id,
      courseId: course.id,
      watchCapSeconds: 120,
    },
  });

  const counts = {
    users: await prisma.user.count(),
    courses: await prisma.course.count(),
    contentNodes: await prisma.contentNode.count(),
    enrollments: await prisma.enrollment.count(),
    chapters: await prisma.chapter.count(),
  };
  console.log("Seed complete:", counts);
  if (BUNNY_DEMO_VIDEO_ID === "REPLACE_WITH_REAL_BUNNY_VIDEO_ID") {
    console.warn(
      "⚠ Lessons use a placeholder bunnyVideoId. Set BUNNY_DEMO_VIDEO_ID and re-run after Lane C's Bunny upload."
    );
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
