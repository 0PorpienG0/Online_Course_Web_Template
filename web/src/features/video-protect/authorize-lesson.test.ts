import { describe, it, expect } from "vitest";
import { authorizeLesson, type LessonRow, type LessonStore } from "./authorize-lesson";
import { type EnrollmentRow, type EnrollmentStore } from "@/shared/auth/enrollment-guard";

// TC2 (CC-2) — authorizeLesson. The shared IDOR-safe resolve+gate consumed by
// both mintToken (C2) and heartbeat (C3). Pure async function over injected
// stores; all branches tested offline. Mirrors enrollment-guard.test.ts style:
// fakeStore helpers at the top, fixed fixtures, named branches.

// ── Fake stores ─────────────────────────────────────────────────────────────

function fakeLessonStore(rows: LessonRow[]): LessonStore {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    findLessonById: async (id) => byId.get(id) ?? null,
  };
}

function fakeEnrollmentStore(rows: EnrollmentRow[]): EnrollmentStore {
  const byKey = new Map(rows.map((r) => [`${r.userId}:${r.courseId}`, r]));
  return {
    findByUserAndCourse: async (userId, courseId) =>
      byKey.get(`${userId}:${courseId}`) ?? null,
  };
}

// ── Fixed fixtures ───────────────────────────────────────────────────────────

const now = new Date("2026-06-13T10:00:00.000Z");
const future = new Date("2026-06-13T11:00:00.000Z");
const past = new Date("2026-06-13T09:00:00.000Z");

const lesson: LessonRow = {
  id: "lesson-1",
  type: "lesson",
  courseId: "course-1",
  bunnyVideoId: "bunny-vid-abc",
  published: true,
  coursePublished: true,
};

const enrollment: EnrollmentRow = {
  id: "enr-1",
  userId: "user-1",
  courseId: "course-1",
  watchSecondsUsed: 0,
  watchCapSeconds: null,
  expiresAt: null,
};

// ── Tests ────────────────────────────────────────────────────────────────────

