/**
 * Admin course-EDITOR composition kit board fixtures — static data only (no
 * JSX). One realistic course, shared by every variant on the board, so the
 * three tab-treatment/layout directions can never disagree about the facts
 * they're being judged against (mirrors kit/admin-courses/_fixtures.ts's
 * single-derive discipline).
 *
 * This board is NOT wired to real server actions or the real
 * CourseTreeEditor/CourseRoster/CourseDeleteSection components — those are
 * "use client" components with live mutations (updateCourseAction,
 * revokeEnrollmentAction, deleteCourseAction…) that don't belong firing from
 * an unlisted composition board. Every variant renders lightweight, Thai-copy
 * STAND-INS built from this fixture instead; see editor-composition-variants.tsx's
 * file header for the fuller rationale.
 *
 * The tree carries a deliberate draft/published MIX per lesson (not just per
 * course) — the Content tab must show both states without going blank or
 * looking broken, matching the real CourseTreeEditor's per-lesson publish
 * story (NodePublishStore).
 */

export interface FixtureLesson {
  id: string;
  title: string;
  /** Pre-formatted mm:ss — a display label, not a derivation the board owns. */
  durationLabel: string;
  published: boolean;
  hasVideo: boolean;
}

export interface FixtureSection {
  id: string;
  title: string;
  lessons: FixtureLesson[];
}

export interface FixtureStudent {
  id: string;
  name: string;
  email: string;
  enrolledAtLabel: string;
  expiryLabel: string;
  watchUsedLabel: string;
}

export interface CourseEditorFixture {
  id: string;
  title: string;
  slug: string;
  description: string;
  thumbnailUrl: string | null;
  published: boolean;
  priceTHB: number | null;
  accessType: "lifetime" | "duration";
  durationDays: number | null;
  watchTimeCapHours: number | null;
  enrollmentCount: number;
  sections: FixtureSection[];
  students: FixtureStudent[];
}

export const courseEditorFixture: CourseEditorFixture = {
  id: "c-editor-0001-4a11-8a11-000000000001",
  title: "คณิตศาสตร์ ม.ปลาย: ตรีโกณมิติและแคลคูลัสเบื้องต้น",
  slug: "high-school-math-trig-calc",
  description:
    "คอร์สปูพื้นฐานตรีโกณมิติและแคลคูลัสเบื้องต้น เตรียมความพร้อมสำหรับการสอบเข้ามหาวิทยาลัยสายวิทยาศาสตร์ เน้นโจทย์แบบฝึกหัดพร้อมเฉลยละเอียด",
  thumbnailUrl: null,
  published: true,
  priceTHB: 1990,
  accessType: "duration",
  durationDays: 180,
  watchTimeCapHours: 40,
  enrollmentCount: 48,
  sections: [
    {
      id: "sec-1",
      title: "บทที่ 1: ปูพื้นฐานตรีโกณมิติ",
      lessons: [
        { id: "les-1-1", title: "อัตราส่วนตรีโกณมิติเบื้องต้น", durationLabel: "12:34", published: true, hasVideo: true },
        { id: "les-1-2", title: "วงกลมหนึ่งหน่วยและมุมพิเศษ", durationLabel: "18:05", published: true, hasVideo: true },
        { id: "les-1-3", title: "กราฟฟังก์ชันไซน์และโคไซน์", durationLabel: "15:47", published: true, hasVideo: true },
      ],
    },
    {
      id: "sec-2",
      title: "บทที่ 2: เอกลักษณ์และสมการตรีโกณมิติ",
      lessons: [
        { id: "les-2-1", title: "เอกลักษณ์ตรีโกณมิติพื้นฐาน", durationLabel: "20:12", published: true, hasVideo: true },
        { id: "les-2-2", title: "การแก้สมการตรีโกณมิติ", durationLabel: "22:30", published: false, hasVideo: true },
        { id: "les-2-3", title: "โจทย์ประยุกต์และแบบฝึกหัด", durationLabel: "00:00", published: false, hasVideo: false },
      ],
    },
    {
      id: "sec-3",
      title: "บทที่ 3: แคลคูลัสเบื้องต้น",
      lessons: [
        { id: "les-3-1", title: "ลิมิตและความต่อเนื่อง", durationLabel: "00:00", published: false, hasVideo: false },
        { id: "les-3-2", title: "อนุพันธ์เบื้องต้น", durationLabel: "00:00", published: false, hasVideo: false },
      ],
    },
  ],
  students: [
    {
      id: "st-1",
      name: "สมชาย ใจดี",
      email: "somchai.j@example.com",
      enrolledAtLabel: "3 ม.ค. 2569",
      expiryLabel: "1 ก.ค. 2569",
      watchUsedLabel: "18 ชม. / 40 ชม.",
    },
    {
      id: "st-2",
      name: "วิภาวรรณ เพชรทอง",
      email: "wipawan.p@example.com",
      enrolledAtLabel: "10 ม.ค. 2569",
      expiryLabel: "8 ก.ค. 2569",
      watchUsedLabel: "32 ชม. / 40 ชม.",
    },
    {
      id: "st-3",
      name: "กิตติ รุ่งเรือง",
      email: "kitti.r@example.com",
      enrolledAtLabel: "22 ก.พ. 2569",
      expiryLabel: "21 ส.ค. 2569",
      watchUsedLabel: "2 ชม. / 40 ชม.",
    },
  ],
};
