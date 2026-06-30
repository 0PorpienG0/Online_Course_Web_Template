import { describe, it, expect } from "vitest";
import { shouldPrefetchThumbnails } from "./should-prefetch-thumbnails";

// ---------------------------------------------------------------------------
// D5 — connection-aware gating for speculative thumbnail fetches.
//
// shouldPrefetchThumbnails decides whether speculative prefetch + warm-on-ready
// sprite-sheet fetches are allowed. It NEVER gates the on-demand hover fetch —
// the user explicitly wants that frame. The function is pure and takes the
// connection-info object (navigator.connection, or undefined) as a param so it
// is unit-testable without stubbing navigator.
//
// Rule: skip (return false) when the connection reports Save-Data on OR an
// effectiveType in {2g, slow-2g}. Otherwise allow (return true). The API is
// absent on iOS/Safari (Android-family only); when absent/undefined we DEFAULT
// TO ALLOWING so the dominant mobile platform keeps prefetch.
// ---------------------------------------------------------------------------

describe("shouldPrefetchThumbnails — connection gating (D5)", () => {
  it("returns false when saveData is true", () => {
    expect(shouldPrefetchThumbnails({ saveData: true })).toBe(false);
  });

  it("returns false on 2g", () => {
    expect(shouldPrefetchThumbnails({ effectiveType: "2g" })).toBe(false);
  });

  it("returns false on slow-2g", () => {
    expect(shouldPrefetchThumbnails({ effectiveType: "slow-2g" })).toBe(false);
  });

  it("returns true on 4g", () => {
    expect(shouldPrefetchThumbnails({ effectiveType: "4g" })).toBe(true);
  });

  it("returns true when connection is undefined (iOS/Safari has no API)", () => {
    expect(shouldPrefetchThumbnails(undefined)).toBe(true);
  });

  it("returns true on 3g (only 2g/slow-2g are constrained)", () => {
    expect(shouldPrefetchThumbnails({ effectiveType: "3g" })).toBe(true);
  });

  it("returns false when saveData is true even on a fast effectiveType", () => {
    expect(
      shouldPrefetchThumbnails({ saveData: true, effectiveType: "4g" }),
    ).toBe(false);
  });

  it("returns true for an empty connection object (no fields set)", () => {
    expect(shouldPrefetchThumbnails({})).toBe(true);
  });
});
