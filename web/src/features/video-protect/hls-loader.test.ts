// TC3 / TC4 (CC-4) — hls-loader ref-freshness tests.
//
// TC4 is the critical test: overwrite the token ref mid-stream and assert the
// NEXT request carries the NEW token — proving no stale closure.
//
// We test `appendToken` directly (pure, synchronous, no hls.js dependency) so
// the ref-freshness assertion is fully deterministic without any network or
// browser involvement. The test file therefore runs in the default Node
// environment (no jsdom pragma needed).
//
// If you want to also test the loader class plumbing (wiring between the
// class's load() method and appendToken), add jsdom tests in a separate block
// with `// @vitest-environment jsdom`. For CI purity we keep this file Node-only.

import { describe, it, expect } from "vitest";
import { appendToken, createTokenRef, type TokenRef } from "./token-ref";

// ---------------------------------------------------------------------------
// appendToken — pure URL rewriting
// ---------------------------------------------------------------------------

describe("appendToken", () => {
  it("returns the URL unchanged when ref.current is null", () => {
    const ref: TokenRef = { current: null };
    const url = "https://cdn.example.com/video/seg-0.ts";
    expect(appendToken(url, ref)).toBe(url);
  });

  it("appends token and expires as the first query params (no existing ?)", () => {
    const ref = createTokenRef({ token: "abc123", expires: 1_700_000_000 });
    const result = appendToken("https://cdn.example.com/video/seg-0.ts", ref);
    expect(result).toBe(
      "https://cdn.example.com/video/seg-0.ts?token=abc123&expires=1700000000",
    );
  });

  it("appends token and expires with & when the URL already has query params", () => {
    const ref = createTokenRef({ token: "tok", expires: 999 });
    const result = appendToken(
      "https://cdn.example.com/master.m3u8?resolution=1080p",
      ref,
    );
    expect(result).toBe(
      "https://cdn.example.com/master.m3u8?resolution=1080p&token=tok&expires=999",
    );
  });

  it("URL-encodes special characters in the token", () => {
    const ref = createTokenRef({ token: "a+b/c=d", expires: 1 });
    const result = appendToken("https://cdn.example.com/v/seg.ts", ref);
    // encodeURIComponent converts + → %2B, / → %2F, = → %3D
    expect(result).toContain("token=a%2Bb%2Fc%3Dd");
  });
});

// ---------------------------------------------------------------------------
// TC4 — Ref-freshness (the critical stale-closure test)
//
// The loader reads `ref.current` on every call, not at construction time.
// After the heartbeat overwrites `ref.current`, the very next call to
// appendToken must carry the NEW token — not the old one.
// ---------------------------------------------------------------------------

describe("TC4 — ref-freshness: overwriting ref.current is visible to the next call", () => {
  it("reads the LIVE ref value — new token is picked up after ref overwrite", () => {
    // Create a shared ref, pre-seeded with token A.
    const ref = createTokenRef({ token: "A", expires: 1 });

    // First call — token A is in the ref.
    const url1 = appendToken("https://cdn.example.com/seg-1.ts", ref);
    expect(url1).toContain("token=A");
    expect(url1).toContain("expires=1");

    // Simulate a heartbeat response overwriting the ref (controller does this).
    ref.current = { token: "B", expires: 2 };

    // Second call — must carry token B, not the stale token A.
    const url2 = appendToken("https://cdn.example.com/seg-2.ts", ref);
    expect(url2).toContain("token=B");
    expect(url2).toContain("expires=2");
    // Double-check the stale token is gone.
    expect(url2).not.toContain("token=A");
  });

  it("multiple successive overwrites — always reads the most recent value", () => {
    const ref = createTokenRef({ token: "T1", expires: 100 });

    expect(appendToken("https://cdn.example.com/seg.ts", ref)).toContain(
      "token=T1",
    );

    ref.current = { token: "T2", expires: 200 };
    expect(appendToken("https://cdn.example.com/seg.ts", ref)).toContain(
      "token=T2",
    );

    ref.current = { token: "T3", expires: 300 };
    expect(appendToken("https://cdn.example.com/seg.ts", ref)).toContain(
      "token=T3",
    );
  });

  it("after overwrite to null, returns URL unchanged (token cleared)", () => {
    const ref = createTokenRef({ token: "active", expires: 999 });

    // First call has token.
    expect(appendToken("https://cdn.example.com/seg.ts", ref)).toContain(
      "token=active",
    );

    // Clear the ref (e.g., on logout or capped).
    ref.current = null;

    // Next call returns bare URL.
    const bare = "https://cdn.example.com/seg.ts";
    expect(appendToken(bare, ref)).toBe(bare);
  });

  it("controller stale-closure guard: ref object identity is stable after overwrite", () => {
    // The ref object itself never changes — only `.current` is mutated.
    // This mirrors how the controller hands the same ref to the loader once
    // and then writes .current on every heartbeat.
    const ref = createTokenRef({ token: "initial", expires: 0 });
    const originalRef = ref;

    ref.current = { token: "rotated", expires: 1_000 };

    // Same object identity.
    expect(ref).toBe(originalRef);
    // Content updated.
    expect(originalRef.current?.token).toBe("rotated");
  });
});