describe("authorizeLesson", () => {
  // ── success path ──────────────────────────────────────────────────────────

  it("returns ok with bunnyVideoId, courseId, and enrollment for an active user", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-1",
      now,
    );
    expect(result).toEqual({
      ok: true,
      bunnyVideoId: "bunny-vid-abc",
      courseId: "course-1",
      enrollment,
    });
  });

  // ── lesson resolution failures → not_found ────────────────────────────────

  it("refuses 'not_found' when the lessonId does not exist in the store", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "nonexistent-lesson",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("refuses 'not_found' when the node type is 'container' (not a watchable lesson)", async () => {
    const container: LessonRow = {
      ...lesson,
      id: "container-1",
      type: "container",
    };
    const result = await authorizeLesson(
      fakeLessonStore([container]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "container-1",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("refuses 'not_found' when bunnyVideoId is null (lesson has no Bunny video attached)", async () => {
    const noVideo: LessonRow = {
      ...lesson,
      id: "lesson-no-vid",
      bunnyVideoId: null,
    };
    const result = await authorizeLesson(
      fakeLessonStore([noVideo]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-no-vid",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  // ── enrollment gate failures → propagated reason ───────────────────────────

  it("refuses 'none' when the user is not enrolled in the lesson's course", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([]), // no enrollment rows
      "user-1",
      "lesson-1",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "none" });
  });

  it("refuses 'expired' when the enrollment window has passed", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([{ ...enrollment, expiresAt: past }]),
      "user-1",
      "lesson-1",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "expired" });
  });

  it("refuses 'expired' at the exact expiry boundary (expiresAt == now)", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([{ ...enrollment, expiresAt: now }]),
      "user-1",
      "lesson-1",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "expired" });
  });

  it("allows an enrollment that expires in the future", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([{ ...enrollment, expiresAt: future }]),
      "user-1",
      "lesson-1",
      now,
    );
    expect(result.ok).toBe(true);
  });

  it("refuses 'capped' when watchSecondsUsed >= watchCapSeconds (inclusive)", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([
        { ...enrollment, watchCapSeconds: 120, watchSecondsUsed: 120 },
      ]),
      "user-1",
      "lesson-1",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "capped" });
  });

  it("allows when watchSecondsUsed is one under the cap", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([
        { ...enrollment, watchCapSeconds: 120, watchSecondsUsed: 119 },
      ]),
      "user-1",
      "lesson-1",
      now,
    );
    expect(result.ok).toBe(true);
  });

  it("allows when watchCapSeconds is null (uncapped enrollment)", async () => {
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([
        { ...enrollment, watchCapSeconds: null, watchSecondsUsed: 999_999 },
      ]),
      "user-1",
      "lesson-1",
      now,
    );
    expect(result.ok).toBe(true);
  });

  // ── publish/draft gate (F11) ────────────────────────────────────────────────
  // A lesson is watchable/mintable only if BOTH its course and the lesson
  // itself are published. Unpublished → "not_found" (no-leak: indistinguishable
  // from a nonexistent lesson). Per the locked no-leak ordering (Q4), the
  // published check runs AFTER the enrollment gate resolves, so a non-enrolled
  // user still gets their existing enrollment-based reason and never learns
  // "this exists but is unpublished" vs "you're just not enrolled".

  it("ADVERSARIAL: refuses 'not_found' for an enrolled, otherwise-authorized user requesting an unpublished lesson (mint-path exploit)", async () => {
    const unpublishedLesson: LessonRow = {
      ...lesson,
      id: "lesson-unpublished",
      published: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([unpublishedLesson]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-unpublished",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
    // No token/bunnyVideoId leaked on the refusal object.
    expect(result).not.toHaveProperty("bunnyVideoId");
  });

  it("ADVERSARIAL: refuses 'not_found' for an enrolled, otherwise-authorized user requesting a lesson in a draft (unpublished) course", async () => {
    const draftCourseLesson: LessonRow = {
      ...lesson,
      id: "lesson-draft-course",
      coursePublished: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([draftCourseLesson]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-draft-course",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(result).not.toHaveProperty("bunnyVideoId");
  });

  it("allows an enrolled user when both lesson.published and coursePublished are true (regression guard)", async () => {
    const publishedLesson: LessonRow = {
      ...lesson,
      id: "lesson-published",
      published: true,
      coursePublished: true,
    };
    const result = await authorizeLesson(
      fakeLessonStore([publishedLesson]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-published",
      now,
    );
    expect(result).toEqual({
      ok: true,
      bunnyVideoId: "bunny-vid-abc",
      courseId: "course-1",
      enrollment,
    });
  });

  it("no-leak ordering: a non-enrolled user requesting an unpublished lesson still gets the enrollment reason, not a published-specific code", async () => {
    const unpublishedLesson: LessonRow = {
      ...lesson,
      id: "lesson-unpublished-noenroll",
      published: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([unpublishedLesson]),
      fakeEnrollmentStore([]), // no enrollment rows
      "user-1",
      "lesson-unpublished-noenroll",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "none" });
  });

  it("no-leak ordering: a non-enrolled user requesting a lesson in a draft course still gets the enrollment reason", async () => {
    const draftCourseLesson: LessonRow = {
      ...lesson,
      id: "lesson-draft-course-noenroll",
      coursePublished: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([draftCourseLesson]),
      fakeEnrollmentStore([]), // no enrollment rows
      "user-1",
      "lesson-draft-course-noenroll",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "none" });
  });

  it("no-leak ordering: an enrolled-but-expired user requesting an unpublished lesson gets 'expired', not 'not_found'", async () => {
    const unpublishedLesson: LessonRow = {
      ...lesson,
      id: "lesson-unpublished-expired",
      published: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([unpublishedLesson]),
      fakeEnrollmentStore([{ ...enrollment, expiresAt: past }]),
      "user-1",
      "lesson-unpublished-expired",
      now,
    );
    expect(result).toEqual({ ok: false, reason: "expired" });
  });

  // ── F3 preview bypass ───────────────────────────────────────────────────────
  // A course owner/admin (resolveIsPreviewer -> true) may mint a token for their
  // OWN draft content; the resolver is consulted only when the publish gate would
  // fail, and never bypasses enrollment.

  it("F3: a previewer (resolver true) is authorized for an unpublished lesson", async () => {
    const unpublishedLesson: LessonRow = {
      ...lesson,
      id: "lesson-preview",
      published: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([unpublishedLesson]),
      fakeEnrollmentStore([{ ...enrollment, courseId: "course-1" }]),
      "user-1",
      "lesson-preview",
      now,
      async () => true,
    );
    expect(result).toEqual({
      ok: true,
      bunnyVideoId: "bunny-vid-abc",
      courseId: "course-1",
      enrollment: { ...enrollment, courseId: "course-1" },
    });
  });

  it("F3: a previewer (resolver true) is authorized for a draft course", async () => {
    const draftCourseLesson: LessonRow = {
      ...lesson,
      id: "lesson-preview-course",
      coursePublished: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([draftCourseLesson]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-preview-course",
      now,
      async () => true,
    );
    expect(result.ok).toBe(true);
  });

  it("F3: the resolver does NOT bypass the enrollment gate (a non-enrolled previewer still gets 'none')", async () => {
    const unpublishedLesson: LessonRow = {
      ...lesson,
      id: "lesson-preview-noenroll",
      published: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([unpublishedLesson]),
      fakeEnrollmentStore([]), // not enrolled
      "user-1",
      "lesson-preview-noenroll",
      now,
      async () => true,
    );
    expect(result).toEqual({ ok: false, reason: "none" });
  });

  it("F3: the resolver is NOT consulted for published content (hot-path guard)", async () => {
    let consulted = false;
    const result = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-1",
      now,
      async () => {
        consulted = true;
        return true;
      },
    );
    expect(result.ok).toBe(true);
    expect(consulted).toBe(false);
  });

  it("F3: a non-previewer (resolver false) is still refused not_found on draft content", async () => {
    const unpublishedLesson: LessonRow = {
      ...lesson,
      id: "lesson-noprev",
      published: false,
    };
    const result = await authorizeLesson(
      fakeLessonStore([unpublishedLesson]),
      fakeEnrollmentStore([enrollment]),
      "user-1",
      "lesson-noprev",
      now,
      async () => false,
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  // ── now defaults correctly ─────────────────────────────────────────────────

  it("uses the injected now for the expiry check when provided", async () => {
    // Enrollment expires at `future`; if now=past the enrollment is still valid.
    const resultValid = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([{ ...enrollment, expiresAt: future }]),
      "user-1",
      "lesson-1",
      past, // before expiry → ok
    );
    expect(resultValid.ok).toBe(true);

    // Same enrollment but now=future → at the boundary → expired.
    const resultExpired = await authorizeLesson(
      fakeLessonStore([lesson]),
      fakeEnrollmentStore([{ ...enrollment, expiresAt: future }]),
      "user-1",
      "lesson-1",
      future, // at expiry → expired
    );
    expect(resultExpired).toEqual({ ok: false, reason: "expired" });
  });
});
