import { describe, it, expect, vi, beforeEach } from "vitest";

// F21 — savePosition server action, widened result type.
//
// SavePositionResult used to be a bare { ok: boolean }, indistinguishable
// between an authorized-but-refused write (skip verdict — expected, not a
// failure) and a genuine write error (Prisma throw — a real failure worth
// surfacing to the player after enough of them in a row). This test proves
// the three exit points map to the correct discriminated-union member.
//
// Everything I/O (session, previewer resolver, authorize, prisma) is mocked;
// resolveSavePosition (pure, already covered by save-position-core.test.ts)
// runs for real so this test also exercises the real glue between them.

vi.mock("server-only", () => ({}));

const {
  sessionGuardMock,
  authorizeLessonMock,
  isCoursePreviewerMock,
  prismaUpsertMock,
} = vi.hoisted(() => ({
  sessionGuardMock: vi.fn(),
  authorizeLessonMock: vi.fn(),
  isCoursePreviewerMock: vi.fn(),
  prismaUpsertMock: vi.fn(),
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("@/features/video-protect/authorize-lesson", () => ({
  authorizeLesson: authorizeLessonMock,
}));

vi.mock("@/features/admin/resolve-previewer.server", () => ({
  isCoursePreviewer: isCoursePreviewerMock,
}));

vi.mock("@/features/video-protect/stores", () => ({
  lessonStore: {},
  enrollmentStore: {},
}));

vi.mock("@/shared/db/client", () => ({
  prisma: {
    lessonProgress: {
      upsert: prismaUpsertMock,
    },
  },
}));

import { savePosition } from "./save-position";

function baseEnrollment(overrides?: Partial<Record<string, unknown>>) {
  return {
    id: "enr-1",
    userId: "user-1",
    courseId: "course-1",
    watchSecondsUsed: 0,
    watchCapSeconds: null,
    expiresAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionGuardMock.mockResolvedValue({
    ok: true,
    user: { id: "user-1" },
    session: {},
  });
  authorizeLessonMock.mockResolvedValue({
    ok: true,
    bunnyVideoId: "vid-1",
    courseId: "course-1",
    enrollment: baseEnrollment(),
  });
  isCoursePreviewerMock.mockResolvedValue(false);
  prismaUpsertMock.mockResolvedValue({});
});

describe("savePosition — SavePositionResult union", () => {
  it("skip verdict (authorize refuses) → { ok: false, kind: 'skipped' }", async () => {
    authorizeLessonMock.mockResolvedValue({ ok: false, reason: "capped" });

    const result = await savePosition("lesson-1", 30, 120);

    expect(result).toEqual({ ok: false, kind: "skipped" });
    expect(prismaUpsertMock).not.toHaveBeenCalled();
  });

  it("skip verdict (session invalid) → { ok: false, kind: 'skipped' }", async () => {
    sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });

    const result = await savePosition("lesson-1", 30, 120);

    expect(result).toEqual({ ok: false, kind: "skipped" });
    expect(prismaUpsertMock).not.toHaveBeenCalled();
  });

  it("successful write → { ok: true }", async () => {
    const result = await savePosition("lesson-1", 30, 120);

    expect(result).toEqual({ ok: true });
    expect(prismaUpsertMock).toHaveBeenCalledTimes(1);
  });

  it("prisma throw → { ok: false, kind: 'error' } and never re-throws", async () => {
    prismaUpsertMock.mockRejectedValue(new Error("connection reset"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await savePosition("lesson-1", 30, 120);

    expect(result).toEqual({ ok: false, kind: "error" });
    errorSpy.mockRestore();
  });

  it("prisma throw → logs the failure server-side", async () => {
    const err = new Error("connection reset");
    prismaUpsertMock.mockRejectedValue(err);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await savePosition("lesson-1", 30, 120);

    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
