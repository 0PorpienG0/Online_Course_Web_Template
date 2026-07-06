import { describe, expect, it } from "vitest";

import { deriveWatchRender, hasRecordedVideo } from "./watch-render-core";

describe("deriveWatchRender", () => {
  it("returns 'coming_soon' when bunnyVideoId is null", () => {
    expect(
      deriveWatchRender({ bunnyVideoId: null, bunnyStatus: "finished" }),
    ).toBe("coming_soon");
  });

  it("returns 'player' when bunnyVideoId is set and bunnyStatus is 'finished'", () => {
    expect(
      deriveWatchRender({
        bunnyVideoId: "bunny-123",
        bunnyStatus: "finished",
      }),
    ).toBe("player");
  });

  it("returns 'coming_soon' when bunnyVideoId is an empty string", () => {
    expect(
      deriveWatchRender({ bunnyVideoId: "", bunnyStatus: "finished" }),
    ).toBe("coming_soon");
  });

  it("returns 'coming_soon' when bunnyVideoId is whitespace-only", () => {
    expect(
      deriveWatchRender({ bunnyVideoId: "   ", bunnyStatus: "finished" }),
    ).toBe("coming_soon");
  });

  // PR-3A regression: a guid is assigned the moment upload STARTS, well
  // before Bunny finishes transcoding. Gating on guid presence alone would
  // mount <CoursePlayer> against a video that 404s. Playability must gate on
  // bunnyStatus === 'finished'.
  it("returns 'coming_soon' when guid is present but bunnyStatus is 'uploading' (regression)", () => {
    expect(
      deriveWatchRender({
        bunnyVideoId: "bunny-123",
        bunnyStatus: "uploading",
      }),
    ).toBe("coming_soon");
  });

  it("returns 'coming_soon' when guid is present but bunnyStatus is 'processing'", () => {
    expect(
      deriveWatchRender({
        bunnyVideoId: "bunny-123",
        bunnyStatus: "processing",
      }),
    ).toBe("coming_soon");
  });

  it("returns 'coming_soon' when guid is present but bunnyStatus is 'errored'", () => {
    expect(
      deriveWatchRender({
        bunnyVideoId: "bunny-123",
        bunnyStatus: "errored",
      }),
    ).toBe("coming_soon");
  });

  it("returns 'coming_soon' when guid is present but bunnyStatus is null", () => {
    expect(
      deriveWatchRender({ bunnyVideoId: "bunny-123", bunnyStatus: null }),
    ).toBe("coming_soon");
  });

  it("returns 'player' when guid is present and bunnyStatus is 'finished'", () => {
    expect(
      deriveWatchRender({
        bunnyVideoId: "bunny-123",
        bunnyStatus: "finished",
      }),
    ).toBe("player");
  });

  it("returns 'coming_soon' when guid is null regardless of bunnyStatus", () => {
    expect(
      deriveWatchRender({ bunnyVideoId: null, bunnyStatus: "finished" }),
    ).toBe("coming_soon");
    expect(
      deriveWatchRender({ bunnyVideoId: null, bunnyStatus: "uploading" }),
    ).toBe("coming_soon");
  });
});

describe("hasRecordedVideo", () => {
  it("returns false for null guid", () => {
    expect(hasRecordedVideo(null, "finished")).toBe(false);
  });

  it("returns false for an empty string guid", () => {
    expect(hasRecordedVideo("", "finished")).toBe(false);
  });

  it("returns false for a whitespace-only guid", () => {
    expect(hasRecordedVideo("   ", "finished")).toBe(false);
  });

  it("returns true for a real Bunny video id with bunnyStatus 'finished'", () => {
    expect(hasRecordedVideo("bunny-123", "finished")).toBe(true);
  });

  it("returns false for a real Bunny video id with bunnyStatus 'uploading'", () => {
    expect(hasRecordedVideo("bunny-123", "uploading")).toBe(false);
  });

  it("returns false for a real Bunny video id with bunnyStatus 'processing'", () => {
    expect(hasRecordedVideo("bunny-123", "processing")).toBe(false);
  });

  it("returns false for a real Bunny video id with bunnyStatus 'errored'", () => {
    expect(hasRecordedVideo("bunny-123", "errored")).toBe(false);
  });

  it("returns false for a real Bunny video id with bunnyStatus null", () => {
    expect(hasRecordedVideo("bunny-123", null)).toBe(false);
  });
});
