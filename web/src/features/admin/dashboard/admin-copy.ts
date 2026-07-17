// FROZEN Thai admin glossary — the admin-side Thai beachhead (design decision 6a).
// Approved by the user 2026-07-17. This is the ONE home for admin Thai copy; every
// later admin page reuses these renderings. Do not coin ad-hoc Thai for these
// concepts elsewhere. Quick-action labels are Thai-only (approved).
//
// Numbers are NEVER stored here — user-facing numbers render in the body sans with
// tabular-nums at the component (DESIGN.md hard rule), not as pre-formatted strings.
//
// empty.*.description is DRAFT: written to satisfy shared/ui/empty-state.tsx's
// required `description` prop when this glossary was ported onto ui-redesign
// (that primitive's contract has no optional-description case, unlike the
// title-only EmptyState this admin dashboard was originally built against).
// Everything else here carries the original 2026-07-17 approval.

import type { AdminAction } from "../types";

export const ADMIN_COPY = {
  /** Dashboard page title / heading. */
  dashboardTitle: "ภาพรวม",

  /** Inventory stat-tile labels. */
  inventory: {
    students: "นักเรียน",
    courses: "คอร์ส",
    activeEnrollments: "การลงทะเบียนที่ใช้งานอยู่",
  },

  /** Panel headings. */
  panels: {
    liveNow: "กำลังรับชมอยู่",
    attention: "ต้องดำเนินการ",
    activity: "กิจกรรมล่าสุด",
  },

  /** Activity-feed verbs (actor + verb + object). */
  activity: {
    enrolled: "ลงทะเบียนเรียน",
    completedLesson: "เรียนจบบทเรียน",
  },

  /** Needs-attention row labels, keyed by AttentionKind. */
  attention: {
    video_errored: "วิดีโอผิดพลาด",
    near_cap: "ใกล้ครบเวลารับชม",
    near_expiry: "ใกล้หมดอายุ",
    never_logged_in: "ยังไม่ได้เข้าสู่ระบบ",
    draft_course: "ฉบับร่าง",
  },

  /** Quick-actions strip labels, keyed by AdminAction (Thai-only, approved). */
  actions: {
    createCourse: "คอร์ส",
    enroll: "เพิ่มสิทธิ์",
    register: "สร้างบัญชี",
    revoke: "เพิกถอนสิทธิ์",
    forceRelease: "เซสชันการรับชม",
  } satisfies Partial<Record<AdminAction, string>>,

  /** Overflow affordance on capped panels. */
  viewAll: "ดูทั้งหมด",

  /** Empty-state copy per panel (warm, "what happens here", never blank). */
  empty: {
    liveNow: {
      title: "ยังไม่มีผู้กำลังรับชมในขณะนี้",
      description: "รายชื่อนี้จะอัปเดตเองเมื่อมีนักเรียนเริ่มดูวิดีโอ",
    },
    attention: {
      title: "ไม่มีรายการที่ต้องดำเนินการ",
      description: "ทุกอย่างเรียบร้อยดี ไม่มีอะไรต้องจัดการตอนนี้",
    },
    activity: {
      title: "ยังไม่มีกิจกรรม",
      description: "เมื่อมีการลงทะเบียนเรียนหรือเรียนจบบทเรียน รายการจะปรากฏที่นี่",
    },
  },

  /** Live-now freshness. The relative time itself is formatted via Intl (th). */
  freshnessPrefix: "อัปเดต",
} as const;
