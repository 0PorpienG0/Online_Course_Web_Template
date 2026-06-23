import { describe, it, expect } from "vitest";
import {
  BEAT_SECONDS,
  MAX_INTERVAL_SECONDS,
  TOKEN_TTL_SECONDS,
} from "./constants";

// TC6 — Tunable invariant assertions. These run over the real exported constants
// so a future edit that silently breaks gap-free re-mint fails loudly.
//
// Invariant chain (Decision 6 / CC-6):
//   BEAT_SECONDS <= MAX_INTERVAL_SECONDS  — a normal beat must never be clamped
//   MAX_INTERVAL_SECONDS * 2 <= TOKEN_TTL_SECONDS  — ≥1 dropped beat of headroom
//
// If either assertion fails, the constants have drifted out of safe range.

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
