import { describe, expect, it } from "vitest";

import { NEAR_CAP_RATIO, NEAR_EXPIRY_MS, PANEL_ROW_LIMIT } from "./constants";
import {
  buildActivityFeed,
  classifyAttention,
  resolveDashboardScope,
  type AttentionSources,
} from "./dashboard-core";

describe("resolveDashboardScope", () => {
  it("admin -> isAdmin true, teacherId null", () => {
    expect(resolveDashboardScope("admin", "viewer-1")).toEqual({
      isAdmin: true,
      teacherId: null,
    });
  });

  it("teacher -> isAdmin false, teacherId = viewerId", () => {
    expect(resolveDashboardScope("teacher", "viewer-1")).toEqual({
      isAdmin: false,
      teacherId: "viewer-1",
    });
  });

  it("student -> isAdmin false, teacherId = viewerId (defense-in-depth, matches no course)", () => {
    expect(resolveDashboardScope("student", "viewer-1")).toEqual({
      isAdmin: false,
      teacherId: "viewer-1",
    });
  });

  it("null role -> isAdmin false, teacherId = viewerId (defense-in-depth)", () => {
    expect(resolveDashboardScope(null, "viewer-1")).toEqual({
      isAdmin: false,
      teacherId: "viewer-1",
    });
  });
});

describe("buildActivityFeed", () => {
  const t = (iso: string) => new Date(iso);

  it("tags enrollments as 'enrolled' and completions as 'completed_lesson'", () => {
    const feed = buildActivityFeed(
      [{ id: "e1", actorName: "Alice", objectTitle: "Course A", at: t("2026-07-17T10:00:00Z") }],
      [{ id: "c1", actorName: "Bob", objectTitle: "Lesson 1", at: t("2026-07-17T09:00:00Z") }],
      10,
    );

    expect(feed).toHaveLength(2);
    expect(feed[0]).toMatchObject({ kind: "enrolled", actorName: "Alice", objectTitle: "Course A" });
    expect(feed[1]).toMatchObject({ kind: "completed_lesson", actorName: "Bob", objectTitle: "Lesson 1" });
  });

  it("gives each entry a stable, kind-prefixed id", () => {
    const feed = buildActivityFeed(
      [{ id: "same-id", actorName: "Alice", objectTitle: "Course A", at: t("2026-07-17T10:00:00Z") }],
      [{ id: "same-id", actorName: "Bob", objectTitle: "Lesson 1", at: t("2026-07-17T09:00:00Z") }],
      10,
    );

    expect(feed[0].id).toBe("enrolled:same-id");
    expect(feed[1].id).toBe("completed_lesson:same-id");
    // Even with colliding source ids, the prefixed keys are unique.
    expect(new Set(feed.map((f) => f.id)).size).toBe(2);
  });

  it("merges both sources and sorts by `at` descending", () => {
    const feed = buildActivityFeed(
      [
        { id: "e1", actorName: "Alice", objectTitle: "Course A", at: t("2026-07-17T08:00:00Z") },
        { id: "e2", actorName: "Carol", objectTitle: "Course B", at: t("2026-07-17T12:00:00Z") },
      ],
      [{ id: "c1", actorName: "Bob", objectTitle: "Lesson 1", at: t("2026-07-17T10:00:00Z") }],
      10,
    );

    expect(feed.map((f) => f.id)).toEqual(["enrolled:e2", "completed_lesson:c1", "enrolled:e1"]);
  });

  it("truncates to `limit`, keeping the newest entries", () => {
    const feed = buildActivityFeed(
      [
        { id: "e1", actorName: "Alice", objectTitle: "Course A", at: t("2026-07-17T08:00:00Z") },
        { id: "e2", actorName: "Carol", objectTitle: "Course B", at: t("2026-07-17T12:00:00Z") },
        { id: "e3", actorName: "Dave", objectTitle: "Course C", at: t("2026-07-17T14:00:00Z") },
      ],
      [],
      2,
    );

    expect(feed).toHaveLength(2);
    expect(feed.map((f) => f.id)).toEqual(["enrolled:e3", "enrolled:e2"]);
  });
});

