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

  /**
   * Field/action labels shared verbatim across the enroll/register/revoke
   * CRUD pages (search box, password reset/invite, "no results"). Extracted
   * here instead of duplicated per page so the same concept never drifts
   * into two different Thai renderings.
   */
  common: {
    searchPlaceholder: "ค้นหาด้วยชื่อหรืออีเมล",
    searchButton: "ค้นหา",
    searching: "กำลังค้นหา…",
    noResults: {
      title: "ไม่พบนักเรียน",
      description: "ลองค้นหาด้วยชื่อหรืออีเมลอื่น",
    },
    copyLabel: "คัดลอก",
    copyPasswordAria: "คัดลอกรหัสผ่าน",
    resetPasswordLabel: "ตั้งรหัสผ่านใหม่",
    resettingPassword: "กำลังตั้งรหัสผ่านใหม่…",
    inviteMessageLabel: "ข้อความเชิญเข้าใช้งาน",
    copyInviteLabel: "คัดลอกข้อความเชิญ",
    enrollIntoCourseLabel: "เพิ่มสิทธิ์เข้าคอร์ส",
    noCoursesToEnroll: "ยังไม่มีคอร์สให้ลงทะเบียน",
    enrollButton: "เพิ่มสิทธิ์",
    enrolling: "กำลังเพิ่มสิทธิ์…",
    enrolledMessage: "เพิ่มสิทธิ์แล้ว",
    alreadyEnrolledMessage: "มีสิทธิ์อยู่แล้ว",
  },

  /** Per-page copy for the enroll/register/revoke/leases CRUD surfaces. */
  pages: {
    enroll: {
      title: "เพิ่มสิทธิ์เข้าเรียน",
      subtitle: "ให้สิทธิ์นักเรียนเข้าถึงคอร์ส ทีละคนหรือพร้อมกันหลายคน",
      emptyCourses: {
        title: "ยังไม่มีคอร์สให้ลงทะเบียน",
        description: "คุณยังไม่ได้สอนคอร์สใด สร้างคอร์สก่อนเพิ่มสิทธิ์นักเรียน",
      },
      courseLabel: "คอร์ส",
      findStudentsLabel: "ค้นหานักเรียน",
      selectedStudentsLabel: "นักเรียนที่เลือก",
      removeAriaPrefix: "ลบ",
      capHoursLabel: "เพดานเวลาดู (ชั่วโมง)",
      durationDaysLabel: "ระยะเวลาการเข้าถึง (วัน)",
      courseDefaultPlaceholder: "ค่าเริ่มต้นของคอร์ส",
      submitPrefix: "เพิ่มสิทธิ์นักเรียน",
      submitSuffix: "คน",
      submitting: "กำลังเพิ่มสิทธิ์…",
      resultEnrolledLabel: "เพิ่มสิทธิ์สำเร็จ",
      resultAlreadyEnrolledLabel: "มีสิทธิ์อยู่แล้ว",
      resultFailedLabel: "ไม่สำเร็จ",
      reasons: {
        not_staff: "คุณไม่มีสิทธิ์เพิ่มนักเรียนเข้าคอร์ส",
        not_owner: "คุณเพิ่มสิทธิ์ได้เฉพาะคอร์สที่คุณสอนเท่านั้น",
        course_not_found: "ไม่พบคอร์สนี้แล้ว",
        invalid_override: "เพดานเวลาดูและระยะเวลาต้องเป็นศูนย์หรือมากกว่า",
      },
    },
    register: {
      title: "สร้างบัญชีนักเรียน",
      subtitle: "สร้างบัญชีนักเรียนใหม่และแจ้งรหัสผ่านชั่วคราว",
      nameLabel: "ชื่อ",
      emailLabel: "อีเมล",
      submitLabel: "สร้างบัญชี",
      submitting: "กำลังสร้างบัญชี…",
      successIntro:
        "สร้างบัญชีสำเร็จ — แจ้งรหัสผ่านชั่วคราวนี้ทันที ระบบจะไม่แสดงอีก",
      reasons: {
        not_staff: "คุณไม่มีสิทธิ์สร้างบัญชีนักเรียน",
        email_in_use: "อีเมลนี้ถูกใช้ลงทะเบียนแล้ว",
        invalid_input: "กรอกชื่อและอีเมลที่ถูกต้อง",
        course_not_found: "ไม่พบคอร์สนี้แล้ว",
        invalid_override: "เพดานเวลาดูและระยะเวลาต้องเป็นศูนย์หรือมากกว่า",
      },
    },
    revoke: {
      title: "เพิกถอนสิทธิ์",
      subtitle: "ค้นหานักเรียนแล้วเพิกถอนสิทธิ์เข้าคอร์ส",
      findStudentLabel: "ค้นหานักเรียน",
      noCoursesToRevoke: "ไม่มีคอร์สให้เพิกถอนสิทธิ์",
      noCoursesToRevokeDescription: "ทุกอย่างเรียบร้อยดี ไม่มีอะไรต้องจัดการตอนนี้",
      loadingCourses: "กำลังโหลดคอร์ส…",
      expiresPrefix: "หมดอายุ",
      revokeButton: "เพิกถอนสิทธิ์",
      revoking: "กำลังเพิกถอนสิทธิ์…",
      revokedMessagePrefix: "เพิกถอนสิทธิ์เข้าคอร์ส",
      revokedMessageSuffix: "แล้ว",
      reasons: {
        not_staff: "คุณไม่มีสิทธิ์เพิกถอนสิทธิ์เข้าคอร์ส",
        not_owner: "คุณเพิกถอนสิทธิ์ได้เฉพาะคอร์สที่คุณสอนเท่านั้น",
      },
    },
    leases: {
      title: "เซสชันการรับชมที่ใช้งานอยู่",
      subtitle: "ปลดล็อกเซสชันที่ค้างไว้ เพื่อให้นักเรียนเริ่มรับชมใหม่ได้",
      empty: {
        title: "ยังไม่มีเซสชันการรับชม",
        description: "รายการนี้จะแสดงเมื่อมีนักเรียนกำลังรับชมวิดีโอ",
      },
      lastSeenPrefix: "เข้าใช้งานล่าสุด",
      releaseButton: "ปลดล็อก",
      releasing: "กำลังปลดล็อก…",
      releaseErrorPrefix: "ปลดล็อกไม่สำเร็จ",
      reasons: {
        // forceRelease is admin-only regardless of course ownership
        // (capabilities.ts truth table), so "not_owner" never reaches this
        // action — only not_staff needs a mapping beyond the shared
        // authzReasonCopy base (unauthorized/admin_only).
        not_staff: "คุณไม่มีสิทธิ์ปลดล็อกเซสชันการรับชม",
      },
    },
  },
} as const;
