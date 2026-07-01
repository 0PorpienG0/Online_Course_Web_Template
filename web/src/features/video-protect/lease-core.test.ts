import { describe, it, expect, vi } from "vitest";
import { applyLease, type LeaseStore } from "./lease-core";

// Auth rework — applyLease. Concurrency-cap-of-1: mirrors the authorizeLesson
// store-interface DI pattern (fakeStore helpers, fixed fixtures, named
// branches). All decision logic tested offline with a fake LeaseStore whose
// call args mirror the real prisma upsert/updateMany shapes 1:1 (userId,
// playbackToken, now) — see stores.ts's leaseStore for the prisma-backed
// implementation these args map onto.

function fakeLeaseStore(opts: { renewCount: number }): LeaseStore & {
  claimCalls: Array<{ userId: string; playbackToken: string; now: Date }>;
  renewCalls: Array<{ userId: string; playbackToken: string; now: Date }>;
} {
  const claimCalls: Array<{ userId: string; playbackToken: string; now: Date }> = [];
  const renewCalls: Array<{ userId: string; playbackToken: string; now: Date }> = [];
  return {
    claimCalls,
    renewCalls,
    async claim(userId, playbackToken, now) {
      claimCalls.push({ userId, playbackToken, now });
    },
    async renew(userId, playbackToken, now) {
      renewCalls.push({ userId, playbackToken, now });
      return opts.renewCount;
    },
  };
}

const now = new Date("2026-07-01T10:00:00.000Z");

describe("applyLease", () => {
  // ── token absent → lease skipped entirely ─────────────────────────────────

  it("token absent: skips the lease entirely (no claim, no renew) and returns ok", async () => {
    const store = fakeLeaseStore({ renewCount: 1 });

    const result = await applyLease(store, "user-1", undefined, false, now);

    expect(result).toEqual({ ok: true });
    expect(store.claimCalls).toHaveLength(0);
    expect(store.renewCalls).toHaveLength(0);
  });

  it("token absent: skips the lease even when claim=true", async () => {
    const store = fakeLeaseStore({ renewCount: 1 });

    const result = await applyLease(store, "user-1", undefined, true, now);

    expect(result).toEqual({ ok: true });
    expect(store.claimCalls).toHaveLength(0);
    expect(store.renewCalls).toHaveLength(0);
  });

  // ── claim: true → always wins, upserts, never taken_over ──────────────────

  it("claim: true always wins via upsert, never taken_over — even when a different token currently holds", async () => {
    // renewCount irrelevant to the claim path; set to 0 (as if another device
    // holds it) to prove claim doesn't consult the current holder at all.
    const store = fakeLeaseStore({ renewCount: 0 });

    const result = await applyLease(store, "user-1", "token-new", true, now);

    expect(result).toEqual({ ok: true });
    expect(store.claimCalls).toEqual([
      { userId: "user-1", playbackToken: "token-new", now },
    ]);
    expect(store.renewCalls).toHaveLength(0);
  });

  // ── claim: false, holder path → renew succeeds ─────────────────────────────

  it("claim: false, still the holder: updateMany count 1 → ok", async () => {
    const store = fakeLeaseStore({ renewCount: 1 });

    const result = await applyLease(store, "user-1", "token-a", false, now);

    expect(result).toEqual({ ok: true });
    expect(store.renewCalls).toEqual([
      { userId: "user-1", playbackToken: "token-a", now },
    ]);
    expect(store.claimCalls).toHaveLength(0);
  });

  // ── claim: false, usurped → taken_over ─────────────────────────────────────

  it("claim: false, usurped by another device: updateMany count 0 → taken_over", async () => {
    const store = fakeLeaseStore({ renewCount: 0 });

    const result = await applyLease(store, "user-1", "token-stale", false, now);

    expect(result).toEqual({ ok: false, reason: "taken_over" });
    expect(store.renewCalls).toEqual([
      { userId: "user-1", playbackToken: "token-stale", now },
    ]);
  });

  // ── claim: false, missing lease row → fail closed ──────────────────────────

  it("claim: false, missing lease row: updateMany count 0 → taken_over (fail closed, not fail open)", async () => {
    // A missing row and a mismatched token are indistinguishable from
    // updateMany's perspective — both yield count 0 — and both MUST fail
    // closed. This test pins that a "no row at all" scenario is not special-
    // cased into an "ok" result.
    const store = fakeLeaseStore({ renewCount: 0 });

    const result = await applyLease(store, "user-1", "token-a", false, now);

    expect(result).toEqual({ ok: false, reason: "taken_over" });
  });

  // ── exact call-shape assertions using vi.fn spies ──────────────────────────

  it("claim path calls store.claim exactly once with (userId, playbackToken, now)", async () => {
    const claim = vi.fn(async () => {});
    const renew = vi.fn(async () => 1);
    const store: LeaseStore = { claim, renew };

    await applyLease(store, "user-42", "tok-xyz", true, now);

    expect(claim).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledWith("user-42", "tok-xyz", now);
    expect(renew).not.toHaveBeenCalled();
  });

  it("renew path calls store.renew exactly once with (userId, playbackToken, now)", async () => {
    const claim = vi.fn(async () => {});
    const renew = vi.fn(async () => 1);
    const store: LeaseStore = { claim, renew };

    await applyLease(store, "user-42", "tok-xyz", false, now);

    expect(renew).toHaveBeenCalledTimes(1);
    expect(renew).toHaveBeenCalledWith("user-42", "tok-xyz", now);
    expect(claim).not.toHaveBeenCalled();
  });
});
