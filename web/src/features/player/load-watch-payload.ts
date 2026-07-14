import "server-only";

// T3 — shared watch-payload loader.
//
// The watch page's server render and a future in-place lesson-swap server
// action (T4) both need to re-run the EXACT same lesson-lookup + enrollment
// + coming-soon + outline-derivation gate. Before this extraction that logic
// lived inline in the page component; duplicating it into a second call site
// would risk the two gates drifting apart (e.g. one checking enrollment
// before coming-soon, the other after). This module is the single source of
// truth both call sites consume — `(userId, lessonId)` in, one of four typed
// verdicts out.
//
// Deliberately NOT "use server": this is a plain shared server-side loader,
// not a Server Action endpoint callable from the client. It also does not
// touch requireSession/session — callers own auth and the watermark identity
// (name/email/maskedId/seed), which this loader has no business computing.

import { prisma } from "@/shared/db/client";
import { getActiveEnrollment } from "@/shared/auth/enrollment-guard";
import { enrollmentStore } from "@/features/video-protect/stores";
import { isCoursePreviewer } from "@/features/admin/resolve-previewer.server";
import { deriveWatchRender } from "@/features/course-site/watch-render-core";
import { getCourseOutline } from "@/features/course-site/get-course-outline";
import {
  deriveOutlineSummary,
  flattenLessons,
  formatTotalDuration,
  nextInFlattenedOrder,
  sumKnownDurations,
  type CourseOutline,
  type OutlineSummary,
} from "@/features/player/outline-core";
import { dbChaptersToProps, type Chapter } from "@/features/player/chapters";
import type { NoAccessReason } from "@/features/video-protect/no-access-card";

// ---------------------------------------------------------------------------
// WatchPayload
// ---------------------------------------------------------------------------

export type WatchPayload =
  | { kind: "not_found" }
  | {
      kind: "no_access";
      reason: NoAccessReason;
      /** Course slug — callers build the "back to course" link from this. */
      courseSlug: string;
    }
  | {
      kind: "coming_soon";
      /** Course title/slug — callers render the back-to-course link from these. */
      courseTitle: string;
      courseSlug: string;
    }
  | {
      kind: "ok";
      lessonId: string;
      title: string;
      courseId: string;
      courseTitle: string;
      courseSlug: string;
      initialPositionSeconds: number;
      nextLessonId: string | null;
      chapters: Chapter[];
      outline: CourseOutline;
      showRail: boolean;
      summary: OutlineSummary;
      courseTotal: string | null;
    };

// ---------------------------------------------------------------------------
// loadWatchPayload
// ---------------------------------------------------------------------------

/**
 * Resolve everything the watch page (or a future in-place lesson-swap
 * action) needs to render a given lesson for a given user: existence,
 * enrollment, coming-soon gating, and (on success) the full outline-derived
 * player payload.
 *
 * Order matters and mirrors the pre-extraction page.tsx exactly:
 *   1. Lesson lookup — missing/non-lesson -> "not_found".
 *   2. Enrollment gate — not active -> "no_access" (checked BEFORE
 *      coming-soon so a non-enrolled viewer never learns whether a lesson
 *      has a recorded video).
 *   3. Coming-soon gate — no playable video yet -> "coming_soon".
 *   4. Otherwise -> "ok" with the full outline-derived payload.
 */
