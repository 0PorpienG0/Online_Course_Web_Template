// @vitest-environment jsdom
//
// use-thumbnail-track — hook acceptance tests (pure-local generation, no fetch).
//
// The hook no longer performs any network request — it delegates to
// thumbnailFrameFor() (closed-form sprite-sheet arithmetic) so these tests
// need no fetch mocking, no async waiting, and no state drain.
//
//   TT1 — Happy path: hlsUrl + loaded videoRef → resolver maps time=100 to
//          expected sprite-sheet crop (hand-computed against thumbnail-frame.ts).
//   TT2 — Token appended: seeded tokenRef → returned frame.url includes
//          ?token=T&expires=123 and no #; null token → url has no ?token.
//   TT3 — Base URL derivation: playlist.m3u8 → frame.url starts with the
//          correct directory path (seek/_N.jpg).
//   TT4 — Null hlsUrl → resolver returns null.
//   TT5 — Metadata not loaded: duration=0 or NaN → null;
//          videoRef.current=null → null.
//   TT6 — Stable identity: same props across re-renders → same resolver ref.
//   TT7 — Past-end clamp: time > duration → last frame, not null.

import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import React from "react";
import { useThumbnailTrack, useThumbnailPrefetch } from "./use-thumbnail-track";
import type { TokenRef } from "@/features/video-protect/token-ref";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const HLS_URL = "https://h.b-cdn.net/vid123/playlist.m3u8";
const BASE_URL = "https://h.b-cdn.net/vid123/";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a fake videoRef whose `.current` carries just the three metadata
 * fields the hook reads lazily. Override any field to test guard paths.
 */
function makeVideoRef(
  over?: Partial<{ duration: number; videoWidth: number; videoHeight: number }>,
): React.RefObject<HTMLVideoElement | null> {
  return {
    current: {
      duration: 1657,
      videoWidth: 1280,
      videoHeight: 720,
      ...over,
    } as unknown as HTMLVideoElement,
  };
}

// ===========================================================================
// TT1 — Happy path
// ===========================================================================

describe("useThumbnailTrack — happy path (TT1)", () => {
  it("resolver maps time=100 to the expected sprite-sheet crop", () => {
    // Hand-computed for duration=1657, videoWidth=1280, videoHeight=720, time=100:
    //
    //   count    = floor(1657 / 2)              = 828
    //   interval = 1657 / 828                   ≈ 2.001208
    //   frame    = floor(100 / 2.001208)         = 49
    //   sheet    = floor(49 / 36)                = 1
    //   slot     = 49 % 36                       = 13
    //   row      = floor(13 / 6)                 = 2
    //   col      = 13 % 6                        = 1
    //   x        = col * 300                     = 300
    //   y        = row * (300 * 720 / 1280)      = 337.5
    //   url      = BASE_URL + "seek/_1.jpg"
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );

    const frame = result.current(100);
    expect(frame).not.toBeNull();
    expect(frame!.url).toContain(`${BASE_URL}seek/_1.jpg`);
    expect(frame!.x).toBe(300);
    expect(frame!.y).toBe(337.5);
    expect(frame!.w).toBe(300);
    expect(typeof frame!.h).toBe("number");
  });
});

// ===========================================================================
// TT2 — Token appended
// ===========================================================================

describe("useThumbnailTrack — token appended (TT2)", () => {
  it("returned frame.url contains ?token=T&expires=123 and no # when tokenRef is seeded", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: { token: "T", expires: 123 } };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );

    const frame = result.current(100);
    expect(frame).not.toBeNull();
    expect(frame!.url).toContain("?token=T&expires=123");
    // The URL must be fragment-less — token must not follow or precede a #.
    expect(frame!.url).not.toContain("#");
  });

  it("returned frame.url has no ?token when tokenRef.current is null", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );

    const frame = result.current(100);
    expect(frame).not.toBeNull();
    expect(frame!.url).not.toContain("?token=");
  });
});

// ===========================================================================
// TT3 — Base URL derivation
// ===========================================================================

describe("useThumbnailTrack — base URL derivation (TT3)", () => {
  it("frame.url starts with the playlist directory (seek/_N.jpg)", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(
        "https://h.b-cdn.net/vid123/playlist.m3u8",
        videoRef,
        tokenRef,
      ),
    );

    const frame = result.current(0);
    expect(frame).not.toBeNull();
    // URL must start with the directory (no filename), then seek/_N.jpg.
    expect(frame!.url).toMatch(
      /^https:\/\/h\.b-cdn\.net\/vid123\/seek\/_\d+\.jpg$/,
    );
  });
});

// ===========================================================================
// TT4 — Null hlsUrl
// ===========================================================================

describe("useThumbnailTrack — null hlsUrl (TT4)", () => {
  it("resolver returns null when hlsUrl is null", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(null, videoRef, tokenRef),
    );

    expect(result.current(0)).toBeNull();
    expect(result.current(100)).toBeNull();
  });
});

