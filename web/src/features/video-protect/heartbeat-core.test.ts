import { describe, it, expect } from "vitest";
import { applyHeartbeat, type HeartbeatInput } from "./heartbeat-core";
import { MAX_INTERVAL_SECONDS } from "./constants";

// TC1 (★★★) — applyHeartbeat core. Pure clock + cap logic tested offline with
// fixed Date values (no real clock). Mirrors the enrollment-guard.test.ts style:
// one describe block, named branches, fixed fixtures at the top.
//
// Four-outcome contract (lane-c-video-protect.md Decision 3):
//   first beat   → credited 0, lastBeatAt set, not capped
//   normal beat  → credited = delta (delta < MAX_INTERVAL)
//   clamped beat → credited = MAX_INTERVAL (delta > MAX_INTERVAL)
//   spammed beat → credited 0 (delta = 0)
//   cap boundary → used == cap → capped true; used one under → capped false
//   null cap     → never capped
//   credit-then-cap → beat that crosses cap still credits, then caps

const t0 = new Date("2026-06-13T10:00:00.000Z"); // anchor time

function msLater(base: Date, ms: number): Date {
  return new Date(base.getTime() + ms);
}

// Base enrollment state — uncapped, fresh session.
const base: HeartbeatInput = {
  watchSecondsUsed: 0,
  watchCapSeconds: null,
  lastBeatAt: null,
};

