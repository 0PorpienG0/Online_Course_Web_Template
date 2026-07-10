import { beforeEach, describe, expect, it, vi } from "vitest";

// switch-lesson-action.ts wires "use server" + sessionGuard + loadWatchPayload
// (both mocked below) to the pure mapWatchPayloadToSwitchResult, which runs
// for real so this test proves the actual wiring — especially the catch
// block, which is the whole point of T4.
vi.mock("server-only", () => ({}));

const { sessionGuardMock, loadWatchPayloadMock } = vi.hoisted(() => ({
  sessionGuardMock: vi.fn(),
  loadWatchPayloadMock: vi.fn(),
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("@/features/player/load-watch-payload", () => ({
  loadWatchPayload: loadWatchPayloadMock,
}));

import { switchLessonAction } from "./switch-lesson-action";
import type { CourseOutline } from "./outline-core";

// T4 — switch-lesson-action tests.
//
// Acceptance criteria:
//   AC1: sessionGuard !ok -> { ok:false, reason:"no_access" }, loadWatchPayload never called.
//   AC2: guard ok + loadWatchPayload "ok" -> success result carrying all data fields.
//   AC3: guard ok + loadWatchPayload "coming_soon" -> { ok:false, reason:"coming_soon" }.
//   AC4: guard ok + loadWatchPayload "no_access" -> { ok:false, reason:"no_access" }.
//   AC5: guard ok + loadWatchPayload "not_found" -> { ok:false, reason:"not_found" }.
//   AC6 (critical) — guard ok + loadWatchPayload THROWS -> { ok:false, reason:"error" }.
//     The action never lets the exception propagate to the client.
//   AC7 — sessionGuard itself throwing is also caught -> { ok:false, reason:"error" }.

const USER_ID = "user-1";
const LESSON_ID = "lesson-1";

const guardOk = {
  ok: true as const,
  session: {} as never,
  user: {
    id: USER_ID,
    email: "u@example.com",
    name: "User One",
    emailVerified: true,
    banned: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
};

const guardFail = { ok: false as const, status: 401 as const };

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
          id: LESSON_ID,
          title: "Intro to Testing",
          order: 0,
          durationSeconds: 120,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 42, completed: false, updatedAt: null },
        },
      ],
    },
  ],
};

const okPayload = {
  kind: "ok" as const,
  lessonId: LESSON_ID,
  title: "Intro to Testing",
  courseId: "course-1",
  courseTitle: "Testing 101",
  courseSlug: "testing-101",
  initialPositionSeconds: 42,
  nextLessonId: null,
  chapters: [{ start: 0, title: "Intro" }],
  outline: outlineFixture,
  showRail: false,
  summary: { completedCount: 0, total: 1, continueLessonId: null },
  courseTotal: "2m",
};

beforeEach(() => {
  sessionGuardMock.mockReset();
  loadWatchPayloadMock.mockReset();
});

// ── unauth ───────────────────────────────────────────────────────────────────

describe("switchLessonAction", () => {
  it("AC1 — sessionGuard not ok -> { ok:false, reason:'no_access' }, loadWatchPayload never called", async () => {
    sessionGuardMock.mockResolvedValue(guardFail);

    const result = await switchLessonAction(LESSON_ID);

    expect(result).toEqual({ ok: false, reason: "no_access" });
    expect(loadWatchPayloadMock).not.toHaveBeenCalled();
  });

  // ── ok payload ───────────────────────────────────────────────────────────────

  it("AC2 — guard ok + loadWatchPayload 'ok' -> success result with all data fields", async () => {
    sessionGuardMock.mockResolvedValue(guardOk);
    loadWatchPayloadMock.mockResolvedValue(okPayload);

    const result = await switchLessonAction(LESSON_ID);

    expect(loadWatchPayloadMock).toHaveBeenCalledWith(USER_ID, LESSON_ID);
    expect(result).toEqual({
      ok: true,
      lessonId: LESSON_ID,
      title: "Intro to Testing",
      initialPositionSeconds: 42,
      nextLessonId: null,
      chapters: [{ start: 0, title: "Intro" }],
      outline: outlineFixture,
      summary: { completedCount: 0, total: 1, continueLessonId: null },
      courseTotal: "2m",
    });
  });

  // ── coming_soon ──────────────────────────────────────────────────────────────

  it("AC3 — guard ok + loadWatchPayload 'coming_soon' -> { ok:false, reason:'coming_soon' }", async () => {
    sessionGuardMock.mockResolvedValue(guardOk);
    loadWatchPayloadMock.mockResolvedValue({
      kind: "coming_soon",
      courseTitle: "Testing 101",
      courseSlug: "testing-101",
    });

    const result = await switchLessonAction(LESSON_ID);

    expect(result).toEqual({ ok: false, reason: "coming_soon" });
  });

  // ── no_access from loader (revoked mid-session) ─────────────────────────────

  it("AC4 — guard ok + loadWatchPayload 'no_access' -> { ok:false, reason:'no_access' }", async () => {
    sessionGuardMock.mockResolvedValue(guardOk);
    loadWatchPayloadMock.mockResolvedValue({
      kind: "no_access",
      reason: "expired",
      courseSlug: "testing-101",
    });

    const result = await switchLessonAction(LESSON_ID);

    expect(result).toEqual({ ok: false, reason: "no_access" });
  });

  // ── not_found ────────────────────────────────────────────────────────────────

  it("AC5 — guard ok + loadWatchPayload 'not_found' -> { ok:false, reason:'not_found' }", async () => {
    sessionGuardMock.mockResolvedValue(guardOk);
    loadWatchPayloadMock.mockResolvedValue({ kind: "not_found" });

    const result = await switchLessonAction(LESSON_ID);

    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  // ── CRITICAL failure branch ────────────────────────────────────────────────────

  it("AC6 (critical) — loadWatchPayload throws -> { ok:false, reason:'error' }, never propagates", async () => {
    sessionGuardMock.mockResolvedValue(guardOk);
    loadWatchPayloadMock.mockRejectedValue(new Error("db unreachable"));

    const result = await switchLessonAction(LESSON_ID);

    expect(result).toEqual({ ok: false, reason: "error" });
  });

  it("AC7 — sessionGuard itself throws -> { ok:false, reason:'error' }", async () => {
    sessionGuardMock.mockRejectedValue(new Error("cookies() blew up"));

    const result = await switchLessonAction(LESSON_ID);

    expect(result).toEqual({ ok: false, reason: "error" });
    expect(loadWatchPayloadMock).not.toHaveBeenCalled();
  });
});
