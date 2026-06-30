import { describe, it, expect } from "vitest";
import {
  BEAT_SECONDS,
  MAX_INTERVAL_SECONDS,
  TOKEN_TTL_SECONDS,
  THUMB_TOKEN_TTL_SECONDS,
} from "./constants";

// TC6 — Tunable invariant assertions. These run over the real exported constants
// so a future edit that silently breaks gap-free re-mint fails loudly.
//
// Invariant chain (Decision 6 / CC-6):
//   BEAT_SECONDS <= MAX_INTERVAL_SECONDS  — a normal beat must never be clamped
//   MAX_INTERVAL_SECONDS * 2 <= TOKEN_TTL_SECONDS  — ≥1 dropped beat of headroom
//
// If either assertion fails, the constants have drifted out of safe range.

// TC-THUMB — Thumbnail token TTL is deliberately decoupled from the stream token
// invariant chain. The stream token is short-lived and rotated every heartbeat so
// a leaked stream URL dies in minutes. Seek sprite sheets are low-value and
// re-fetched constantly, so their token is minted ONCE and never rotated: a
// stable, long-lived URL lets the browser HTTP cache key on it (rotation would
// bust the cache on every beat for byte-identical sheets).
describe("video-protect constants — thumbnail token TTL", () => {
  it("THUMB_TOKEN_TTL_SECONDS is 21600 (6 hours)", () => {
    expect(THUMB_TOKEN_TTL_SECONDS).toBe(21600);
  });

  it("THUMB_TOKEN_TTL_SECONDS >> TOKEN_TTL_SECONDS (stable cacheable URL vs. rotating stream token)", () => {
    // Thumbnail tokens are long-lived for HTTP cache stability; stream tokens
    // are short-lived so a stolen URL dies in minutes.
    expect(THUMB_TOKEN_TTL_SECONDS).toBeGreaterThan(TOKEN_TTL_SECONDS);
  });
});

describe("video-protect constants — tunable invariant chain", () => {
  it("BEAT_SECONDS <= MAX_INTERVAL_SECONDS (normal beats are never clamped)", () => {
    expect(BEAT_SECONDS).toBeLessThanOrEqual(MAX_INTERVAL_SECONDS);
  });

  it("MAX_INTERVAL_SECONDS * 2 <= TOKEN_TTL_SECONDS (headroom for gap-free re-mint)", () => {
    expect(MAX_INTERVAL_SECONDS * 2).toBeLessThanOrEqual(TOKEN_TTL_SECONDS);
  });

  it("constants have the expected baseline values", () => {
    expect(BEAT_SECONDS).toBe(15);
    expect(MAX_INTERVAL_SECONDS).toBe(30);
    expect(TOKEN_TTL_SECONDS).toBe(300);
  });
});