// ===========================================================================
// TT5 — Metadata not loaded
// ===========================================================================

describe("useThumbnailTrack — metadata not loaded (TT5)", () => {
  it("resolver returns null when duration is 0", () => {
    const videoRef = makeVideoRef({ duration: 0 });
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );
    expect(result.current(1)).toBeNull();
  });

  it("resolver returns null when duration is NaN", () => {
    const videoRef = makeVideoRef({ duration: NaN });
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );
    expect(result.current(1)).toBeNull();
  });

  it("resolver returns null when videoRef.current is null", () => {
    const videoRef: React.RefObject<HTMLVideoElement | null> = { current: null };
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );
    expect(result.current(1)).toBeNull();
  });
});

// ===========================================================================
// TT6 — Stable identity
// ===========================================================================

describe("useThumbnailTrack — stable resolver identity (TT6)", () => {
  it("resolver reference is stable across re-renders with the same props", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result, rerender } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );

    const firstResolver = result.current;
    // Re-render with identical props — useCallback([hlsUrl, videoRef, tokenRef])
    // deps are all unchanged so no new function is created.
    rerender();
    expect(result.current).toBe(firstResolver);
  });
});

// ===========================================================================
// TT7 — Past-end clamp
// ===========================================================================

describe("useThumbnailTrack — past-end clamp (TT7)", () => {
  it("resolver returns the last frame (not null) for time far past duration", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, tokenRef),
    );

    // thumbnailFrameFor clamps time to [0, duration] → last valid frame returned.
    expect(result.current(99999)).not.toBeNull();
  });
});

// ===========================================================================
// useThumbnailPrefetch — TP tests
//
// Sheet-math for the default fixture (duration=1657, videoWidth=1280,
// videoHeight=720):
//
//   count       = floor(1657 / 2)              = 828
//   interval    = 1657 / 828                   ≈ 2.001208
//   totalSheets = ceil(828 / 36)               = 23
//
//   time=400:
//     frame = floor(400 × 828 / 1657)          = floor(199.878) = 199
//     sheet = floor(199 / 36)                  = 5
//     neighbors → [4, 6]
//
//   time=0:
//     frame = 0, sheet = 0
//     candidates [−1, 1] → clamped [0, 1] → filtered [1]
//     neighbors → [1]
//
// Single-sheet fixture (duration=70):
//   count=35, totalSheets=ceil(35/36)=1
//   sheet=0 for any time → candidates clamped to [0, 0] → filtered []
//   neighbors → []
// ===========================================================================

// ===========================================================================
// TP1 — Happy path (middle sheet)
// ===========================================================================

describe("useThumbnailPrefetch — happy path middle sheet (TP1)", () => {
  it("returns the two neighbor sheet URLs for a time on sheet 5", () => {
    // Hand-computed for duration=1657, videoWidth=1280, videoHeight=720, time=400:
    //   count=828, interval≈2.001208
    //   frame=floor(400*828/1657)=199, sheet=floor(199/36)=5, totalSheets=23
    //   neighbors: [4, 6]
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );

    const urls = result.current(400);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain(`${BASE_URL}seek/_4.jpg`);
    expect(urls[1]).toContain(`${BASE_URL}seek/_6.jpg`);
  });
});

// ===========================================================================
// TP2 — Token appended
// ===========================================================================

describe("useThumbnailPrefetch — token appended (TP2)", () => {
  it("every returned URL contains ?token=T&expires=123 and no # when tokenRef is seeded", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: { token: "T", expires: 123 } };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );

    const urls = result.current(400);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toContain("?token=T&expires=123");
      // Fragment-less — token must not follow or precede a #.
      expect(url).not.toContain("#");
    }
  });

  it("returned URLs have no ?token when tokenRef.current is null", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );

    const urls = result.current(400);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).not.toContain("?token=");
    }
  });
});

// ===========================================================================
// TP3 — Null hlsUrl
// ===========================================================================

describe("useThumbnailPrefetch — null hlsUrl (TP3)", () => {
  it("returns [] when hlsUrl is null", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(null, videoRef, tokenRef),
    );

    expect(result.current(0)).toEqual([]);
    expect(result.current(400)).toEqual([]);
  });
});

// ===========================================================================
// TP4 — Metadata not loaded
// ===========================================================================

describe("useThumbnailPrefetch — metadata not loaded (TP4)", () => {
  it("returns [] when duration is 0", () => {
    const videoRef = makeVideoRef({ duration: 0 });
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );
    expect(result.current(1)).toEqual([]);
  });

  it("returns [] when duration is NaN", () => {
    const videoRef = makeVideoRef({ duration: NaN });
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );
    expect(result.current(1)).toEqual([]);
  });

  it("returns [] when videoWidth is 0", () => {
    const videoRef = makeVideoRef({ videoWidth: 0 });
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );
    expect(result.current(1)).toEqual([]);
  });

  it("returns [] when videoRef.current is null", () => {
    const videoRef: React.RefObject<HTMLVideoElement | null> = { current: null };
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );
    expect(result.current(1)).toEqual([]);
  });
});

