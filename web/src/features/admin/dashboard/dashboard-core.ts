// PURE decision logic for the admin dashboard data layer. No I/O, no
// "server-only" — unit-tested with in-memory data (mirrors course-roster-core.ts).
// dashboard-data.ts is the thin wiring layer that resolves the real role,
// calls the DashboardStore, and assembles the DashboardSnapshot through the
// functions below.

import type { Role } from "../types";
import { NEAR_CAP_RATIO, NEAR_EXPIRY_MS, PANEL_ROW_LIMIT } from "./constants";
import type { ActivityEntry, AttentionItem, DashboardScope } from "./types";

// ---------------------------------------------------------------------------
// Scope resolution (decision 1a).
// ---------------------------------------------------------------------------

/**
 * Derive the role-scoped view boundary from the viewer's authoritative role.
 * `admin` sees everything (teacherId: null); every other role — including a
 * mis-gated `student` or a missing (`null`) role — is scoped to their own
 * userId as a teacherId. That's defense-in-depth only: a student's id never
 * matches any `Course.teacherId`, so a scoped query returns empty rather than
 * leaking data. The real gate is the caller having already checked staff
 * access before reaching the dashboard at all.
 */
export function resolveDashboardScope(role: Role | null, viewerId: string): DashboardScope {
  if (role === "admin") {
    return { isAdmin: true, teacherId: null };
  }
  return { isAdmin: false, teacherId: viewerId };
}

// ---------------------------------------------------------------------------
// Activity feed (decision 2d) — synthesized from enrollment + completion
// timestamps, no ActivityEvent table.
// ---------------------------------------------------------------------------

/** Raw source row shared by both the enrollment and completion feeds. */
export interface ActivitySourceRow {
  id: string;
  actorName: string;
  objectTitle: string;
  at: Date;
}

/**
 * Tag each source row with its ActivityKind, merge, sort newest-first, and
 * truncate to `limit`. Each entry's id is kind-prefixed so it stays a stable,
 * collision-free React key even though enrollment ids and completion ids are
 * drawn from different Prisma tables.
 */
export function buildActivityFeed(
  enrollments: ActivitySourceRow[],
  completions: ActivitySourceRow[],
  limit: number,
): ActivityEntry[] {
  const tagged: ActivityEntry[] = [
    ...enrollments.map((e) => ({
      id: `enrolled:${e.id}`,
      kind: "enrolled" as const,
      actorName: e.actorName,
      objectTitle: e.objectTitle,
      at: e.at,
    })),
    ...completions.map((c) => ({
      id: `completed_lesson:${c.id}`,
      kind: "completed_lesson" as const,
      actorName: c.actorName,
      objectTitle: c.objectTitle,
      at: c.at,
    })),
  ];

  tagged.sort((a, b) => b.at.getTime() - a.at.getTime());

  return tagged.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Needs-attention classification (decision 2d) — five kinds, precise
// thresholds applied here (the pure logic worth testing).
// ---------------------------------------------------------------------------

export interface ErroredVideoSource {
  id: string;
  title: string;
  courseId: string;
}

export interface CappedEnrollmentSource {
  id: string;
  studentName: string;
  courseTitle: string;
  watchSecondsUsed: number;
  watchCapSeconds: number;
}

export interface ExpiringEnrollmentSource {
  id: string;
  studentName: string;
  courseTitle: string;
  expiresAt: Date;
}

export interface NeverLoggedInSource {
  id: string;
  name: string;
}

export interface DraftCourseSource {
  id: string;
  title: string;
}

/** Raw, unfiltered candidate rows for every attention kind. The store's job
 * is a coarse fetch (e.g. "not yet expired"); classifyAttention applies the
 * exact NEAR_CAP_RATIO / NEAR_EXPIRY_MS thresholds. */
export interface AttentionSources {
  erroredVideos: ErroredVideoSource[];
  cappedEnrollments: CappedEnrollmentSource[];
  expiringEnrollments: ExpiringEnrollmentSource[];
  neverLoggedIn: NeverLoggedInSource[];
  draftCourses: DraftCourseSource[];
}

export interface ClassifyAttentionResult {
  items: AttentionItem[];
  total: number;
}

/**
 * Classify every raw candidate row into an AttentionItem, in kind-severity
 * order (video_errored, near_expiry, near_cap, never_logged_in,
 * draft_course), then truncate to PANEL_ROW_LIMIT. `total` is the full
 * qualifying count before truncation (drives the "ดูทั้งหมด" overflow).
 */
export function classifyAttention(sources: AttentionSources, now: Date): ClassifyAttentionResult {
  const nowMs = now.getTime();
  const items: AttentionItem[] = [];

  for (const v of sources.erroredVideos) {
    items.push({
      id: `video_errored:${v.id}`,
      kind: "video_errored",
      title: v.title,
      href: `/admin/courses/${v.courseId}`,
    });
  }

  for (const e of sources.expiringEnrollments) {
    const expiresMs = e.expiresAt.getTime();
    const isFuture = expiresMs > nowMs;
    const withinWindow = expiresMs - nowMs <= NEAR_EXPIRY_MS;
    if (isFuture && withinWindow) {
      items.push({
        id: `near_expiry:${e.id}`,
        kind: "near_expiry",
        title: e.studentName,
        context: e.courseTitle,
        href: "/admin/enroll",
      });
    }
  }

  for (const c of sources.cappedEnrollments) {
    if (c.watchCapSeconds > 0 && c.watchSecondsUsed / c.watchCapSeconds >= NEAR_CAP_RATIO) {
      items.push({
        id: `near_cap:${c.id}`,
        kind: "near_cap",
        title: c.studentName,
        context: c.courseTitle,
        href: "/admin/enroll",
      });
    }
  }

  for (const u of sources.neverLoggedIn) {
    items.push({
      id: `never_logged_in:${u.id}`,
      kind: "never_logged_in",
      title: u.name,
      href: "/admin/revoke",
    });
  }

  for (const d of sources.draftCourses) {
    items.push({
      id: `draft_course:${d.id}`,
      kind: "draft_course",
      title: d.title,
      href: `/admin/courses/${d.id}`,
    });
  }

  return { items: items.slice(0, PANEL_ROW_LIMIT), total: items.length };
}
