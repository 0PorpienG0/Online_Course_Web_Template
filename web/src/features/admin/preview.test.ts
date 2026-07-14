// F3 — previewCourseAction. Mirrors revoke.ts/course-roster.ts's thin-glue
// convention: the pure decision logic (preview-core.test.ts) proves the
// authz/self-enroll/idempotency behavior, so this only pins the session-guard
// boundary — no session -> refused without ever calling the pure core, and a
// valid session delegates with actorUserId taken from the session (never client
// input).

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: vi.fn(),
}));
vi.mock("./stores", () => ({
  roleStore: {},
  courseStore: {},
  enrollmentWriteStore: {},
}));
vi.mock("./preview-core", () => ({
  previewCourse: vi.fn(),
}));

import { sessionGuard } from "@/features/auth/session-guard.server";
import { previewCourse } from "./preview-core";
import { previewCourseAction } from "./preview";

const mockSessionGuard = vi.mocked(sessionGuard);
const mockPreviewCourse = vi.mocked(previewCourse);

beforeEach(() => {
  mockSessionGuard.mockReset();
  mockPreviewCourse.mockReset();
});

describe("previewCourseAction", () => {
  it("no session -> {ok:false, reason:'not_staff'}, pure core never called", async () => {
    mockSessionGuard.mockResolvedValue({ ok: false, status: 401 });

    const result = await previewCourseAction({ courseId: "course-1" });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(mockPreviewCourse).not.toHaveBeenCalled();
  });

  it("valid session -> delegates to previewCourse with actorUserId from the session, never from client input", async () => {
    mockSessionGuard.mockResolvedValue({
      ok: true,
      user: { id: "actor-1" },
      session: {},
    } as never);
    mockPreviewCourse.mockResolvedValue({ ok: true, slug: "my-course" });

    const result = await previewCourseAction({ courseId: "course-1" });

    expect(mockPreviewCourse).toHaveBeenCalledTimes(1);
    expect(mockPreviewCourse).toHaveBeenCalledWith(expect.anything(), {
      actorUserId: "actor-1",
      courseId: "course-1",
    });
    expect(result).toEqual({ ok: true, slug: "my-course" });
  });
});