export async function loadWatchPayload(
  userId: string,
  lessonId: string,
): Promise<WatchPayload> {
  const lesson = await prisma.contentNode.findUnique({
    where: { id: lessonId },
    select: {
      title: true,
      type: true,
      courseId: true,
      bunnyVideoId: true, // T6 — null = title-only lesson, no video recorded yet
      bunnyStatus: true, // PR-3A — playability gates on === 'finished'
      published: true, // F11 — per-lesson release control
      course: { select: { title: true, slug: true, published: true } }, // F11 — course-level draft boundary
      chapters: {
        orderBy: { startSeconds: "asc" },
        select: { startSeconds: true, title: true },
      },
    },
  });

  if (!lesson || lesson.type !== "lesson") {
    return { kind: "not_found" };
  }

  const access = await getActiveEnrollment(enrollmentStore, userId, lesson.courseId);
  if (!access.ok) {
    return {
      kind: "no_access",
      reason: access.reason,
      courseSlug: lesson.course.slug,
    };
  }

  // F11 — publish/draft access gate. Checked AFTER the enrollment gate (a
  // non-enrolled viewer must still get the "no_access" reason above, never a
  // publish-specific signal — see course-outline-map.ts / dashboard for the
  // rest of the F11 boundary). A draft course hides ALL its lessons
  // regardless of the lesson's own flag; an unpublished lesson is hidden
  // within an otherwise-published course. Both degrade to "not_found" —
  // reusing the existing kind rather than inventing a new one, so
  // switch-lesson-core.ts needs no change.
  // F3 — a course owner/admin may PREVIEW their own draft content through the
  // normal student pipeline. Resolved lazily (only when the content is draft)
  // so published content pays no extra query. When previewing draft content we
  // also surface the course's unpublished lessons in the outline sidebar so the
  // owner can navigate them.
  let includeUnpublished = false;
  if (!lesson.course.published || !lesson.published) {
    const previewer = await isCoursePreviewer(userId, lesson.courseId);
    if (!previewer) {
      return { kind: "not_found" };
    }
    includeUnpublished = true;
  }

  // T6 — enrolled but the lesson has no recorded, playable video yet (PR-3
  // hasn't finished uploading/transcoding it on Bunny). Checked AFTER the
  // enrollment gate so a non-enrolled viewer always sees "no_access" first,
  // never leaking whether the lesson has a video.
  if (
    deriveWatchRender({
      bunnyVideoId: lesson.bunnyVideoId,
      bunnyStatus: lesson.bunnyStatus,
    }) === "coming_soon"
  ) {
    return {
      kind: "coming_soon",
      courseTitle: lesson.course.title,
      courseSlug: lesson.course.slug,
    };
  }

  // Resume point + "up next" come from LessonProgress (D5) via the shared
  // getCourseOutline loader (D8) — the same outline shape feeds the course
  // detail page's sidebar, so reusing it here keeps both call sites DRY.
  const outline = await getCourseOutline(lesson.courseId, userId, includeUnpublished);

  // lesson.courseId is a required, cascading FK (ContentNode.course), so the
  // course this lesson belongs to is guaranteed to exist — getCourseOutline
  // returning null here would mean the DB lost referential integrity between
  // the findUnique above and this call. Degrade to "not_found" rather than
  // asserting a non-null outline we can't actually produce.
  if (!outline) {
    return { kind: "not_found" };
  }

  // Flatten the outline once for the resume-position lookup and the
  // sidebar-rail gate below. (nextInFlattenedOrder re-derives its own order
  // internally; that cost is negligible at course sizes.)
  const flat = flattenLessons(outline);
  const initialPositionSeconds =
    flat.find((l) => l.id === lessonId)?.progress.positionSeconds ?? 0;
  const nextLessonId = nextInFlattenedOrder(outline, lessonId);

  // Rail only makes sense with an outline of >=2 lessons — a single-lesson
  // course has nothing useful to browse, so it stays single-column.
  const showRail = flat.length >= 2;
  const summary = deriveOutlineSummary(outline);
  const courseTotal = formatTotalDuration(sumKnownDurations(flat));

  return {
    kind: "ok",
    lessonId,
    title: lesson.title,
    courseId: lesson.courseId,
    courseTitle: lesson.course.title,
    courseSlug: lesson.course.slug,
    initialPositionSeconds,
    nextLessonId,
    chapters: dbChaptersToProps(lesson.chapters),
    outline,
    showRail,
    summary,
    courseTotal,
  };
}
