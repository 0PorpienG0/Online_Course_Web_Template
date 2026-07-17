// FROZEN CONTRACT — admin dashboard domain shapes.
//
// This file is the seam between the data layer (dashboard-core / dashboard-data)
// and the four presentational composites (StatTileRow, AttentionPanel,
// LiveNowList, ActivityFeed). Do NOT modify field names/shapes without
// coordinating both sides — subagents build against this in parallel.
//
// Every shape here is a PURE domain type: no Prisma rows leak past the store
// boundary (mirrors get-my-courses.ts / course-roster-core.ts convention).

import type { AdminAction } from "../types";

/**
 * Role-scoped view boundary (decision 1a). Admins see all courses; a teacher
 * sees only courses they own (`Course.teacherId === teacherId`). Derived once
 * from the viewer's real (Prisma) role, then threaded through every query — no
 * lane hand-scopes.
 */
export interface DashboardScope {
  isAdmin: boolean;
  /** The viewing teacher's user id when scoped; null for admins (all courses). */
  teacherId: string | null;
}

/** Inventory counts — the numeric stat tiles (decision 7c: the number IS the content). */
export interface InventoryCounts {
  /** Distinct enrolled students within scope. */
  students: number;
  /** Courses within scope (published + draft). */
  courses: number;
  /** Non-expired enrollments within scope (expiresAt null OR > now). */
  activeEnrollments: number;
}

/**
 * A viewer currently watching — derived from PlaybackLease.lastSeenAt inside the
 * live window (decision 3b: this is the only polled lane). NOTE: PlaybackLease
 * carries no courseId, so within teacher scope this is "enrolled-in-your-courses
 * users with a fresh lease", never a per-course playhead. Accepted limitation.
 */
export interface LiveNowEntry {
  userId: string;
  name: string;
  /** Server timestamp of the most recent heartbeat; drives the "x ago" freshness label. */
  lastSeenAt: Date;
}

/**
 * The needs-attention lane (decision 2d). Five kinds, each a row where the
 * subject's identity is the point (decision 7c). Composed so an ActivityEvent
 * source could never touch this — attention is derived state, not events.
 */
export type AttentionKind =
  | "video_errored" // ContentNode.bunnyStatus errored OR provably-stuck upload
  | "near_cap" // Enrollment.watchSecondsUsed / watchCapSeconds >= NEAR_CAP_RATIO
  | "near_expiry" // Enrollment.expiresAt within NEAR_EXPIRY_MS, not yet expired
  | "never_logged_in" // User.mustChangePassword && never completed first login
  | "draft_course"; // Course.published === false

export interface AttentionItem {
  /** Stable React key, unique across kinds (e.g. `${kind}:${sourceId}`). */
  id: string;
  kind: AttentionKind;
  /** Primary subject — student name / course title / lesson title. */
  title: string;
  /** Optional secondary context (e.g. the course a near-cap enrollment belongs to). */
  context?: string;
  /** Deep-link into the relevant admin surface (decision 4c: every row is a door). Omitted when no surface fits. */
  href?: string;
}

/**
 * The recent-activity feed (decision 2d + F1a/F2a). SYNTHESIZED from existing
 * timestamps only — enrollments (Enrollment.createdAt) and lesson completions
 * (LessonProgress.completedAt). No ActivityEvent table, no lastBeatAt "state"
 * rows. Shaped as actor + verb + object + time so an event source can replace
 * the synthesis later without touching the composite.
 */
export type ActivityKind = "enrolled" | "completed_lesson";

export interface ActivityEntry {
  /** Stable React key. */
  id: string;
  kind: ActivityKind;
  /** The student who acted. */
  actorName: string;
  /** Course title (enrolled) or lesson title (completed_lesson). */
  objectTitle: string;
  /** When it happened; drives relative-time rendering (Thai). */
  at: Date;
}

/** One quick-action on the hub strip (decision 4c), role-scoped via adminSurfacesForRole. */
export interface QuickAction {
  action: AdminAction;
  href: string;
  /** Thai label from ADMIN_COPY.actions[action]. */
  label: string;
}

/** The full server-rendered snapshot (everything except the polled live-now lane). */
export interface DashboardSnapshot {
  scope: DashboardScope;
  counts: InventoryCounts;
  attention: AttentionItem[];
  /** Total attention count before PANEL_ROW_LIMIT truncation (drives "ดูทั้งหมด"). */
  attentionTotal: number;
  activity: ActivityEntry[];
  /** Initial live-now snapshot; the client island re-fetches on LIVE_NOW_POLL_MS. */
  liveNow: LiveNowEntry[];
}
