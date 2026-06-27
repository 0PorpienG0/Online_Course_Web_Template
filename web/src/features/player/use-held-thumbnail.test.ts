// @vitest-environment jsdom
//
// use-held-thumbnail — hook acceptance tests.
//
// jsdom does not load images or implement HTMLImageElement.decode usefully.
// We replace the global Image with a controllable FakeImage so each test can
// drive decode resolution manually.
//
//   HT1 — Initial: null before any frame.
//   HT2 — First frame (cold): null until decode resolves, then the frame.
//   HT3 — Same-URL crop: instant update, no new Image, no await.
//   HT4 — Sheet change holds: keeps frame A while frame B decodes, then swaps.
//   HT5 — Latest-wins: resolving B after C does not clobber C.
//   HT6 — Clear on inactive: active:false → null, even with a frame displayed.
//   HT7 — Prefetch: constructs Images for prefetchUrls; dedupes on re-render.
//   HT8 — Decode error: retains previously-displayed frame, no blank, no throw.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useHeldThumbnail } from "./use-held-thumbnail";
import type { ThumbnailFrame } from "./thumbnail-frame";

// ---------------------------------------------------------------------------
// FakeImage — controllable stand-in for window.Image.
//
// Each instance:
//   - records src when assigned
//   - exposes resolveDecodeInternal() / rejectDecodeInternal() for tests
//   - is pushed into createdImages on construction
// ---------------------------------------------------------------------------

let createdImages: FakeImage[] = [];

class FakeImage {
  src: string = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readonly resolveDecodeInternal: () => void;
  readonly rejectDecodeInternal: (err?: Error) => void;

  private readonly _decodePromise: Promise<void>;

  constructor() {
    let res!: () => void;
    let rej!: (err?: Error) => void;
    this._decodePromise = new Promise<void>((resolve, reject) => {
      res = resolve;
      rej = reject;
    });
    this.resolveDecodeInternal = res;
    this.rejectDecodeInternal = (err?: Error) => rej(err ?? new Error("decode failed"));
    createdImages.push(this);
  }

  decode(): Promise<void> {
    return this._decodePromise;
  }
}

beforeEach(() => {
  createdImages = [];
  vi.stubGlobal("Image", FakeImage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeFrame(url: string, x = 0, y = 0): ThumbnailFrame {
  return { url, x, y, w: 300, h: 168.75 };
}

// ---------------------------------------------------------------------------
// HT1 — Initial
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — initial (HT1)", () => {
  it("returns null before any frame arrives", () => {
    const { result } = renderHook(() =>
      useHeldThumbnail({ active: false, frame: null, prefetchUrls: [] }),
    );
    expect(result.current).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// HT2 — First frame (cold)
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — first frame cold (HT2)", () => {
  it("returns null until decode resolves, then returns the frame", async () => {
    const frame0 = makeFrame("https://cdn.test/seek/_0.jpg");

    const { result } = renderHook(({ active, frame, prefetchUrls }) =>
      useHeldThumbnail({ active, frame, prefetchUrls }), {
      initialProps: { active: true, frame: frame0, prefetchUrls: [] as string[] },
    });

    // Before decode: still null (no previously-displayed frame to hold).
    expect(result.current).toBeNull();

    const img = createdImages.find((i) => i.src === "https://cdn.test/seek/_0.jpg");
    expect(img).toBeDefined();

    await act(async () => {
      img!.resolveDecodeInternal();
    });

    expect(result.current).toEqual(frame0);
  });
});

// ---------------------------------------------------------------------------
// HT3 — Same-URL crop change
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — same-url crop change (HT3)", () => {
  it("returns updated frame immediately without constructing a new Image", async () => {
    const frame0 = makeFrame("https://cdn.test/seek/_0.jpg", 0, 0);
    const frame0b = makeFrame("https://cdn.test/seek/_0.jpg", 300, 168.75);

    const { result, rerender } = renderHook(
      ({ active, frame, prefetchUrls }) =>
        useHeldThumbnail({ active, frame, prefetchUrls }),
      { initialProps: { active: true, frame: frame0, prefetchUrls: [] as string[] } },
    );

    const img = createdImages.find((i) => i.src === "https://cdn.test/seek/_0.jpg");
    expect(img).toBeDefined();
    const imageCountAfterFirst = createdImages.length;

    await act(async () => {
      img!.resolveDecodeInternal();
    });
    expect(result.current).toEqual(frame0);

    // Rerender with same URL but different x/y.
    rerender({ active: true, frame: frame0b, prefetchUrls: [] });

    // Instant update — no new Image, no await needed.
    expect(result.current).toEqual(frame0b);
    expect(createdImages.length).toBe(imageCountAfterFirst);
  });
});

// ---------------------------------------------------------------------------
// HT4 — Sheet change holds
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — sheet change holds (HT4)", () => {
  it("keeps showing frame A while frame B is decoding, then swaps to B", async () => {
    const frameA = makeFrame("https://cdn.test/seek/_0.jpg");
    const frameB = makeFrame("https://cdn.test/seek/_1.jpg");

    const { result, rerender } = renderHook(
      ({ active, frame, prefetchUrls }) =>
        useHeldThumbnail({ active, frame, prefetchUrls }),
      { initialProps: { active: true, frame: frameA, prefetchUrls: [] as string[] } },
    );

    // Decode A so it becomes displayed.
    const imgA = createdImages.find((i) => i.src === "https://cdn.test/seek/_0.jpg");
    await act(async () => { imgA!.resolveDecodeInternal(); });
    expect(result.current).toEqual(frameA);

    // Switch to frame B — should keep showing A while B loads.
    rerender({ active: true, frame: frameB, prefetchUrls: [] });
    expect(result.current).toEqual(frameA);

    // Resolve B's decode.
    const imgB = createdImages.find((i) => i.src === "https://cdn.test/seek/_1.jpg");
    expect(imgB).toBeDefined();
    await act(async () => { imgB!.resolveDecodeInternal(); });

    expect(result.current).toEqual(frameB);
  });
});

