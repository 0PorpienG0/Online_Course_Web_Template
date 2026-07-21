import { beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_NOW_WINDOW_MS } from "./constants";
import type { DashboardStore } from "./dashboard-store";

// dashboard-data.ts imports "server-only" and statically imports
// dashboard-store.ts (which imports "@/shared/db/client", instantiating a
// real Prisma client at module load time). Mock both so this module can be
// imported without a DATABASE_URL / real DB — mirrors stores.test.ts.
vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({ prisma: {} }));

const getViewerRoleMock = vi.fn();
vi.mock("../viewer-role.server", () => ({
  getViewerRole: getViewerRoleMock,
}));

beforeEach(() => {
  vi.resetModules();
  getViewerRoleMock.mockReset();
});

function makeFakeStore(overrides: Partial<DashboardStore> = {}): DashboardStore {
  return {
    countStudents: vi.fn().mockResolvedValue(0),
    countCourses: vi.fn().mockResolvedValue(0),
    countActiveEnrollments: vi.fn().mockResolvedValue(0),
    listLiveNow: vi.fn().mockResolvedValue([]),
    listErroredVideos: vi.fn().mockResolvedValue([]),
    listCappedEnrollments: vi.fn().mockResolvedValue([]),
    listExpiringEnrollments: vi.fn().mockResolvedValue([]),
    listNeverLoggedIn: vi.fn().mockResolvedValue([]),
    listDraftCourses: vi.fn().mockResolvedValue([]),
    listRecentEnrollments: vi.fn().mockResolvedValue([]),
    listRecentCompletions: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

describe("getDashboardSnapshot", () => {
  const now = new Date("2026-07-17T12:00:00Z");

  it("assembles a full snapshot from the store + core pipeline", async () => {
    getViewerRoleMock.mockResolvedValueOnce("admin");

    const store = makeFakeStore({
      countStudents: vi.fn().mockResolvedValue(12),
      countCourses: vi.fn().mockResolvedValue(3),
      countActiveEnrollments: vi.fn().mockResolvedValue(10),
      listLiveNow: vi.fn().mockResolvedValue([
        { userId: "u1", name: "Alice", lastSeenAt: now },
      ]),
      listErroredVideos: vi.fn().mockResolvedValue([
        { id: "v1", title: "Lesson 1", courseId: "course-1" },
      ]),
      listDraftCourses: vi.fn().mockResolvedValue([{ id: "course-2", title: "Draft" }]),
      listRecentEnrollments: vi.fn().mockResolvedValue([
        { id: "e1", actorName: "Alice", objectTitle: "Course A", at: now },
      ]),
      listRecentCompletions: vi.fn().mockResolvedValue([
        { id: "c1", actorName: "Bob", objectTitle: "Lesson 1", at: new Date(now.getTime() - 1000) },
      ]),
    });

    const { getDashboardSnapshot } = await import("./dashboard-data");
    const snapshot = await getDashboardSnapshot("admin-1", { store, now });

    expect(snapshot.scope).toEqual({ isAdmin: true, teacherId: null });
    expect(snapshot.counts).toEqual({ students: 12, courses: 3, activeEnrollments: 10 });
    expect(snapshot.attention.map((a) => a.kind)).toEqual(["video_errored", "draft_course"]);
    expect(snapshot.attentionTotal).toBe(2);
    expect(snapshot.activity.map((a) => a.id)).toEqual(["enrolled:e1", "completed_lesson:c1"]);
    expect(snapshot.liveNow).toEqual([{ userId: "u1", name: "Alice", lastSeenAt: now }]);
  });

  it("resolves admin scope and threads it (teacherId: null) to every store call", async () => {
    getViewerRoleMock.mockResolvedValueOnce("admin");
    const store = makeFakeStore();

    const { getDashboardSnapshot } = await import("./dashboard-data");
    await getDashboardSnapshot("admin-1", { store, now });

    const expectedScope = { isAdmin: true, teacherId: null };
    expect(store.countStudents).toHaveBeenCalledWith(expectedScope);
    expect(store.countCourses).toHaveBeenCalledWith(expectedScope);
    expect(store.countActiveEnrollments).toHaveBeenCalledWith(expectedScope, now);
    expect(store.listLiveNow).toHaveBeenCalledWith(expectedScope, new Date(now.getTime() - LIVE_NOW_WINDOW_MS));
    expect(store.listErroredVideos).toHaveBeenCalledWith(expectedScope, now);
    expect(store.listCappedEnrollments).toHaveBeenCalledWith(expectedScope);
    expect(store.listExpiringEnrollments).toHaveBeenCalledWith(expectedScope, now);
    expect(store.listNeverLoggedIn).toHaveBeenCalledWith(expectedScope);
    expect(store.listDraftCourses).toHaveBeenCalledWith(expectedScope);
  });

  it("resolves teacher scope and threads teacherId = viewerId to every store call", async () => {
    getViewerRoleMock.mockResolvedValueOnce("teacher");
    const store = makeFakeStore();

    const { getDashboardSnapshot } = await import("./dashboard-data");
    await getDashboardSnapshot("teacher-1", { store, now });

    const expectedScope = { isAdmin: false, teacherId: "teacher-1" };
    expect(store.countStudents).toHaveBeenCalledWith(expectedScope);
    expect(store.countCourses).toHaveBeenCalledWith(expectedScope);
    expect(store.countActiveEnrollments).toHaveBeenCalledWith(expectedScope, now);
    expect(store.listLiveNow).toHaveBeenCalledWith(expectedScope, new Date(now.getTime() - LIVE_NOW_WINDOW_MS));
    expect(store.listErroredVideos).toHaveBeenCalledWith(expectedScope, now);
    expect(store.listCappedEnrollments).toHaveBeenCalledWith(expectedScope);
    expect(store.listExpiringEnrollments).toHaveBeenCalledWith(expectedScope, now);
    expect(store.listNeverLoggedIn).toHaveBeenCalledWith(expectedScope);
    expect(store.listDraftCourses).toHaveBeenCalledWith(expectedScope);
  });

  it("defense-in-depth: a student (or null) role still resolves a scope, never throws", async () => {
    getViewerRoleMock.mockResolvedValueOnce("student");
    const store = makeFakeStore();

    const { getDashboardSnapshot } = await import("./dashboard-data");
    const snapshot = await getDashboardSnapshot("student-1", { store, now });

    expect(snapshot.scope).toEqual({ isAdmin: false, teacherId: "student-1" });
  });

  it("defaults `now` to the real clock when not injected", async () => {
    getViewerRoleMock.mockResolvedValueOnce("admin");
    const store = makeFakeStore();

    const { getDashboardSnapshot } = await import("./dashboard-data");
    await getDashboardSnapshot("admin-1", { store });

    expect(store.countActiveEnrollments).toHaveBeenCalledWith({ isAdmin: true, teacherId: null }, expect.any(Date));
  });
});

describe("getLiveNow", () => {
  const now = new Date("2026-07-17T12:00:00Z");

  it("resolves scope and returns the store's live-now rows for the LIVE_NOW_WINDOW_MS window", async () => {
    getViewerRoleMock.mockResolvedValueOnce("teacher");
    const rows = [{ userId: "u1", name: "Alice", lastSeenAt: now }];
    const store = makeFakeStore({ listLiveNow: vi.fn().mockResolvedValue(rows) });

    const { getLiveNow } = await import("./dashboard-data");
    const result = await getLiveNow("teacher-1", { store, now });

    expect(store.listLiveNow).toHaveBeenCalledWith(
      { isAdmin: false, teacherId: "teacher-1" },
      new Date(now.getTime() - LIVE_NOW_WINDOW_MS),
    );
    expect(result).toEqual(rows);
  });
});