// ===========================================================================
// TP5 — Stable identity
// ===========================================================================

describe("useThumbnailPrefetch — stable resolver identity (TP5)", () => {
  it("resolver reference is stable across re-renders with the same props", () => {
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result, rerender } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );

    const firstResolver = result.current;
    // Re-render with identical props — useCallback([hlsUrl, videoRef, tokenRef])
    // deps are all unchanged so no new function is created.
    rerender();
    expect(result.current).toBe(firstResolver);
  });
});

// ===========================================================================
// TP6 — Edge: time near start (sheet 0) returns only forward neighbor
// ===========================================================================

describe("useThumbnailPrefetch — edge start sheet 0 (TP6)", () => {
  it("returns only seek/_1.jpg when time=0 (sheet=0, no backward neighbor)", () => {
    // time=0: frame=0, sheet=0
    // candidates: [−1, +1] → clamped to [0, 1] → filtered (≠0) → [1]
    const videoRef = makeVideoRef();
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );

    const urls = result.current(0);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(`${BASE_URL}seek/_1.jpg`);
  });
});

// ===========================================================================
// TP7 — Edge: single-sheet video returns []
// ===========================================================================

describe("useThumbnailPrefetch — single-sheet video returns [] (TP7)", () => {
  it("returns [] when totalSheets=1 (duration=70, count=35 ≤ 36)", () => {
    // count=floor(70/2)=35, totalSheets=ceil(35/36)=1
    // Any time → sheet=0, candidates clamped to [0,0], filtered → []
    const videoRef = makeVideoRef({ duration: 70 });
    const tokenRef: TokenRef = { current: null };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, tokenRef),
    );

    expect(result.current(35)).toEqual([]);
  });
});

// ===========================================================================
// D7 — thumbnail URL is byte-identical across a stream-token rotation
//
// The D1/D2 acceptance bar: seek-preview thumbnails resolve against a dedicated
// long-lived token ref, so rotating the (separate) stream token must NOT change
// the resolved URL. jsdom has no real HTTP cache, so a byte-identical URL across
// a rotation is the deterministic proxy for "the browser can cache this".
// ===========================================================================

describe("useThumbnailTrack — URL stable across stream-token rotation (D7)", () => {
  it("returns a byte-identical URL when an unrelated stream token rotates", () => {
    const videoRef = makeVideoRef();
    const thumbTokenRef: TokenRef = { current: { token: "thumb", expires: 1700021600 } };
    // A separate ref standing in for the rotating stream token. The hook is
    // wired to thumbTokenRef, NOT this one.
    const streamTokenRef: TokenRef = { current: { token: "stream-v1", expires: 1700000300 } };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, thumbTokenRef),
    );

    const url1 = result.current(100)!.url;
    // Simulate a heartbeat rotation overwriting the stream token in place.
    streamTokenRef.current = { token: "stream-v2", expires: 1700000315 };
    const url2 = result.current(100)!.url;

    expect(url1).toBe(url2);
    expect(url1).toContain("token=thumb");
  });

  it("DOES change the URL when the thumbnail token ref itself rotates (sanity)", () => {
    const videoRef = makeVideoRef();
    const thumbTokenRef: TokenRef = { current: { token: "thumb-v1", expires: 1700021600 } };
    const { result } = renderHook(() =>
      useThumbnailTrack(HLS_URL, videoRef, thumbTokenRef),
    );

    const url1 = result.current(100)!.url;
    thumbTokenRef.current = { token: "thumb-v2", expires: 1700025200 };
    const url2 = result.current(100)!.url;

    expect(url1).not.toBe(url2);
  });
});

describe("useThumbnailPrefetch — URLs stable across stream-token rotation (D7)", () => {
  it("returns byte-identical URLs when an unrelated stream token rotates", () => {
    const videoRef = makeVideoRef();
    const thumbTokenRef: TokenRef = { current: { token: "thumb", expires: 1700021600 } };
    const streamTokenRef: TokenRef = { current: { token: "stream-v1", expires: 1700000300 } };
    const { result } = renderHook(() =>
      useThumbnailPrefetch(HLS_URL, videoRef, thumbTokenRef),
    );

    const urls1 = result.current(400);
    streamTokenRef.current = { token: "stream-v2", expires: 1700000315 };
    const urls2 = result.current(400);

    expect(urls1).toEqual(urls2);
    expect(urls1.length).toBeGreaterThan(0);
    for (const u of urls1) expect(u).toContain("token=thumb");
  });
});
