// Design-system kit board — static fixtures. Plain data only (no JSX), reused
// across the canonical reference zone and the explore zone. Values
// are chosen to stress-test the rules DESIGN.md cares about most:
//   - a long, realistic Thai course title (wrapping stress)
//   - durations as both a display string AND raw numeric seconds
//   - a percentage + a couple of roster/lesson counts (tabular-nums specimens)
//   - a ~90/10 Thai/English bilingual label
//   - exactly one caged machine string (session id) — the only legal
//     font-mono use on the kit board.

export interface KitFixtures {
  /** Long, realistic Thai tutoring-course title — wrapping stress test. */
  courseTitle: string;
  /** ~90% Thai / ~10% English label, the ratio this whole product is built on. */
  bilingualLabel: string;
  /** Pre-formatted duration string, exactly as the player/course-home would show it. */
  durationDisplay: string;
  /** Same duration, raw seconds watched — numeral hard-rule specimen (tabular-nums). */
  durationUsedSeconds: number;
  /** Same duration, raw seconds capped — numeral hard-rule specimen (tabular-nums). */
  durationCapSeconds: number;
  /** Course-completion percentage — numeral hard-rule specimen (tabular-nums). */
  completionPercentage: number;
  /** Roster size for a course — numeral hard-rule specimen (tabular-nums). */
  studentCount: number;
  /** Lesson count for a course — numeral hard-rule specimen (tabular-nums). */
  lessonCount: number;
  /** Caged machine string — the ONLY legal font-mono use on the kit board. */
  sessionId: string;
}

export const kitFixtures: KitFixtures = {
  courseTitle:
    "คอร์สติวเข้มคณิตศาสตร์ ม.ปลาย เตรียมสอบเข้ามหาวิทยาลัย ครบทุกบทเรียน",
  bilingualLabel: "ตั้งค่าการแจ้งเตือน (Notification Settings)",
  durationDisplay: "3.2 / 5.0 ชั่วโมง",
  durationUsedSeconds: 11520,
  durationCapSeconds: 18000,
  completionPercentage: 67,
  studentCount: 128,
  lessonCount: 24,
  sessionId: "a1b2c3d4-e5f6-47ab-89cd-ef0123456789",
};
