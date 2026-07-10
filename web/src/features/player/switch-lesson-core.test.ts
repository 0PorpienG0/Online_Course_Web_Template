import { describe, it, expect } from "vitest";
import {
  mapWatchPayloadToSwitchResult,
  type SwitchLessonResult,
} from "./switch-lesson-core";
import type { WatchPayload } from "./load-watch-payload";
import type { CourseOutline } from "./outline-core";

// T4 — switch-lesson-core unit tests.
// Default node environment (pure function tests — no Prisma, no cookies).
//
// Acceptance criteria:
//   AC1: kind "not_found" -> { ok:false, reason:"not_found" }.
//   AC2: kind "no_access" -> { ok:false, reason:"no_access" }.
//   AC3: kind "coming_soon" -> { ok:false, reason:"coming_soon" }.
//   AC4: kind "ok" -> { ok:true, ...all required fields forwarded from the payload }.
//   AC5: mapWatchPayloadToSwitchResult never produces reason:"error" (that
//        branch only exists in the action's catch, not in this pure mapper).

// ── Fixtures ─────────────────────────────────────────────────────────────────

const outlineFixture: CourseOutline = {
  courseId: "course-1",
  slug: "testing-101",
  title: "Testing 101",
  description: null,
  chapters: [
    {
      id: "chapter-1",
      title: "Chapter 1",
      order: 0,
      lessons: [
        {
          id: "lesson-1",
          title: "Intro to Testing",
          order: 0,
          durationSeconds: 120,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 42, completed: false, updatedAt: null },
        },
        {
          id: "lesson-2",
          title: "Second Lesson",
          order: 1,
          durationSeconds: 180,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 0, completed: false, updatedAt: null },
        },
      ],
    },
  ],
};

const okPayload: WatchPayload = {
  kind: "ok",
  lessonId: "lesson-1",
  title: "Intro to Testing",
  courseId: "course-1",
  courseTitle: "Testing 101",
  courseSlug: "testing-101",
  initialPositionSeconds: 42,
  nextLessonId: "lesson-2",
  chapters: [{ start: 0, title: "Intro" }],
  outline: outlineFixture,
  showRail: true,
  summary: { completedCount: 0, total: 2, continueLessonId: null },
  courseTotal: "5m",
};

// ── not_found ────────────────────────────────────────────────────────────────

describe("mapWatchPayloadToSwitchResult", () => {
  it("AC1 — kind 'not_found' -> { ok:false, reason:'not_found' }", () => {
    const payload: WatchPayload = { kind: "not_found" };
    const result = mapWatchPayloadToSwitchResult(payload);
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  // ── no_access ────────────────────────────────────────────────────────────────

  it("AC2 — kind 'no_access' -> { ok:false, reason:'no_access' }", () => {
    const payload: WatchPayload = {
      kind: "no_access",
      reason: "expired",
      courseSlug: "testing-101",
    };
    const result = mapWatchPayloadToSwitchResult(payload);
    expect(result).toEqual({ ok: false, reason: "no_access" });
  });

  it("AC2 — kind 'no_access' collapses every NoAccessReason to the same client reason", () => {
    const reasons: WatchPayload[] = [
      { kind: "no_access", reason: "none", courseSlug: "s" },
      { kind: "no_access", reason: "expired", courseSlug: "s" },
      { kind: "no_access", reason: "capped", courseSlug: "s" },
    ];
    for (const payload of reasons) {
      expect(mapWatchPayloadToSwitchResult(payload)).toEqual({
        ok: false,
        reason: "no_access",
      });
    }
  });

  // ── coming_soon ──────────────────────────────────────────────────────────────

  it("AC3 — kind 'coming_soon' -> { ok:false, reason:'coming_soon' }", () => {
    const payload: WatchPayload = {
      kind: "coming_soon",
      courseTitle: "Testing 101",
      courseSlug: "testing-101",
    };
    const result = mapWatchPayloadToSwitchResult(payload);
    expect(result).toEqual({ ok: false, reason: "coming_soon" });
  });

  // ── ok ───────────────────────────────────────────────────────────────────────

  it("AC4 — kind 'ok' -> { ok:true, ... } forwarding all required fields", () => {
    const result = mapWatchPayloadToSwitchResult(okPayload);

    const expected: SwitchLessonResult = {
      ok: true,
      lessonId: "lesson-1",
      title: "Intro to Testing",
      initialPositionSeconds: 42,
      nextLessonId: "lesson-2",
      chapters: [{ start: 0, title: "Intro" }],
      outline: outlineFixture,
      summary: { completedCount: 0, total: 2, continueLessonId: null },
      courseTotal: "5m",
    };

    expect(result).toEqual(expected);
  });

  it("AC4 — 'ok' result does not leak courseId/courseTitle/courseSlug/showRail (not part of SwitchLessonResult)", () => {
    const result = mapWatchPayloadToSwitchResult(okPayload);
    expect(result).not.toHaveProperty("courseId");
    expect(result).not.toHaveProperty("courseTitle");
    expect(result).not.toHaveProperty("courseSlug");
    expect(result).not.toHaveProperty("showRail");
  });

  it("AC4 — nextLessonId null (last lesson) is forwarded as null, not dropped", () => {
    const payload: WatchPayload = { ...okPayload, nextLessonId: null };
    const result = mapWatchPayloadToSwitchResult(payload);
    if (result.ok) {
      expect(result.nextLessonId).toBeNull();
    } else {
      throw new Error("Expected ok:true");
    }
  });

  it("AC4 — courseTotal null (no known durations) is forwarded as null", () => {
    const payload: WatchPayload = { ...okPayload, courseTotal: null };
    const result = mapWatchPayloadToSwitchResult(payload);
    if (result.ok) {
      expect(result.courseTotal).toBeNull();
    } else {
      throw new Error("Expected ok:true");
    }
  });

  // ── never produces "error" ────────────────────────────────────────────────────

  it("AC5 — no WatchPayload kind maps to reason:'error' (that's action-only)", () => {
    const payloads: WatchPayload[] = [
      { kind: "not_found" },
      { kind: "no_access", reason: "none", courseSlug: "s" },
      { kind: "coming_soon", courseTitle: "t", courseSlug: "s" },
      okPayload,
    ];
    for (const payload of payloads) {
      const result = mapWatchPayloadToSwitchResult(payload);
      if (!result.ok) {
        expect(result.reason).not.toBe("error");
      }
    }
  });
});
