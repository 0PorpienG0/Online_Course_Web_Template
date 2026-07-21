/**
 * Card — explore zone candidate.
 *
 * VERIFICATION: renders the REAL <CourseCard> in 3 states from kit fixtures
 * — no inline composition. (1) in-progress with no thumbnail (flat
 * placeholder surface), (2) expired, (3) completed.
 *
 * The card consumes the dashboard's `DashboardCourseView` view-model, so
 * these fixtures are that shape. `description` is deliberately still carried
 * in the data but never rendered: the locked card leads with the cover and
 * spends no vertical space on a blurb.
 */

import { CourseCard } from "@/features/course-site/course-card";
import type { DashboardCourseView } from "@/features/dashboard/dashboard-course-view";
import { kitFixtures } from "../_fixtures";

const IN_PROGRESS: DashboardCourseView = {
  slug: "math-inprogress",
  title: kitFixtures.courseTitle,
  description: "ปูพื้นฐานพีชคณิตและตรีโกณมิติ พร้อมแบบฝึกหัดท้ายบท",
  thumbnailUrl: null,
  isExpired: false,
  chapterCount: 4,
  lessonCount: kitFixtures.lessonCount,
  completedCount: 16,
  percentComplete: kitFixtures.completionPercentage, // 16/24 -> 67%
  totalDurationLabel: "5 ชม. 0 นาที",
  nextUp: {
    lessonId: "lesson-17",
    lessonTitle: "อนุพันธ์ของฟังก์ชันตรีโกณมิติ",
    chapterTitle: "บทที่ 3: แคลคูลัสเบื้องต้น",
    label: "Continue",
  },
};

// An expired enrollment has no live "continue" target — the view-model forces
// nextUp to null — and the card drops every progress affordance with it.
const EXPIRED: DashboardCourseView = {
  slug: "math-expired",
  title: kitFixtures.courseTitle,
  description: "สิทธิ์การเข้าถึงหมดอายุแล้ว ติดต่อผู้สอนเพื่อขอต่ออายุ",
  thumbnailUrl: null,
  isExpired: true,
  chapterCount: 4,
  lessonCount: kitFixtures.lessonCount,
  completedCount: 16,
  percentComplete: kitFixtures.completionPercentage,
  totalDurationLabel: "5 ชม. 0 นาที",
  nextUp: null,
};

// A fully-completed course still has a next action: deriveContinueAction
// resumes the last lesson once there is nothing after it.
const COMPLETED: DashboardCourseView = {
  slug: "math-completed",
  title: kitFixtures.courseTitle,
  description: "เรียนจบครบทุกบทเรียนแล้ว",
  thumbnailUrl: null,
  isExpired: false,
  chapterCount: 4,
  lessonCount: kitFixtures.lessonCount,
  completedCount: kitFixtures.lessonCount,
  percentComplete: 100,
  totalDurationLabel: "5 ชม. 0 นาที",
  nextUp: {
    lessonId: "lesson-24",
    lessonTitle: "ข้อสอบเสมือนจริง ชุดที่ 3",
    chapterTitle: "บทที่ 4: ตะลุยโจทย์",
    label: "Continue",
  },
};

export default function CardCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: สถานะของการ์ดคอร์ส — กำลังเรียน, หมดอายุ, เรียนจบแล้ว
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <CourseCard view={IN_PROGRESS} />
        <CourseCard view={EXPIRED} />
        <CourseCard view={COMPLETED} />
      </div>
    </div>
  );
}
