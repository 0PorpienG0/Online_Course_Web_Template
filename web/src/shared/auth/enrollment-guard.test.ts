import { describe, it, expect } from "vitest";
import {
  getActiveEnrollment,
  type EnrollmentRow,
  type EnrollmentStore,
} from "./enrollment-guard";

// LE-1 / LE-6 (★★★) — getActiveEnrollment. The shared access gate for the watch
// route (Lane E) and mintToken (Lane C C2). Pure decision logic over an injected
// store so it tests offline, mirroring validateSession. Refuse is reason-typed
// (none | expired | capped) so callers can render the right message; "none"
// covers both "never enrolled" and "row missing".
function fakeStore(rows: EnrollmentRow[]): EnrollmentStore {
  const byKey = new Map(rows.map((r) => [`${r.userId}:${r.courseId}`, r]));
  return {
    findByUserAndCourse: async (userId, courseId) =>
      byKey.get(`${userId}:${courseId}`) ?? null,
  };
}

const now = new Date("2026-06-09T12:00:00.000Z");
const future = new Date("2026-06-09T13:00:00.000Z");
const past = new Date("2026-06-09T11:00:00.000Z");

const active: EnrollmentRow = {
  id: "enr-1",
  userId: "user-1",
  courseId: "course-1",
  watchSecondsUsed: 0,
  watchCapSeconds: null,
  expiresAt: null,
};

describe("getActiveEnrollment", () => {
  it("refuses with reason 'none' when the user is not enrolled", async () => {
    const store = fakeStore([active]);
    expect(
      await getActiveEnrollment(store, "user-1", "other-course", now),
    ).toEqual({ ok: false, reason: "none" });
    expect(
      await getActiveEnrollment(store, "other-user", "course-1", now),
    ).toEqual({ ok: false, reason: "none" });
  });

  it("returns ok for a lifetime, uncapped enrollment", async () => {
    const store = fakeStore([active]);
    expect(await getActiveEnrollment(store, "user-1", "course-1", now)).toEqual({
      ok: true,
      enrollment: active,
    });
  });

  it("refuses 'expired' when expiresAt is in the past", async () => {
    const store = fakeStore([{ ...active, expiresAt: past }]);
    expect(await getActiveEnrollment(store, "user-1", "course-1", now)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("refuses 'expired' at the exact boundary (expiresAt == now)", async () => {
    const store = fakeStore([{ ...active, expiresAt: now }]);
    expect(await getActiveEnrollment(store, "user-1", "course-1", now)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("stays active when expiresAt is in the future", async () => {
    const store = fakeStore([{ ...active, expiresAt: future }]);
    expect(await getActiveEnrollment(store, "user-1", "course-1", now)).toEqual({
      ok: true,
      enrollment: { ...active, expiresAt: future },
    });
  });

  it("treats expiresAt == null as lifetime (never expires)", async () => {
    const store = fakeStore([{ ...active, expiresAt: null }]);
    const res = await getActiveEnrollment(store, "user-1", "course-1", now);
    expect(res.ok).toBe(true);
  });

  it("refuses 'capped' when watchSecondsUsed >= watchCapSeconds", async () => {
    const store = fakeStore([
      { ...active, watchCapSeconds: 120, watchSecondsUsed: 121 },
    ]);
    expect(await getActiveEnrollment(store, "user-1", "course-1", now)).toEqual({
      ok: false,
      reason: "capped",
    });
  });

  it("refuses 'capped' at the exact boundary (used == cap)", async () => {
    const store = fakeStore([
      { ...active, watchCapSeconds: 120, watchSecondsUsed: 120 },
    ]);
    expect(await getActiveEnrollment(store, "user-1", "course-1", now)).toEqual({
      ok: false,
      reason: "capped",
    });
  });

  it("stays active one second under the cap (used < cap)", async () => {
    const store = fakeStore([
      { ...active, watchCapSeconds: 120, watchSecondsUsed: 119 },
    ]);
    const res = await getActiveEnrollment(store, "user-1", "course-1", now);
    expect(res.ok).toBe(true);
  });

  it("treats watchCapSeconds == null as uncapped (skips the cap check)", async () => {
    const store = fakeStore([
      { ...active, watchCapSeconds: null, watchSecondsUsed: 999_999 },
    ]);
    const res = await getActiveEnrollment(store, "user-1", "course-1", now);
    expect(res.ok).toBe(true);
  });

  it("checks expiry before the cap (expired wins when both fail)", async () => {
    const store = fakeStore([
      {
        ...active,
        expiresAt: past,
        watchCapSeconds: 120,
        watchSecondsUsed: 200,
      },
    ]);
    expect(await getActiveEnrollment(store, "user-1", "course-1", now)).toEqual({
      ok: false,
      reason: "expired",
    });
  });
});
