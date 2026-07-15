/**
 * Card — explore zone candidate.
 *
 * VERIFICATION: renders the REAL <CourseCard> in 3 states from kit fixtures
 * — no inline composition. (1) in-progress with no thumbnail (flat
 * placeholder surface), (2) expired, (3) completed.
 */

import { CourseCard, type CourseCardData } from "@/features/course-site/course-card";
import { kitFixtures } from "../_fixtures";

const IN_PROGRESS: CourseCardData = {
  slug: "math-inprogress",
  title: kitFixtures.courseTitle,
  description: "ปูพื้นฐานพีชคณิตและตรีโกณมิติ พร้อมแบบฝึกหัดท้ายบท",
  thumbnailUrl: null,
  progress: { completedCount: 16, total: kitFixtures.lessonCount },
};

const EXPIRED: CourseCardData = {
  slug: "math-expired",
  title: kitFixtures.courseTitle,
  description: "สิทธิ์การเข้าถึงหมดอายุแล้ว ติดต่อผู้สอนเพื่อขอต่ออายุ",
  thumbnailUrl: null,
  isExpired: true,
};

const COMPLETED: CourseCardData = {
  slug: "math-completed",
  title: kitFixtures.courseTitle,
  description: "เรียนจบครบทุกบทเรียนแล้ว",
  thumbnailUrl: null,
  progress: { completedCount: kitFixtures.lessonCount, total: kitFixtures.lessonCount },
};

export default function CardCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: สถานะของการ์ดคอร์ส — กำลังเรียน, หมดอายุ, เรียนจบแล้ว
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <CourseCard course={IN_PROGRESS} />
        <CourseCard course={EXPIRED} />
        <CourseCard course={COMPLETED} />
      </div>
    </div>
  );
}
