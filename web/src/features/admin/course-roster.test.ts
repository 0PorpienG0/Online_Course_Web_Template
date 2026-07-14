// F3 — listCourseRosterAction. Mirrors revoke.ts's test-free thin-glue
// convention: the pure decision logic (course-roster-core.test.ts) already
// proves the authz/exclusion behavior, so this only pins the session-guard
// boundary — no session -> "unauthorized" without ever calling the pure core
// (mirrors list-enrollments.ts's "no session -> [] with no core call").

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: vi.fn(),
}));
vi.mock("./stores", () => ({
  roleStore: {},
  courseStore: {},
  enrollmentListStore: {},
}));
vi.mock("./course-roster-core", () => ({
  listCourseRoster: vi.fn(),
}));

import { sessionGuard } from "@/features/auth/session-guard.server";
import { listCourseRoster } from "./course-roster-core";
import { listCourseRosterAction } from "./course-roster";

const mockSessionGuard = vi.mocked(sessionGuard);
const mockListCourseRoster = vi.mocked(listCourseRoster);

beforeEach(() => {
  mockSessionGuard.mockReset();
  mockListCourseRoster.mockReset();
});

describe("listCourseRosterAction", () => {
  it("no session -> {ok:false, reason:'unauthorized'}, pure core never called", async () => {
    mockSessionGuard.mockResolvedValue({ ok: false, status: 401 });

    const result = await listCourseRosterAction({ courseId: "course-1" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expect(mockListCourseRoster).not.toHaveBeenCalled();
  });

  it("valid session -> delegates to listCourseRoster with actorUserId from the session, never from client input", async () => {
    mockSessionGuard.mockResolvedValue({
      ok: true,
      user: { id: "actor-1" },
      session: {},
    } as never);
    mockListCourseRoster.mockResolvedValue({ ok: true, students: [] });

    const result = await listCourseRosterAction({ courseId: "course-1" });

    expect(mockListCourseRoster).toHaveBeenCalledTimes(1);
    expect(mockListCourseRoster).toHaveBeenCalledWith(expect.anything(), {
      actorUserId: "actor-1",
      courseId: "course-1",
    });
    expect(result).toEqual({ ok: true, students: [] });
  });
});
