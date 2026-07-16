import { describe, expect, it } from "vitest";

import { BEAT_SECONDS } from "@/features/video-protect/constants";
import { accountFixtureNow, accountFixtures } from "./account-fixtures";
import {
  deriveAccountView,
  LEASE_ACTIVE_WINDOW_SECONDS,
  type AccountInput,
} from "./account-core";

// account-core — pure view-model for the /account redesign (subtask 1 of the
// account-page rebuild). Coverage:
//   - all three lease statuses (none / active / idle)
//   - the exact active/idle boundary at LEASE_ACTIVE_WINDOW_SECONDS
//   - clock-skew (future lastSeenAt) treated as active, never a negative age
//   - every Role's Thai label, exhaustively
//   - the empty-name fixture derives without throwing (email still identifies)
//   - LEASE_ACTIVE_WINDOW_SECONDS tracks BEAT_SECONDS, not a bare literal
//   - every accountFixtures entry derives cleanly and the set covers all 3
//     lease statuses, so a later edit can't silently gut the coverage
//     AccountSummary's own tests lean on

const NOW = new Date("2026-07-16T09:00:00+07:00");

function baseInput(overrides: Partial<AccountInput> = {}): AccountInput {
  return {
    name: "สมชาย ใจดี",
    email: "somchai@example.com",
    role: "student",
    createdAt: new Date("2026-01-01T00:00:00+07:00"),
    lease: null,
    ...overrides,
  };
}

describe("LEASE_ACTIVE_WINDOW_SECONDS", () => {
  it("is derived from BEAT_SECONDS (four missed beats = gone), not a bare literal", () => {
    expect(LEASE_ACTIVE_WINDOW_SECONDS).toBe(BEAT_SECONDS * 4);
  });
});

describe("deriveAccountView — lease status", () => {
  it("is 'none' when there is no lease row", () => {
    const view = deriveAccountView(baseInput({ lease: null }), NOW);
    expect(view.lease.status).toBe("none");
    expect(view.lease.lastSeenAt).toBeNull();
  });

  it("is 'active' well inside the window", () => {
    const lastSeenAt = new Date(NOW.getTime() - 5 * 1000);
    const view = deriveAccountView(baseInput({ lease: { lastSeenAt } }), NOW);
    expect(view.lease.status).toBe("active");
    expect(view.lease.lastSeenAt).toEqual(lastSeenAt);
  });

  it("is 'active' at EXACTLY the boundary (age === LEASE_ACTIVE_WINDOW_SECONDS)", () => {
    const lastSeenAt = new Date(NOW.getTime() - LEASE_ACTIVE_WINDOW_SECONDS * 1000);
    const view = deriveAccountView(baseInput({ lease: { lastSeenAt } }), NOW);
    expect(view.lease.status).toBe("active");
  });

  it("is 'idle' one second past the boundary", () => {
    const lastSeenAt = new Date(NOW.getTime() - (LEASE_ACTIVE_WINDOW_SECONDS + 1) * 1000);
    const view = deriveAccountView(baseInput({ lease: { lastSeenAt } }), NOW);
    expect(view.lease.status).toBe("idle");
  });

  it("is 'idle' comfortably outside the window (hours ago)", () => {
    const lastSeenAt = new Date(NOW.getTime() - 6 * 3600 * 1000);
    const view = deriveAccountView(baseInput({ lease: { lastSeenAt } }), NOW);
    expect(view.lease.status).toBe("idle");
  });

  it("treats a clock-skewed future lastSeenAt as active, never a negative-age bug", () => {
    const lastSeenAt = new Date(NOW.getTime() + 30 * 1000);
    const view = deriveAccountView(baseInput({ lease: { lastSeenAt } }), NOW);
    expect(view.lease.status).toBe("active");
  });
});

describe("deriveAccountView — role labels (Thai, exhaustive)", () => {
  it("labels student as นักเรียน", () => {
    expect(deriveAccountView(baseInput({ role: "student" }), NOW).roleLabel).toBe("นักเรียน");
  });

  it("labels teacher as ผู้สอน", () => {
    expect(deriveAccountView(baseInput({ role: "teacher" }), NOW).roleLabel).toBe("ผู้สอน");
  });

  it("labels admin as ผู้ดูแลระบบ", () => {
    expect(deriveAccountView(baseInput({ role: "admin" }), NOW).roleLabel).toBe("ผู้ดูแลระบบ");
  });
});

describe("deriveAccountView — identity passthrough", () => {
  it("carries name, email, and memberSince straight through", () => {
    const createdAt = new Date("2025-03-04T00:00:00+07:00");
    const view = deriveAccountView(
      baseInput({ name: "Jane Doe", email: "jane@example.com", createdAt }),
      NOW,
    );
    expect(view.name).toBe("Jane Doe");
    expect(view.email).toBe("jane@example.com");
    expect(view.memberSince).toEqual(createdAt);
  });

  it("does not crash on an empty name — email still identifies the user", () => {
    const view = deriveAccountView(baseInput({ name: "", role: "admin", lease: null }), NOW);
    expect(view.name).toBe("");
    expect(view.email).toBe("somchai@example.com");
    expect(view.roleLabel).toBe("ผู้ดูแลระบบ");
  });
});

describe("accountFixtures — fixture-set coverage", () => {
  it("derives every fixture without throwing", () => {
    for (const fixture of accountFixtures) {
      expect(() => deriveAccountView(fixture.input, accountFixtureNow)).not.toThrow();
    }
  });

  it("covers all three lease statuses across the fixture set", () => {
    const statuses = new Set(
      accountFixtures.map((fixture) => deriveAccountView(fixture.input, accountFixtureNow).lease.status),
    );
    expect(statuses).toEqual(new Set(["active", "idle", "none"]));
  });

  it("includes the empty-name degrade case", () => {
    const hasEmptyName = accountFixtures.some((fixture) => fixture.input.name === "");
    expect(hasEmptyName).toBe(true);
  });
});
