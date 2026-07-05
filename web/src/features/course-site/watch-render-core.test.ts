import { describe, expect, it } from "vitest";

import { deriveWatchRender } from "./watch-render-core";

describe("deriveWatchRender", () => {
  it("returns 'coming_soon' when bunnyVideoId is null", () => {
    expect(deriveWatchRender({ bunnyVideoId: null })).toBe("coming_soon");
  });

  it("returns 'player' when bunnyVideoId is set", () => {
    expect(deriveWatchRender({ bunnyVideoId: "bunny-123" })).toBe("player");
  });
});
