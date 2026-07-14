import { describe, it, expect } from "vitest";
import {
  clampPosition,
  resolveSavePosition,
  type ResolveSavePositionInput,
} from "./save-position-core";

// Lane D — savePosition core logic tests.
// Default node environment (pure function tests — no Prisma, no cookies).
//
// Acceptance criteria:
//   AC1: clampPosition honours [0, duration] bounds and floors to an integer.
//   AC2: clampPosition with null/undefined/non-finite duration clamps only to >= 0.
//   AC3: resolveSavePosition returns {write:false, reason:"unauthorized"} when guard fails.
//   AC4: resolveSavePosition propagates each AuthorizeRefuseReason from authorizeLesson.
//   AC5: resolveSavePosition returns {write:true, enrollmentId, seconds} on happy path.
//   AC6: The seconds in the happy-path result are clamped (never trust the client value).

// ── Fixtures ─────────────────────────────────────────────────────────────────

const enrollment = {
  id: "enr-1",
  userId: "user-1",
  courseId: "course-1",
  watchSecondsUsed: 0,
  watchCapSeconds: null,
  expiresAt: null,
};

const guardOk: ResolveSavePositionInput["guard"] = {
  ok: true,
  session: {} as never, // opaque — core only checks ok
  user: {
    id: "user-1",
    email: "u@example.com",
    name: "User One",
    emailVerified: true,
    // admin plugin (T1) widens the inferred Better Auth user type with
    // `banned` — not read by this pure core, but required to satisfy
    // SessionGuardResult's type post-plugin.
    banned: false,
    // mustChangePassword additionalField (ST-1, D3) — not read by this pure
    // core, but the inferred session user type now requires it.
    mustChangePassword: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
};

const guardFail: ResolveSavePositionInput["guard"] = {
  ok: false,
  status: 401,
};

const authorizeOk: ResolveSavePositionInput["authorize"] = {
  ok: true,
  bunnyVideoId: "bunny-vid-abc",
  courseId: "course-1",
  enrollment,
};

// ── clampPosition ─────────────────────────────────────────────────────────────

describe("clampPosition", () => {
  // ── below zero ──────────────────────────────────────────────────────────────

  it("seconds < 0 → 0 (floor to zero boundary)", () => {
    // AC1: negative input always returns 0
    expect(clampPosition(-1, 100)).toBe(0);
  });

  it("seconds == 0 → 0 (at lower boundary)", () => {
    // AC1: zero is valid and passes through
    expect(clampPosition(0, 100)).toBe(0);
  });

  it("mid value passes through floored (e.g. 45.9 with duration 100 → 45)", () => {
    // AC1: interior value is floored to integer
    expect(clampPosition(45.9, 100)).toBe(45);
  });

  it("seconds == duration → duration (inclusive upper boundary)", () => {
    // AC1: exactly at duration is allowed
    expect(clampPosition(100, 100)).toBe(100);
  });

  it("seconds > duration → duration (clamped to upper boundary)", () => {
    // AC1: value beyond duration is clamped
    expect(clampPosition(150, 100)).toBe(100);
  });

  it("fractional seconds that would exceed duration are clamped, not just floored", () => {
    // 100.7 floored is 100, which equals duration 100 → should be 100
    expect(clampPosition(100.7, 100)).toBe(100);
  });

  // ── null / non-finite duration ───────────────────────────────────────────────

  it("duration null → only >= 0 clamp (positive value passes through floored)", () => {
    // AC2: no upper bound when duration is null
    expect(clampPosition(9999, null)).toBe(9999);
  });

  it("duration null, seconds < 0 → 0 (lower bound still applies)", () => {
    // AC2: lower bound still enforced with null duration
    expect(clampPosition(-5, null)).toBe(0);
  });

  it("duration Infinity → treated as non-finite, only >= 0 clamp", () => {
    // AC2: non-finite duration → no upper clamp
    expect(clampPosition(9999, Infinity)).toBe(9999);
  });

  it("duration 0 → seconds clamped to 0 regardless of input", () => {
    // Edge: zero-length content
    expect(clampPosition(50, 0)).toBe(0);
  });

  // ── NaN and edge inputs ──────────────────────────────────────────────────────

  it("NaN seconds → 0", () => {
    // AC2: NaN treated as 0
    expect(clampPosition(NaN, 100)).toBe(0);
  });

  it("-Infinity seconds → 0", () => {
    // AC2: -Infinity treated as 0
    expect(clampPosition(-Infinity, 100)).toBe(0);
  });

  it("+Infinity seconds with a finite duration → duration", () => {
    // +Infinity > any finite duration → clamp to duration
    expect(clampPosition(Infinity, 100)).toBe(100);
  });

  it("+Infinity seconds with null duration → 0 (non-finite, treated as 0 fallback)", () => {
    // Both seconds and duration non-finite → fallback to 0
    expect(clampPosition(Infinity, null)).toBe(0);
  });
});

// ── resolveSavePosition ───────────────────────────────────────────────────────

describe("resolveSavePosition", () => {
  // ── guard failures ───────────────────────────────────────────────────────────

  it("AC3 — guard not ok → {write:false, reason:'unauthorized'}", () => {
    const result = resolveSavePosition({
      guard: guardFail,
      authorize: authorizeOk,
      seconds: 30,
      duration: 120,
    });
    expect(result).toEqual({ write: false, reason: "unauthorized" });
  });

  // ── authorize failures ───────────────────────────────────────────────────────

  it("AC4 — authorize reason 'not_found' → {write:false, reason:'not_found'}", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: { ok: false, reason: "not_found" },
      seconds: 30,
      duration: 120,
    });
    expect(result).toEqual({ write: false, reason: "not_found" });
  });

  it("AC4 — authorize reason 'none' → {write:false, reason:'none'}", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: { ok: false, reason: "none" },
      seconds: 30,
      duration: 120,
    });
    expect(result).toEqual({ write: false, reason: "none" });
  });

  it("AC4 — authorize reason 'expired' → {write:false, reason:'expired'}", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: { ok: false, reason: "expired" },
      seconds: 30,
      duration: 120,
    });
    expect(result).toEqual({ write: false, reason: "expired" });
  });

  it("AC4 — authorize reason 'capped' → {write:false, reason:'capped'}", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: { ok: false, reason: "capped" },
      seconds: 30,
      duration: 120,
    });
    expect(result).toEqual({ write: false, reason: "capped" });
  });

  // ── happy path ───────────────────────────────────────────────────────────────

  it("AC5 — guard ok + authorize ok → {write:true, enrollmentId, seconds}", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: 50,
      duration: 120,
    });
    expect(result).toEqual({
      write: true,
      enrollmentId: "enr-1",
      seconds: 50,
      completed: false,
    });
  });

  it("AC5 — enrollmentId comes from authorize.enrollment.id (server-resolved, not client)", () => {
    // Verifies the IDOR-safe pattern: enrollmentId is from the server-authorized row.
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: { ...authorizeOk, enrollment: { ...enrollment, id: "enr-server-42" } },
      seconds: 10,
      duration: 120,
    });
    if (result.write) {
      expect(result.enrollmentId).toBe("enr-server-42");
    } else {
      throw new Error("Expected write:true");
    }
  });

  // ── clamp applied in happy path ───────────────────────────────────────────────

  it("AC6 — client seconds > duration → clamped to duration in the write result", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: 999,  // client supplied a value way beyond the duration
      duration: 120,
    });
    if (result.write) {
      expect(result.seconds).toBe(120);
    } else {
      throw new Error("Expected write:true");
    }
  });

  it("AC6 — client seconds < 0 → clamped to 0 in the write result", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: -10,
      duration: 120,
    });
    if (result.write) {
      expect(result.seconds).toBe(0);
    } else {
      throw new Error("Expected write:true");
    }
  });

  it("AC6 — fractional seconds are floored (e.g. 45.9 → 45)", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: 45.9,
      duration: 120,
    });
    if (result.write) {
      expect(result.seconds).toBe(45);
    } else {
      throw new Error("Expected write:true");
    }
  });

  it("AC6 — NaN seconds → 0 after clamp", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: NaN,
      duration: 120,
    });
    if (result.write) {
      expect(result.seconds).toBe(0);
    } else {
      throw new Error("Expected write:true");
    }
  });

  it("AC6 — null duration: large seconds value passes through (no upper clamp)", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: 99999,
      duration: null,
    });
    if (result.write) {
      expect(result.seconds).toBe(99999);
    } else {
      throw new Error("Expected write:true");
    }
  });

  // ── completed flag (D3/D6) ───────────────────────────────────────────────────

  it("AC7 — completed omitted → verdict.completed === false (write:true, correct enrollmentId, clamped seconds)", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: 999,
      duration: 120,
    });
    expect(result).toEqual({
      write: true,
      enrollmentId: "enr-1",
      seconds: 120,
      completed: false,
    });
  });

  it("AC7 — completed: true → verdict.completed === true", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: 50,
      duration: 120,
      completed: true,
    });
    expect(result).toEqual({
      write: true,
      enrollmentId: "enr-1",
      seconds: 50,
      completed: true,
    });
  });

  it("AC7 — completed: false → verdict.completed === false", () => {
    const result = resolveSavePosition({
      guard: guardOk,
      authorize: authorizeOk,
      seconds: 50,
      duration: 120,
      completed: false,
    });
    expect(result).toEqual({
      write: true,
      enrollmentId: "enr-1",
      seconds: 50,
      completed: false,
    });
  });

  // ── skip-path assertions still hold without `completed` ─────────────────────

  it("AC7 — skip paths do not carry a completed field", () => {
    const guardFailResult = resolveSavePosition({
      guard: guardFail,
      authorize: authorizeOk,
      seconds: 30,
      duration: 120,
    });
    expect(guardFailResult).toEqual({ write: false, reason: "unauthorized" });

    const authorizeFailResult = resolveSavePosition({
      guard: guardOk,
      authorize: { ok: false, reason: "capped" },
      seconds: 30,
      duration: 120,
    });
    expect(authorizeFailResult).toEqual({ write: false, reason: "capped" });
  });
});
