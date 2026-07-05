import { describe, expect, it } from "vitest";

import { deriveWatchRender, hasRecordedVideo } from "./watch-render-core";

describe("deriveWatchRender", () => {
  it("returns 'coming_soon' when bunnyVideoId is null", () => {
    expect(deriveWatchRender({ bunnyVideoId: null })).toBe("coming_soon");
  });

  it("returns 'player' when bunnyVideoId is set", () => {
    expect(deriveWatchRender({ bunnyVideoId: "bunny-123" })).toBe("player");
  });

  it("returns 'coming_soon' when bunnyVideoId is an empty string", () => {
    expect(deriveWatchRender({ bunnyVideoId: "" })).toBe("coming_soon");
  });

  it("returns 'coming_soon' when bunnyVideoId is whitespace-only", () => {
    expect(deriveWatchRender({ bunnyVideoId: "   " })).toBe("coming_soon");
  });
});

describe("hasRecordedVideo", () => {
  it("returns false for null", () => {
    expect(hasRecordedVideo(null)).toBe(false);
  });

  it("returns false for an empty string", () => {
    expect(hasRecordedVideo("")).toBe(false);
  });

  it("returns false for a whitespace-only string", () => {
    expect(hasRecordedVideo("   ")).toBe(false);
  });

  it("returns true for a real Bunny video id", () => {
    expect(hasRecordedVideo("bunny-123")).toBe(true);
  });
});
