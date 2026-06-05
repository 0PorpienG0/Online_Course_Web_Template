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

  // Admin owns the course (CONTEXT §5: owner/admin owns all courses).
  const course = await prisma.course.upsert({
    where: { id: "seed-course" },
    update: { title: "Demo Course", teacherId: admin.id },
    create: {
      id: "seed-course",
      title: "Demo Course",
      description: "A single seeded course for the Phase 1 watch-path demo.",
      teacherId: admin.id,
      accessType: "lifetime",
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
    update: { bunnyVideoId: BUNNY_DEMO_VIDEO_ID },
    create: {
      id: "seed-node-lesson-1",
      courseId: course.id,
      parentId: section.id,
      type: "lesson",
      title: "Lesson 1 — Intro (preview)",
      order: 0,
      bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
      isPreview: true,
    },
  });

  await prisma.contentNode.upsert({
    where: { id: "seed-node-lesson-2" },
    update: { bunnyVideoId: BUNNY_DEMO_VIDEO_ID },
    create: {
      id: "seed-node-lesson-2",
      courseId: course.id,
      parentId: section.id,
      type: "lesson",
      title: "Lesson 2 — Main",
      order: 1,
      bunnyVideoId: BUNNY_DEMO_VIDEO_ID,
      isPreview: false,
    },
  });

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
