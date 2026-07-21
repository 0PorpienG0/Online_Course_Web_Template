/**
 * Admin course-LIST kit board fixtures — static data only (no JSX).
 *
 * Six `AdminCourseListRow`s chosen to stress the real composition bugs the
 * three presentation variants (table / rows / cards) must all survive:
 *   - a published course WITH a thumbnail (the common case)
 *   - a draft course with NO thumbnail (placeholder-initial path)
 *   - a published course with ZERO lessons and ZERO enrollments (the
 *     just-created, nothing-happened-yet edge — must render "0", not blank)
 *   - a draft course with a very long, wrapping Thai title (and no thumbnail)
 *   - a published course with a thumbnail AND a large enrollment count
 *     (tabular-nums alignment under a big number)
 *   - a draft course, no thumbnail, to round out the published/draft mix
 * Teacher names vary across all six so the `showTeacher` column/line is
 * exercised with real variety, not one name repeated.
 */
import type { AdminCourseListRow } from "@/features/admin/admin-course-list-core";

export const adminCourseListFixtures: AdminCourseListRow[] = [
  {
    id: "c-admin-0001-4a11-8a11-000000000001",
    title: "คอร์สภาษาอังกฤษเข้มข้น เตรียมสอบ O-NET/A-Level",
    slug: "english-grammar-intensive",
    thumbnailUrl: "https://cdn.example.com/thumbnails/english-grammar-intensive.jpg",
    published: true,
    teacherName: "สมชาย ใจดี",
    lessonCount: 24,
    enrollmentCount: 48,
  },
  {
    id: "c-admin-0002-4a11-8a11-000000000002",
    title: "คณิตศาสตร์ ม.ปลาย: ตรีโกณมิติและแคลคูลัสเบื้องต้น",
    slug: "high-school-math-trig-calc",
    thumbnailUrl: null,
    published: false,
    teacherName: "วิภาวรรณ เพชรทอง",
    lessonCount: 5,
    enrollmentCount: 0,
  },
  {
    id: "c-admin-0003-4a11-8a11-000000000003",
    title: "เคมีอินทรีย์ ฉบับปูพื้นฐาน",
    slug: "organic-chemistry-foundations",
    thumbnailUrl: null,
    published: true,
    teacherName: "กิตติ รุ่งเรือง",
    lessonCount: 0,
    enrollmentCount: 0,
  },
  {
    id: "c-admin-0004-4a11-8a11-000000000004",
    title:
      "ฟิสิกส์ ม.ปลาย: กลศาสตร์ คลื่น และไฟฟ้าแม่เหล็ก ฉบับติวเข้มสำหรับนักเรียนที่ต้องการสอบเข้ามหาวิทยาลัยสายวิทยาศาสตร์",
    slug: "physics-mechanics-waves-electromagnetism",
    thumbnailUrl: null,
    published: false,
    teacherName: "ปรียานุช ศรีสุข",
    lessonCount: 18,
    enrollmentCount: 6,
  },
  {
    id: "c-admin-0005-4a11-8a11-000000000005",
    title: "ภาษาไทยเพื่อการสื่อสาร: อ่าน เขียน คิดวิเคราะห์",
    slug: "thai-communication-skills",
    thumbnailUrl: "https://cdn.example.com/thumbnails/thai-communication-skills.jpg",
    published: true,
    teacherName: "อรุณี แสงทอง",
    lessonCount: 32,
    enrollmentCount: 1204,
  },
  {
    id: "c-admin-0006-4a11-8a11-000000000006",
    title: "ชีววิทยา: พันธุศาสตร์และวิวัฒนาการ",
    slug: "biology-genetics-evolution",
    thumbnailUrl: null,
    published: false,
    teacherName: "ธนากร วงศ์ไพศาล",
    lessonCount: 3,
    enrollmentCount: 1,
  },
];
