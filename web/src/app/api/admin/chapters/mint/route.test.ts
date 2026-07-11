import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// PR-A T4 — mint route for the chapter-authoring player. Gated by course
// ownership (manageCourse), NOT enrollment, and — per ER3 (locked) —
// deliberately WITHOUT the attest step used by the student
// /api/video-protect/mint route. See route.ts header for rationale.
vi.mock("server-only", () => ({}));

const { sessionGuardMock, getUserRole, isCourseTaughtBy, getVideoRef, mintTokenMock, mintThumbTokenMock } =
  vi.hoisted(() => ({
    sessionGuardMock: vi.fn(),
    getUserRole: vi.fn(),
    isCourseTaughtBy: vi.fn(),
    getVideoRef: vi.fn(),
    mintTokenMock: vi.fn(),
    mintThumbTokenMock: vi.fn(),
  }));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("@/features/admin/stores", () => ({
  roleStore: { getUserRole },
  courseStore: { isCourseTaughtBy },
  nodeStore: { getVideoRef },
}));

vi.mock("@/features/video-protect/stores", () => ({
  mintToken: mintTokenMock,
  mintThumbToken: mintThumbTokenMock,
}));

// authorizeAdminAction (capabilities.ts) is a pure function with no I/O —
// used for real, not mocked, so the 403 ownership matrix exercises the
// actual authz logic rather than a re-statement of it.
import { POST } from "./route";

const READY_LESSON = {
  courseId: "course-1",
  type: "lesson" as const,
  bunnyVideoId: "vid-1",
  bunnyStatus: "finished",
};

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/admin/chapters/mint", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function makeBadJsonRequest(): Request {
  return new Request("http://localhost/api/admin/chapters/mint", {
    method: "POST",
    body: "not-json{{{",
  });
}

const allStoreMocks = [getUserRole, isCourseTaughtBy, getVideoRef, mintTokenMock, mintThumbTokenMock];

function expectNoStoreCalls() {
  for (const mock of allStoreMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

let originalAttestEnforce: string | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  originalAttestEnforce = process.env.ATTEST_ENFORCE;
  delete process.env.ATTEST_ENFORCE;

  sessionGuardMock.mockResolvedValue({
    ok: true,
    user: { id: "user-1" },
    session: {},
  });
  getVideoRef.mockResolvedValue(READY_LESSON);
  isCourseTaughtBy.mockResolvedValue(true);
  getUserRole.mockResolvedValue("teacher");
  mintTokenMock.mockReturnValue({
    ok: true,
    token: "tok-abc",
    expires: 1234,
    hlsUrl: "https://cdn.example/vid-1/playlist.m3u8",
  });
  mintThumbTokenMock.mockReturnValue({
    ok: true,
    thumbToken: "thumb-abc",
    thumbExpires: 5678,
  });
});

afterEach(() => {
  if (originalAttestEnforce === undefined) {
    delete process.env.ATTEST_ENFORCE;
  } else {
    process.env.ATTEST_ENFORCE = originalAttestEnforce;
  }
});

describe("POST /api/admin/chapters/mint — 401", () => {
  it("returns 401 and touches no store when sessionGuard fails", async () => {
    sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false });
    expectNoStoreCalls();
  });
});

describe("POST /api/admin/chapters/mint — 400 bad_request", () => {
  it("returns 400 when lessonId is missing", async () => {
    const res = await POST(makeRequest({}));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "bad_request" });
  });

  it("returns 400 when lessonId is not a string", async () => {
    const res = await POST(makeRequest({ lessonId: 123 }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "bad_request" });
  });

  it("returns 400 when the body is invalid JSON", async () => {
    const res = await POST(makeBadJsonRequest());

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "bad_request" });
  });
});

describe("POST /api/admin/chapters/mint — 404 not_found", () => {
  it("returns 404 when the lesson node does not exist", async () => {
    getVideoRef.mockResolvedValue(null);

    const res = await POST(makeRequest({ lessonId: "missing" }));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, reason: "not_found" });
  });

  it("returns 404 when the node is a container, not a lesson", async () => {
    getVideoRef.mockResolvedValue({ ...READY_LESSON, type: "container" });

    const res = await POST(makeRequest({ lessonId: "section-1" }));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("POST /api/admin/chapters/mint — 403 ownership matrix", () => {
  it("student → not_staff", async () => {
    getUserRole.mockResolvedValue("student");
    isCourseTaughtBy.mockResolvedValue(false);

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, reason: "not_staff" });
  });

  it("teacher, non-owner → not_owner", async () => {
    getUserRole.mockResolvedValue("teacher");
    isCourseTaughtBy.mockResolvedValue(false);

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, reason: "not_owner" });
  });

  it("admin → passes the ownership gate regardless of ownsCourse", async () => {
    getUserRole.mockResolvedValue("admin");
    isCourseTaughtBy.mockResolvedValue(false);

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.token).toBe("tok-abc");
  });

  it("teacher-owner → passes the ownership gate", async () => {
    getUserRole.mockResolvedValue("teacher");
    isCourseTaughtBy.mockResolvedValue(true);

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.token).toBe("tok-abc");
  });
});

describe("POST /api/admin/chapters/mint — ER3: no attest gate", () => {
  it("teacher-owner mint succeeds (200) even with ATTEST_ENFORCE=1", async () => {
    process.env.ATTEST_ENFORCE = "1";
    getUserRole.mockResolvedValue("teacher");
    isCourseTaughtBy.mockResolvedValue(true);

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      token: "tok-abc",
      expires: 1234,
      hlsUrl: "https://cdn.example/vid-1/playlist.m3u8",
      thumbToken: "thumb-abc",
      thumbExpires: 5678,
    });
  });
});

describe("POST /api/admin/chapters/mint — 409 video_not_ready", () => {
  it("returns 409 when bunnyVideoId is null", async () => {
    getVideoRef.mockResolvedValue({ ...READY_LESSON, bunnyVideoId: null });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, reason: "video_not_ready" });
    expect(mintTokenMock).not.toHaveBeenCalled();
  });

  it("returns 409 when bunnyStatus is not \"finished\"", async () => {
    getVideoRef.mockResolvedValue({ ...READY_LESSON, bunnyStatus: "processing" });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, reason: "video_not_ready" });
    expect(mintTokenMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/chapters/mint — 500 misconfigured", () => {
  it("returns 500 when mintToken reports misconfigured", async () => {
    mintTokenMock.mockReturnValue({ ok: false, reason: "misconfigured" });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, reason: "misconfigured" });
  });
});

describe("POST /api/admin/chapters/mint — 200 success", () => {
  it("returns token/expires/hlsUrl (+ thumb fields) from mintToken/mintThumbToken", async () => {
    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      token: "tok-abc",
      expires: 1234,
      hlsUrl: "https://cdn.example/vid-1/playlist.m3u8",
      thumbToken: "thumb-abc",
      thumbExpires: 5678,
    });
  });

  it("omits thumb fields (fail-soft) when mintThumbToken is misconfigured", async () => {
    mintThumbTokenMock.mockReturnValue({ ok: false, reason: "misconfigured" });

    const res = await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      token: "tok-abc",
      expires: 1234,
      hlsUrl: "https://cdn.example/vid-1/playlist.m3u8",
    });
  });

  it("passes lesson.bunnyVideoId to mintToken and mintThumbToken", async () => {
    await POST(makeRequest({ lessonId: "lesson-1" }));

    expect(mintTokenMock).toHaveBeenCalledWith("vid-1");
    expect(mintThumbTokenMock).toHaveBeenCalledWith("vid-1");
  });
});
