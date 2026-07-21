// Course-home pilot fixtures — static data only (no JSX), shared by the two
// course-home route variant sets (CourseOutline, CourseHeader) and the derive.
//
// Unlike the dashboard board (many enrolled courses in a grid), the course-home
// page renders ONE course. These fixtures therefore each describe a single
// course + its enrollment, chosen to stress real composition bugs the variants
// must survive (Phase 5, Q6 fixture list):
//   - long-wrapping Thai titles (course title AND a very long chapter title)
//   - a missing thumbnail (flat surface-2 + initial fallback)
//   - a PARTIALLY-watched lesson WITH a known duration, so positionSeconds has
//     something to render as a per-lesson meter
//   - an in-progress lesson with UNKNOWN duration (meter must degrade to null)
//   - a title-only "coming soon" lesson (hasVideo === false)
//   - a course with a watch-time cap (budget meter shows) and one without
//   - a fresh, single-chapter, not-started course (empty-progress path)
import type {
  CourseOutline,
  OutlineChapter,
  OutlineLesson,
} from "@/features/player/outline-core";
import type { CourseHomeInput } from "./_derive";

function lesson(
  id: string,
  title: string,
  order: number,
  durationSeconds: number | null,
  isPreview: boolean,
  hasVideo: boolean,
  progress: { positionSeconds: number; completed: boolean; updatedAt: Date | null },
): OutlineLesson {
  return { id, title, order, durationSeconds, isPreview, hasVideo, progress };
}

const NOT_STARTED = { positionSeconds: 0, completed: false, updatedAt: null };

function completed(updatedAt: Date) {
  return { positionSeconds: 0, completed: true, updatedAt };
}

function inProgress(positionSeconds: number, updatedAt: Date) {
  return { positionSeconds, completed: false, updatedAt };
}

// ---------------------------------------------------------------------------
// Primary fixture — the rich render target. No thumbnail, long-wrapping Thai
// course + chapter titles, two chapters, a completed lesson, a mid-scrub lesson
// WITH a known duration (the resume target), a mid-scrub lesson with UNKNOWN
// duration, a not-started lesson, and a title-only "coming soon" lesson. Capped
// enrollment (so the budget meter renders) with a real expiry date.
// ---------------------------------------------------------------------------

const primaryChapters: OutlineChapter[] = [
  {
    id: "ch-1a1111a1-1111-4111-8111-111111111101",
    title: "บทที่ 1: ปูพื้นฐานไวยากรณ์และโครงสร้างประโยคที่ใช้บ่อยในชีวิตประจำวัน",
    order: 0,
    lessons: [
      lesson(
        "ls-1a1111a1-1111-4111-8111-111111111111",
        "โครงสร้างประโยคพื้นฐานและ Tense ที่ใช้บ่อยในชีวิตประจำวัน",
        0,
        720,
        true,
        true,
        completed(new Date("2026-07-01T09:15:00+07:00")),
      ),
      lesson(
        "ls-1a1111a1-1111-4111-8111-111111111112",
        "Present Simple กับ Present Continuous ใช้ต่างกันอย่างไร",
        1,
        900,
        false,
        true,
        // resume target — most recent activity, mid-scrub, KNOWN duration
        inProgress(410, new Date("2026-07-13T09:00:00+07:00")),
      ),
      lesson(
        "ls-1a1111a1-1111-4111-8111-111111111113",
        "แบบฝึกหัดท้ายบท: Tense ผสม",
        2,
        null, // unknown duration — per-lesson meter must degrade to null
        false,
        true,
        inProgress(340, new Date("2026-07-05T18:22:00+07:00")),
      ),
    ],
  },
  {
    id: "ch-1a1111a1-1111-4111-8111-111111111102",
    title:
      "บทที่ 2: การอ่านจับใจความและคำศัพท์เชิงวิชาการที่ออกสอบบ่อยในข้อสอบระดับชาติสำหรับนักเรียนมัธยมปลาย",
    order: 1,
    lessons: [
      lesson(
        "ls-1a1111a1-1111-4111-8111-111111111121",
        "กลยุทธ์การอ่านจับใจความสำคัญ",
        0,
        1080,
        false,
        true,
        NOT_STARTED,
      ),
      lesson(
        "ls-1a1111a1-1111-4111-8111-111111111122",
        "คำศัพท์วิชาการ ชุดที่ 1", // title-only "coming soon" lesson
        1,
        null,
        false,
        false,
        NOT_STARTED,
      ),
    ],
  },
];

