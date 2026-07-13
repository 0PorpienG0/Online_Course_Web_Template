import { describe, it, expect, vi, beforeEach } from "vitest";

// TC7 follow-up — heartbeat route now threads a server-authoritative
// `remainingSeconds` field (see watch-budget.ts) into both success-shaped
// response bodies so the in-player warning chip can consume it without a
// client-side clock.
//
// Everything the route touches for I/O (session, attest, authorize, lease,
// stores, prisma) is mocked; applyHeartbeat (pure) runs for real.

vi.mock("server-only", () => ({}));

const {
  sessionGuardMock,
  attestPlaybackContextMock,
  authorizeLessonMock,
  applyLeaseMock,
  mintTokenMock,
  prismaFindUniqueMock,
  prismaUpdateMock,
} = vi.hoisted(() => ({
  sessionGuardMock: vi.fn(),
  attestPlaybackContextMock: vi.fn(),
  authorizeLessonMock: vi.fn(),
  applyLeaseMock: vi.fn(),
  mintTokenMock: vi.fn(),
  prismaFindUniqueMock: vi.fn(),
  prismaUpdateMock: vi.fn(),
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("@/features/video-protect/attest", () => ({
  attestPlaybackContext: attestPlaybackContextMock,
}));

vi.mock("@/features/video-protect/authorize-lesson", () => ({
  authorizeLesson: authorizeLessonMock,
}));

vi.mock("@/features/video-protect/lease-core", () => ({
  applyLease: applyLeaseMock,
}));

vi.mock("@/features/video-protect/stores", () => ({
  lessonStore: {},
  enrollmentStore: {},
  leaseStore: {},
  mintToken: mintTokenMock,
}));

vi.mock("@/shared/db/client", () => ({
  prisma: {
    enrollment: {
      findUnique: prismaFindUniqueMock,
      update: prismaUpdateMock,
    },
  },
}));

import { POST } from "./route";

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/video-protect/heartbeat", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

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
  attestPlaybackContextMock.mockResolvedValue({ ok: true });
  authorizeLessonMock.mockResolvedValue({
    ok: true,
    bunnyVideoId: "vid-1",
    courseId: "course-1",
    enrollment: baseEnrollment(),
  });
  applyLeaseMock.mockResolvedValue({ ok: true });
  prismaFindUniqueMock.mockResolvedValue({ lastBeatAt: null });
  mintTokenMock.mockReturnValue({ ok: true, token: "tok-1", expires: 9999 });
});

describe("POST /api/video-protect/heartbeat — remainingSeconds", () => {
  it("ok:true body includes remainingSeconds = cap - used for a capped enrollment", async () => {
    authorizeLessonMock.mockResolvedValue({
      ok: true,
      bunnyVideoId: "vid-1",
      courseId: "course-1",
      enrollment: baseEnrollment({ watchSecondsUsed: 580, watchCapSeconds: 600 }),
    });
    prismaUpdateMock.mockResolvedValue({ watchSecondsUsed: 590, watchCapSeconds: 600 });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      ok: true,
      token: "tok-1",
      expires: 9999,
      remainingSeconds: 10,
    });
  });

  it("ok:true body has remainingSeconds: null for an uncapped enrollment", async () => {
    prismaUpdateMock.mockResolvedValue({ watchSecondsUsed: 120, watchCapSeconds: null });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      ok: true,
      token: "tok-1",
      expires: 9999,
      remainingSeconds: null,
    });
  });

  it("post-increment capped body includes remainingSeconds: 0", async () => {
    authorizeLessonMock.mockResolvedValue({
      ok: true,
      bunnyVideoId: "vid-1",
      courseId: "course-1",
      enrollment: baseEnrollment({ watchSecondsUsed: 595, watchCapSeconds: 600 }),
    });
    prismaUpdateMock.mockResolvedValue({ watchSecondsUsed: 600, watchCapSeconds: 600 });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: false, reason: "capped", remainingSeconds: 0 });
    expect(mintTokenMock).not.toHaveBeenCalled();
  });
});