describe("classifyAttention", () => {
  const now = new Date("2026-07-17T12:00:00Z");

  const emptySources: AttentionSources = {
    erroredVideos: [],
    cappedEnrollments: [],
    expiringEnrollments: [],
    neverLoggedIn: [],
    draftCourses: [],
  };

  it("returns empty items + total 0 for no qualifying rows", () => {
    expect(classifyAttention(emptySources, now)).toEqual({ items: [], total: 0 });
  });

  describe("near_cap boundary", () => {
    it("includes a row exactly at NEAR_CAP_RATIO", () => {
      const watchCapSeconds = 1000;
      const watchSecondsUsed = watchCapSeconds * NEAR_CAP_RATIO;
      const { items } = classifyAttention(
        {
          ...emptySources,
          cappedEnrollments: [
            { id: "en1", studentName: "Alice", courseTitle: "Course A", watchSecondsUsed, watchCapSeconds },
          ],
        },
        now,
      );

      expect(items).toEqual([
        {
          id: "near_cap:en1",
          kind: "near_cap",
          title: "Alice",
          context: "Course A",
          href: "/admin/enroll",
        },
      ]);
    });

    it("excludes a row just below NEAR_CAP_RATIO", () => {
      const watchCapSeconds = 1000;
      const watchSecondsUsed = watchCapSeconds * NEAR_CAP_RATIO - 1;
      const { items, total } = classifyAttention(
        {
          ...emptySources,
          cappedEnrollments: [
            { id: "en1", studentName: "Alice", courseTitle: "Course A", watchSecondsUsed, watchCapSeconds },
          ],
        },
        now,
      );

      expect(items).toEqual([]);
      expect(total).toBe(0);
    });

    it("includes an over-cap row (ratio >= 1)", () => {
      const { items } = classifyAttention(
        {
          ...emptySources,
          cappedEnrollments: [
            {
              id: "en1",
              studentName: "Alice",
              courseTitle: "Course A",
              watchSecondsUsed: 1200,
              watchCapSeconds: 1000,
            },
          ],
        },
        now,
      );

      expect(items).toHaveLength(1);
      expect(items[0].kind).toBe("near_cap");
    });

    it("excludes a zero-cap row (guards against divide-by-zero)", () => {
      const { items } = classifyAttention(
        {
          ...emptySources,
          cappedEnrollments: [
            { id: "en1", studentName: "Alice", courseTitle: "Course A", watchSecondsUsed: 0, watchCapSeconds: 0 },
          ],
        },
        now,
      );

      expect(items).toEqual([]);
    });
  });

  describe("near_expiry boundary", () => {
    it("includes a row exactly at NEAR_EXPIRY_MS ahead of now", () => {
      const expiresAt = new Date(now.getTime() + NEAR_EXPIRY_MS);
      const { items } = classifyAttention(
        {
          ...emptySources,
          expiringEnrollments: [{ id: "en1", studentName: "Alice", courseTitle: "Course A", expiresAt }],
        },
        now,
      );

      expect(items).toEqual([
        {
          id: "near_expiry:en1",
          kind: "near_expiry",
          title: "Alice",
          context: "Course A",
          href: "/admin/enroll",
        },
      ]);
    });

    it("excludes a row just past NEAR_EXPIRY_MS ahead of now", () => {
      const expiresAt = new Date(now.getTime() + NEAR_EXPIRY_MS + 1);
      const { items } = classifyAttention(
        {
          ...emptySources,
          expiringEnrollments: [{ id: "en1", studentName: "Alice", courseTitle: "Course A", expiresAt }],
        },
        now,
      );

      expect(items).toEqual([]);
    });

    it("excludes a row that has already expired (expiresAt <= now)", () => {
      const expiresAt = new Date(now.getTime());
      const { items } = classifyAttention(
        {
          ...emptySources,
          expiringEnrollments: [{ id: "en1", studentName: "Alice", courseTitle: "Course A", expiresAt }],
        },
        now,
      );

      expect(items).toEqual([]);
    });

    it("excludes a row that expired in the past", () => {
      const expiresAt = new Date(now.getTime() - 1000);
      const { items } = classifyAttention(
        {
          ...emptySources,
          expiringEnrollments: [{ id: "en1", studentName: "Alice", courseTitle: "Course A", expiresAt }],
        },
        now,
      );

      expect(items).toEqual([]);
    });
  });

  it("maps video_errored to /admin/courses/:courseId", () => {
    const { items } = classifyAttention(
      { ...emptySources, erroredVideos: [{ id: "v1", title: "Lesson 1", courseId: "course-1" }] },
      now,
    );

    expect(items).toEqual([
      { id: "video_errored:v1", kind: "video_errored", title: "Lesson 1", href: "/admin/courses/course-1" },
    ]);
  });

  it("maps draft_course to /admin/courses/:courseId", () => {
    const { items } = classifyAttention(
      { ...emptySources, draftCourses: [{ id: "course-2", title: "Draft Course" }] },
      now,
    );

    expect(items).toEqual([
      { id: "draft_course:course-2", kind: "draft_course", title: "Draft Course", href: "/admin/courses/course-2" },
    ]);
  });

  it("maps never_logged_in to /admin/revoke", () => {
    const { items } = classifyAttention(
      { ...emptySources, neverLoggedIn: [{ id: "u1", name: "Student One" }] },
      now,
    );

    expect(items).toEqual([
      { id: "never_logged_in:u1", kind: "never_logged_in", title: "Student One", href: "/admin/revoke" },
    ]);
  });

  it("orders qualifying items by kind severity: video_errored, near_expiry, near_cap, never_logged_in, draft_course", () => {
    const { items } = classifyAttention(
      {
        erroredVideos: [{ id: "v1", title: "Lesson 1", courseId: "course-1" }],
        cappedEnrollments: [
          { id: "en1", studentName: "Alice", courseTitle: "Course A", watchSecondsUsed: 950, watchCapSeconds: 1000 },
        ],
        expiringEnrollments: [
          {
            id: "en2",
            studentName: "Bob",
            courseTitle: "Course B",
            expiresAt: new Date(now.getTime() + 1000),
          },
        ],
        neverLoggedIn: [{ id: "u1", name: "Student One" }],
        draftCourses: [{ id: "course-2", title: "Draft Course" }],
      },
      now,
    );

    expect(items.map((i) => i.kind)).toEqual([
      "video_errored",
      "near_expiry",
      "near_cap",
      "never_logged_in",
      "draft_course",
    ]);
  });

  it("total reflects the full qualifying count while items is truncated to PANEL_ROW_LIMIT", () => {
    const draftCourses = Array.from({ length: PANEL_ROW_LIMIT + 3 }, (_, i) => ({
      id: `course-${i}`,
      title: `Draft ${i}`,
    }));

    const { items, total } = classifyAttention({ ...emptySources, draftCourses }, now);

    expect(total).toBe(PANEL_ROW_LIMIT + 3);
    expect(items).toHaveLength(PANEL_ROW_LIMIT);
  });
});
