import { CourseHeader } from "@/features/course-site/course-home-header";

import type { CourseHeaderVariant } from "./types";

// ─────────────────────────────────────────────────────────────────────────
// CourseHeader — LOCKED (round-4 pick).
//
// The round-4 board ran three visual languages (stat tiles / icon rows /
// featured panel). The user picked ICON ROWS — a calm spec sheet where one
// hairline monochrome glyph anchors each fact. It was promoted to its real
// home, `@/features/course-site/course-home-header`, and the two losing
// languages were deleted. This barrel now exposes the one locked language so
// the board keeps rendering it (for the composed preview, and as context while
// the WatchBudget language is still being decided).
// ─────────────────────────────────────────────────────────────────────────

export const courseHeaderVariants: CourseHeaderVariant[] = [
  {
    id: "v1",
    name: "แถวข้อมูลนำด้วยไอคอน",
    blurb:
      "ทุกข้อเท็จจริงเรียงเป็นแถวสเปกชีต นำด้วยไอคอนเส้นบางสีเดียวทางซ้าย — ไม่มีกรอบการ์ด ไม่มีพื้นสี ลำดับไอคอนคือโครงสร้างทั้งหมด",
    Component: CourseHeader,
  },
];