describe("applyHeartbeat", () => {
  // ── first beat ─────────────────────────────────────────────────────────────

  it("first beat: credits 0 when lastBeatAt is null, sets lastBeatAt to now", () => {
    const result = applyHeartbeat(
      { ...base, lastBeatAt: null, watchSecondsUsed: 50 },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(50); // +0
    expect(result.lastBeatAt).toBe(t0);
    expect(result.capped).toBe(false);
  });

  it("first beat: does not cap even when used is already at cap", () => {
    // watchSecondsUsed == cap but it's a first beat → credits 0 → stays at cap.
    // The cap is inclusive (>=), so result is capped.
    const result = applyHeartbeat(
      { watchSecondsUsed: 120, watchCapSeconds: 120, lastBeatAt: null },
      t0,
    );
    // credited 0 → used stays at 120 == cap → capped
    expect(result.watchSecondsUsed).toBe(120);
    expect(result.capped).toBe(true);
  });

  // ── normal beat (delta < MAX_INTERVAL) ────────────────────────────────────

  it("normal beat: credits the real delta when delta < MAX_INTERVAL_SECONDS", () => {
    const lastBeat = msLater(t0, -15_000); // 15 s ago
    const result = applyHeartbeat(
      { ...base, lastBeatAt: lastBeat, watchSecondsUsed: 30 },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(45); // +15
    expect(result.lastBeatAt).toBe(t0);
    expect(result.capped).toBe(false);
  });

  it("normal beat: delta of exactly MAX_INTERVAL_SECONDS is credited fully (not clamped)", () => {
    const lastBeat = msLater(t0, -MAX_INTERVAL_SECONDS * 1000);
    const result = applyHeartbeat(
      { ...base, lastBeatAt: lastBeat, watchSecondsUsed: 0 },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(MAX_INTERVAL_SECONDS);
    expect(result.capped).toBe(false);
  });

  // ── clamp (delta > MAX_INTERVAL) ──────────────────────────────────────────

  it("clamp: delta > MAX_INTERVAL_SECONDS credits exactly MAX_INTERVAL_SECONDS", () => {
    const lastBeat = msLater(t0, -(MAX_INTERVAL_SECONDS + 60) * 1000); // 90 s ago
    const result = applyHeartbeat(
      { ...base, lastBeatAt: lastBeat, watchSecondsUsed: 10 },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(10 + MAX_INTERVAL_SECONDS);
    expect(result.capped).toBe(false);
  });

  it("clamp: a very long delta (e.g. 1 hour) still credits only MAX_INTERVAL_SECONDS", () => {
    const lastBeat = msLater(t0, -3_600_000); // 1 h ago
    const result = applyHeartbeat(
      { ...base, lastBeatAt: lastBeat, watchSecondsUsed: 0 },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(MAX_INTERVAL_SECONDS);
  });

  // ── spammed beats (delta = 0) ──────────────────────────────────────────────

  it("spammed beat: delta 0 ms credits 0 seconds (floor rounds down)", () => {
    const result = applyHeartbeat(
      { ...base, lastBeatAt: t0, watchSecondsUsed: 99 },
      t0, // same timestamp
    );
    expect(result.watchSecondsUsed).toBe(99); // +0
    expect(result.capped).toBe(false);
  });

  it("spammed beat: delta < 1 s (fractional) credits 0 (floor)", () => {
    const lastBeat = msLater(t0, -500); // 0.5 s ago
    const result = applyHeartbeat(
      { ...base, lastBeatAt: lastBeat, watchSecondsUsed: 5 },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(5); // +0
  });

  // ── inclusive cap boundary ─────────────────────────────────────────────────

  it("cap boundary: used == cap after crediting → capped true", () => {
    // used=105, cap=120, delta=15 → used becomes 120 == cap → capped
    const lastBeat = msLater(t0, -15_000);
    const result = applyHeartbeat(
      { watchSecondsUsed: 105, watchCapSeconds: 120, lastBeatAt: lastBeat },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(120);
    expect(result.capped).toBe(true);
  });

  it("cap boundary: used one under cap after crediting → capped false", () => {
    // used=104, cap=120, delta=15 → used becomes 119 < 120 → not capped
    const lastBeat = msLater(t0, -15_000);
    const result = applyHeartbeat(
      { watchSecondsUsed: 104, watchCapSeconds: 120, lastBeatAt: lastBeat },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(119);
    expect(result.capped).toBe(false);
  });

  it("cap boundary: used already over cap before beat → capped true (carries through)", () => {
    const lastBeat = msLater(t0, -1_000); // 1 s
    const result = applyHeartbeat(
      { watchSecondsUsed: 121, watchCapSeconds: 120, lastBeatAt: lastBeat },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(122);
    expect(result.capped).toBe(true);
  });

  // ── watchCapSeconds == null → never capped ─────────────────────────────────

  it("watchCapSeconds == null: never capped even at huge watchSecondsUsed", () => {
    const lastBeat = msLater(t0, -15_000);
    const result = applyHeartbeat(
      { watchSecondsUsed: 999_999, watchCapSeconds: null, lastBeatAt: lastBeat },
      t0,
    );
    expect(result.capped).toBe(false);
    expect(result.watchSecondsUsed).toBe(999_999 + 15);
  });

  // ── credit-then-cap (beat that crosses the cap) ───────────────────────────

  it("credit-then-cap: a beat that crosses the cap credits the partial seconds then caps", () => {
    // used=115, cap=120, delta=15 → used becomes 130 (> cap) → capped true
    // The credit happens (115 → 130) before the cap check (130 >= 120 → capped).
    const lastBeat = msLater(t0, -15_000);
    const result = applyHeartbeat(
      { watchSecondsUsed: 115, watchCapSeconds: 120, lastBeatAt: lastBeat },
      t0,
    );
    expect(result.watchSecondsUsed).toBe(130); // full delta credited
    expect(result.capped).toBe(true);
  });

  // ── normal beat: lastBeatAt set to now ────────────────────────────────────

  it("normal beat: lastBeatAt in result is the now argument, regardless of branch", () => {
    const now = new Date("2026-06-13T15:30:00.000Z");
    const r1 = applyHeartbeat({ ...base, lastBeatAt: null }, now);
    expect(r1.lastBeatAt).toBe(now);

    const r2 = applyHeartbeat(
      { ...base, lastBeatAt: msLater(now, -15_000) },
      now,
    );
    expect(r2.lastBeatAt).toBe(now);
  });

  // ── pause beats: credit the partial, then reset the clock to null ──────────
  // A pause beat captures the seconds watched since the last beat (so pausing
  // can't dodge credit), but nulls lastBeatAt so the resume beat credits 0 and
  // the idle pause gap is never counted.

  it("pause beat: credits the partial delta like a normal beat but resets lastBeatAt to null", () => {
    const lastBeat = msLater(t0, -15_000);
    const result = applyHeartbeat(
      { ...base, lastBeatAt: lastBeat, watchSecondsUsed: 30 },
      t0,
      true,
    );
    expect(result.watchSecondsUsed).toBe(45); // +15 partial credited
    expect(result.lastBeatAt).toBeNull(); // clock reset for the resume beat
    expect(result.capped).toBe(false);
  });

  it("pause beat: a long delta is still clamped to MAX_INTERVAL_SECONDS, lastBeatAt null", () => {
    const lastBeat = msLater(t0, -3_600_000); // 1 h ago
    const result = applyHeartbeat(
      { ...base, lastBeatAt: lastBeat, watchSecondsUsed: 0 },
      t0,
      true,
    );
    expect(result.watchSecondsUsed).toBe(MAX_INTERVAL_SECONDS);
    expect(result.lastBeatAt).toBeNull();
  });

  it("pause beat on a fresh session (lastBeatAt null): credits 0, lastBeatAt stays null", () => {
    const result = applyHeartbeat(
      { ...base, lastBeatAt: null, watchSecondsUsed: 7 },
      t0,
      true,
    );
    expect(result.watchSecondsUsed).toBe(7); // +0
    expect(result.lastBeatAt).toBeNull();
  });

  it("pause beat: still caps when the partial credit crosses the cap", () => {
    const lastBeat = msLater(t0, -15_000);
    const result = applyHeartbeat(
      { watchSecondsUsed: 115, watchCapSeconds: 120, lastBeatAt: lastBeat },
      t0,
      true,
    );
    expect(result.watchSecondsUsed).toBe(130); // partial still credited
    expect(result.capped).toBe(true);
    expect(result.lastBeatAt).toBeNull();
  });
});
