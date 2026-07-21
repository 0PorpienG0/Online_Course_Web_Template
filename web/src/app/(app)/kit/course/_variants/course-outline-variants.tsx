/**
 * CourseOutline — LOCKED (Phase 5 pick).
 *
 * The board ran three directions (timeline / dense-index / card-per-chapter).
 * The user picked CARD-PER-CHAPTER ("แบบการ์ดต่อบท") — each chapter its own
 * bordered card, a linear chapter rail, and a per-lesson radial ring. It was
 * promoted to its real home, `@/features/course-site/course-home-outline`
 * (`CourseProgressOutline`), and the two losing directions were deleted. This
 * barrel now exposes the one locked direction so the board keeps rendering it
 * (composed preview + context while WatchBudget is still being decided).
 */
import { CourseProgressOutline } from "@/features/course-site/course-home-outline";

import type { CourseOutlineVariant } from "./types";

export const courseOutlineVariants: CourseOutlineVariant[] = [
  {
    id: "v1",
    name: "แบบการ์ดต่อบท",
    blurb:
      "แยกแต่ละบทเป็นการ์ดของตัวเอง พร้อมวงแหวนความคืบหน้ารายบทเรียน ให้ความรู้สึกหรูหราแบบสตูดิโอ",
    Component: CourseProgressOutline,
  },
];
