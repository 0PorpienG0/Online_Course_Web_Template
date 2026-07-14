// F9 — thumbnail-upload proxy route. Receives a multipart/form-data POST
// from the admin course-editor uploader (courseId + file fields), enforces
// sessionGuard + manageCourse ownership (mirrors chapters/mint/route.ts's
// gate order and test-mock shape), then delegates the actual Bunny PUT to
// uploadThumbnail (mocked here — its own success/error branches are covered
// by bunny-storage.test.ts).
//
// A static (non-dynamic-segment) route: courseId travels in the form body,
// not the URL, so this route has the same plain `Request`-only handler
// signature as every other route handler in this repo (none of which use a
// dynamic path segment yet) rather than depending on Next's generated
// RouteContext<'...'> typegen output, which doesn't exist for a route until
// after a build/typegen pass.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { sessionGuardMock, getUserRole, isCourseTaughtBy, uploadThumbnailMock } = vi.hoisted(() => ({
  sessionGuardMock: vi.fn(),
  getUserRole: vi.fn(),
  isCourseTaughtBy: vi.fn(),
  uploadThumbnailMock: vi.fn(),
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("@/features/admin/stores", () => ({
  roleStore: { getUserRole },
  courseStore: { isCourseTaughtBy },
}));

vi.mock("@/features/admin/bunny-storage", () => ({
  uploadThumbnail: uploadThumbnailMock,
}));

// authorizeAdminAction (capabilities.ts) is a pure function with no I/O —
// used for real, not mocked, so the 403 ownership matrix exercises the
// actual authz logic rather than a re-statement of it.
import { POST } from "./route";

function makeFile(name = "thumb.png", type = "image/png", contents = "fake-bytes") {
  return new File([contents], name, { type });
}

function makeRequest(fields: { courseId?: string; file?: File | null }): Request {
  const formData = new FormData();
  if (fields.courseId !== undefined) {
    formData.set("courseId", fields.courseId);
  }
  if (fields.file !== undefined && fields.file !== null) {
    formData.set("file", fields.file);
  }
  return new Request("http://localhost/api/admin/courses/thumbnail", {
    method: "POST",
    body: formData,
  });
}

function makeBadBodyRequest(): Request {
  return new Request("http://localhost/api/admin/courses/thumbnail", {
    method: "POST",
    headers: { "Content-Type": "multipart/form-data" },
    body: "not-multipart",
  });
}

const allStoreMocks = [getUserRole, isCourseTaughtBy, uploadThumbnailMock];

function expectNoStoreCalls() {
  for (const mock of allStoreMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" }, session: {} });
  isCourseTaughtBy.mockResolvedValue(true);
  getUserRole.mockResolvedValue("teacher");
  uploadThumbnailMock.mockResolvedValue({
    ok: true,
    url: "https://xxx.b-cdn.net/course-thumbnails/course-1-123.png",
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/admin/courses/thumbnail — 401", () => {
  it("returns 401 and touches no store when sessionGuard fails", async () => {
    sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false });
    expectNoStoreCalls();
  });
});

describe("POST /api/admin/courses/thumbnail — 400 bad_request", () => {
  it("returns 400 when courseId is missing", async () => {
    const res = await POST(makeRequest({ file: makeFile() }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "bad_request" });
  });

  it("returns 400 when the file field is missing", async () => {
    const res = await POST(makeRequest({ courseId: "course-1" }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "bad_request" });
  });

  it("returns 400 when the body is not valid multipart form data", async () => {
    const res = await POST(makeBadBodyRequest());

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "bad_request" });
  });
});

describe("POST /api/admin/courses/thumbnail — 403 ownership matrix", () => {
  it("student → not_staff", async () => {
    getUserRole.mockResolvedValue("student");
    isCourseTaughtBy.mockResolvedValue(false);

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, reason: "not_staff" });
    expect(uploadThumbnailMock).not.toHaveBeenCalled();
  });

  it("teacher, non-owner → not_owner", async () => {
    getUserRole.mockResolvedValue("teacher");
    isCourseTaughtBy.mockResolvedValue(false);

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, reason: "not_owner" });
    expect(uploadThumbnailMock).not.toHaveBeenCalled();
  });

  it("admin → passes the ownership gate regardless of ownsCourse", async () => {
    getUserRole.mockResolvedValue("admin");
    isCourseTaughtBy.mockResolvedValue(false);

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(200);
  });

  it("teacher-owner → passes the ownership gate", async () => {
    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(200);
  });
});

describe("POST /api/admin/courses/thumbnail — misconfigured", () => {
  it("returns 501 with reason misconfigured when uploadThumbnail reports misconfigured", async () => {
    uploadThumbnailMock.mockResolvedValue({ ok: false, reason: "misconfigured" });

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(501);
    expect(await res.json()).toEqual({ ok: false, reason: "misconfigured" });
  });
});

describe("POST /api/admin/courses/thumbnail — validation errors", () => {
  it("returns 400 unsupported_type", async () => {
    uploadThumbnailMock.mockResolvedValue({ ok: false, reason: "unsupported_type" });

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "unsupported_type" });
  });

  it("returns 400 too_large", async () => {
    uploadThumbnailMock.mockResolvedValue({ ok: false, reason: "too_large" });

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("POST /api/admin/courses/thumbnail — bunny_error", () => {
  it("returns 502 when uploadThumbnail reports bunny_error", async () => {
    uploadThumbnailMock.mockResolvedValue({ ok: false, reason: "bunny_error", status: 404 });

    const res = await POST(makeRequest({ courseId: "course-1", file: makeFile() }));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, reason: "bunny_error", status: 404 });
  });
});

describe("POST /api/admin/courses/thumbnail — 200 success", () => {
  it("returns the URL from uploadThumbnail and passes through courseId/contentType/size", async () => {
    const file = makeFile("thumb.png", "image/png", "hello-bytes");
    const res = await POST(makeRequest({ courseId: "course-1", file }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      url: "https://xxx.b-cdn.net/course-thumbnails/course-1-123.png",
    });
    expect(uploadThumbnailMock).toHaveBeenCalledTimes(1);
    const call = uploadThumbnailMock.mock.calls[0][0];
    expect(call.courseId).toBe("course-1");
    expect(call.contentType).toBe("image/png");
    expect(call.size).toBe(file.size);
  });
});