// ---------------------------------------------------------------------------
// HT5 — Latest-wins
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — latest-wins (HT5)", () => {
  it("resolving B after C does not clobber C", async () => {
    const frameA = makeFrame("https://cdn.test/seek/_0.jpg");
    const frameB = makeFrame("https://cdn.test/seek/_1.jpg");
    const frameC = makeFrame("https://cdn.test/seek/_2.jpg");

    const { result, rerender } = renderHook(
      ({ active, frame, prefetchUrls }) =>
        useHeldThumbnail({ active, frame, prefetchUrls }),
      { initialProps: { active: true, frame: frameA, prefetchUrls: [] as string[] } },
    );

    // Decode A so it becomes displayed.
    const imgA = createdImages.find((i) => i.src === "https://cdn.test/seek/_0.jpg");
    await act(async () => { imgA!.resolveDecodeInternal(); });
    expect(result.current).toEqual(frameA);

    // Pass B, then C — before either decodes.
    rerender({ active: true, frame: frameB, prefetchUrls: [] });
    rerender({ active: true, frame: frameC, prefetchUrls: [] });

    // Still showing A while both load.
    expect(result.current).toEqual(frameA);

    const imgB = createdImages.find((i) => i.src === "https://cdn.test/seek/_1.jpg");
    const imgC = createdImages.find((i) => i.src === "https://cdn.test/seek/_2.jpg");
    expect(imgB).toBeDefined();
    expect(imgC).toBeDefined();

    // Resolve C first.
    await act(async () => { imgC!.resolveDecodeInternal(); });
    expect(result.current).toEqual(frameC);

    // Resolve B — must be a no-op.
    await act(async () => { imgB!.resolveDecodeInternal(); });
    expect(result.current).toEqual(frameC);
  });
});

// ---------------------------------------------------------------------------
// HT6 — Clear on inactive
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — clear on inactive (HT6)", () => {
  it("returns null when active becomes false, even with a frame displayed", async () => {
    const frame0 = makeFrame("https://cdn.test/seek/_0.jpg");

    const { result, rerender } = renderHook(
      ({ active, frame, prefetchUrls }) =>
        useHeldThumbnail({ active, frame, prefetchUrls }),
      { initialProps: { active: true, frame: frame0, prefetchUrls: [] as string[] } },
    );

    const img = createdImages.find((i) => i.src === "https://cdn.test/seek/_0.jpg");
    await act(async () => { img!.resolveDecodeInternal(); });
    expect(result.current).toEqual(frame0);

    rerender({ active: false, frame: frame0, prefetchUrls: [] });

    expect(result.current).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// HT7 — Prefetch
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — prefetch (HT7)", () => {
  it("warms prefetchUrls and deduplicates on re-render with same values", () => {
    const urls = [
      "https://cdn.test/seek/_1.jpg",
      "https://cdn.test/seek/_2.jpg",
    ];

    const { rerender } = renderHook(
      ({ active, frame, prefetchUrls }) =>
        useHeldThumbnail({ active, frame, prefetchUrls }),
      { initialProps: { active: false, frame: null, prefetchUrls: urls as string[] } },
    );

    const srcs = createdImages.map((i) => i.src);
    expect(srcs).toContain("https://cdn.test/seek/_1.jpg");
    expect(srcs).toContain("https://cdn.test/seek/_2.jpg");
    const countAfterFirst = createdImages.length;

    // New array with same URLs — the ref-tracked Set must prevent extra Images.
    rerender({ active: false, frame: null, prefetchUrls: [...urls] });

    expect(createdImages.length).toBe(countAfterFirst);
  });
});

// ---------------------------------------------------------------------------
// HT8 — Decode error
// ---------------------------------------------------------------------------

describe("useHeldThumbnail — decode error (HT8)", () => {
  it("retains the previously-displayed frame when decode rejects", async () => {
    const frameA = makeFrame("https://cdn.test/seek/_0.jpg");
    const frameB = makeFrame("https://cdn.test/seek/_1.jpg");

    const { result, rerender } = renderHook(
      ({ active, frame, prefetchUrls }) =>
        useHeldThumbnail({ active, frame, prefetchUrls }),
      { initialProps: { active: true, frame: frameA, prefetchUrls: [] as string[] } },
    );

    // Decode A so it becomes displayed.
    const imgA = createdImages.find((i) => i.src === "https://cdn.test/seek/_0.jpg");
    await act(async () => { imgA!.resolveDecodeInternal(); });
    expect(result.current).toEqual(frameA);

    // Switch to B, then fail the decode.
    rerender({ active: true, frame: frameB, prefetchUrls: [] });

    const imgB = createdImages.find((i) => i.src === "https://cdn.test/seek/_1.jpg");
    expect(imgB).toBeDefined();
    await act(async () => { imgB!.rejectDecodeInternal(); });

    // Must still show A — never blank.
    expect(result.current).toEqual(frameA);
  });
});