const primaryOutline: CourseOutline = {
  courseId: "c0001111-1111-4111-8111-111111111111",
  slug: "english-grammar-intensive",
  title:
    "คอร์สภาษาอังกฤษเข้มข้น ปูพื้นฐานไวยากรณ์และการอ่านจับใจความ เตรียมสอบ O-NET/A-Level แบบครบวงจรทุกทักษะ",
  description:
    "ปูพื้นฐานไวยากรณ์อังกฤษตั้งแต่ต้น พร้อมเทคนิคการอ่านจับใจความสำหรับสนามสอบจริง เรียนซ้ำได้ไม่จำกัด",
  chapters: primaryChapters,
};

/**
 * Rich, partially-watched course with a watch-time cap. The board's default
 * render target: exercises the completed / mid-scrub / not-started / coming-soon
 * lesson states, a known-duration resume target, and the budget meter.
 */
export const courseHomePrimary: CourseHomeInput = {
  outline: primaryOutline,
  thumbnailUrl: null,
  expiresAt: new Date("2026-12-31T23:59:00+07:00"),
  watchSecondsUsed: 3600,
  watchCapSeconds: 7200,
};

// ---------------------------------------------------------------------------
// Fresh fixture — single chapter, NOTHING started, has a real thumbnail,
// uncapped + lifetime access (budget meter hides). Exercises the "Start" /
// zero-progress / no-recency path so no variant assumes progress exists.
// ---------------------------------------------------------------------------

const freshChapters: OutlineChapter[] = [
  {
    id: "ch-5e5555e5-5555-4555-8555-555555555501",
    title: "บทที่ 1: เริ่มต้นเขียนโปรแกรม",
    order: 0,
    lessons: [
      lesson(
        "ls-5e5555e5-5555-4555-8555-555555555511",
        "แนะนำคอร์สและการติดตั้งเครื่องมือ",
        0,
        300,
        true,
        true,
        NOT_STARTED,
      ),
      lesson(
        "ls-5e5555e5-5555-4555-8555-555555555512",
        "ตัวแปรและชนิดข้อมูลพื้นฐาน",
        1,
        420,
        false,
        true,
        NOT_STARTED,
      ),
    ],
  },
];

const freshOutline: CourseOutline = {
  courseId: "c0005555-5555-4555-8555-555555555555",
  slug: "python-for-beginners",
  title: "เขียนโปรแกรม Python สำหรับผู้เริ่มต้น (Python for Beginners)",
  description: "เริ่มต้นเขียนโปรแกรมด้วย Python ตั้งแต่พื้นฐาน ไม่ต้องมีประสบการณ์มาก่อน",
  chapters: freshChapters,
};

/**
 * Brand-new enrollment: nothing watched, one chapter, thumbnail present,
 * uncapped lifetime access. The zero-progress / "Start" edge for both composites.
 */
export const courseHomeFresh: CourseHomeInput = {
  outline: freshOutline,
  thumbnailUrl: "https://cdn.example.com/thumbnails/python-for-beginners.jpg",
  expiresAt: null,
  watchSecondsUsed: 0,
  watchCapSeconds: null,
};

/** Both fixtures, in the order the board offers them (rich first). */
export const courseHomeFixtures: { id: string; label: string; input: CourseHomeInput }[] = [
  { id: "primary", label: "กำลังเรียน · มีเวลาจำกัด", input: courseHomePrimary },
  { id: "fresh", label: "เพิ่งเริ่ม · เรียนได้ไม่จำกัด", input: courseHomeFresh },
];
