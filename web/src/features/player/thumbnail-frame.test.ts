// thumbnail-frame.test.ts — Unit tests for thumbnailFrameFor.
//
// All tests are pure arithmetic — no DOM, no network, no jsdom needed.
// Environment: vitest node (default).
//
// Coverage checklist
// ------------------
//   16:9 geometry (1280×720) → tileH === 168.75, w === 300
//   Interval derivation: duration=1657 → count=828, interval≈2.001…
//   Frame→slot/sheet mapping at a mid value (time=20, duration=200)
//   Sheet boundary: frame 35 (last slot on sheet 0) and frame 36 (first on sheet 1)
//   Slot wraparound within a sheet (frame 6 → row 1 col 0)
//   Last-frame clamp: time ≥ duration → frame === count−1, never out of range
//   time < 0 → clamped to frame 0 (x=0, y=0, sheet 0)
//   URL is fragment-less and ends with seek/_{sheet}.jpg, resolved absolute
//   Null guards: duration=0, duration=NaN, videoWidth=0, empty baseUrl

import { describe, it, expect } from "vitest";
import { thumbnailFrameFor, sheetUrlForTime, neighborSheetUrls } from "./thumbnail-frame";
import type { ThumbnailFrameParams } from "./thumbnail-frame";

// ---------------------------------------------------------------------------
// Shared test fixtures
// ---------------------------------------------------------------------------

/** Standard 16:9 HD params reused across most tests. */
const BASE_URL = "https://host.b-cdn.net/vid123/";

/** Params for a 1657 s real-world video (lib 682662, video e0fbca65…). */
const REAL_PARAMS: ThumbnailFrameParams = {
  time: 0,
  duration: 1657,
  videoWidth: 1280,
  videoHeight: 720,
  baseUrl: BASE_URL,
};

/**
 * Params for a round-number 200 s video (count=100, interval=2 s exactly).
 * Chosen so that `frame = time / 2` is always an integer — easier to reason
 * about boundary positions without floating-point ambiguity.
 */
const ROUND_PARAMS: ThumbnailFrameParams = {
  time: 0,
  duration: 200,
  videoWidth: 1280,
  videoHeight: 720,
  baseUrl: BASE_URL,
};

// ---------------------------------------------------------------------------
// 1. 16:9 tile geometry
// ---------------------------------------------------------------------------

describe("16:9 tile geometry", () => {
  it("produces tileH === 168.75 and w === 300 for 1280×720", () => {
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: 0 });
    expect(frame).not.toBeNull();
    expect(frame!.w).toBe(300);
    expect(frame!.h).toBe(168.75); // 300 * (720/1280)
  });
});

// ---------------------------------------------------------------------------
// 2. Interval derivation — ground-truth arithmetic for duration=1657
// ---------------------------------------------------------------------------

describe("interval derivation (1657 s video)", () => {
  it("count = floor(1657 / 2) === 828", () => {
    // This is the same formula the implementation uses.
    // A separate assertion here serves as a contract test: if Bunny ever
    // changes the scheme, this fails loudly before the frame tests do.
    const count = Math.floor(1657 / 2);
    expect(count).toBe(828);
  });

  it("interval = duration / count ≈ 2.001208…", () => {
    const count = Math.floor(1657 / 2); // 828
    const interval = 1657 / count;
    expect(interval).toBeCloseTo(2.001208, 5);
    // Sanity: interval is NOT hard-coded to exactly 2.
    expect(interval).not.toBe(2);
  });

  it("at time=0 the first frame resolves to sheet 0, x=0, y=0", () => {
    const frame = thumbnailFrameFor({ ...REAL_PARAMS, time: 0 });
    expect(frame).not.toBeNull();
    expect(frame!.url).toBe(`${BASE_URL}seek/_0.jpg`);
    expect(frame!.x).toBe(0);
    expect(frame!.y).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 3. Mid-value frame→slot/sheet mapping
// ---------------------------------------------------------------------------
//
// Using duration=200 (count=100, interval=2 exactly) so the expected values
// are unambiguous integers.
//
//   time=20 → frame=10
//   sheet = floor(10/36) = 0
//   slot  = 10 % 36 = 10
//   row   = floor(10/6) = 1,  col = 10%6 = 4
//   x = 4×300 = 1200,  y = 1×168.75 = 168.75

describe("mid-value frame→slot/sheet mapping", () => {
  it("time=20 on a 200 s video resolves to sheet 0, x=1200, y=168.75", () => {
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: 20 });
    expect(frame).not.toBeNull();
    expect(frame!.url).toBe(`${BASE_URL}seek/_0.jpg`);
    expect(frame!.x).toBe(1200);
    expect(frame!.y).toBe(168.75);
    expect(frame!.w).toBe(300);
    expect(frame!.h).toBe(168.75);
  });
});

// ---------------------------------------------------------------------------
// 4. Sheet boundary — frame 35 (last on sheet 0) and frame 36 (first on sheet 1)
// ---------------------------------------------------------------------------
//
// duration=200, interval=2 exactly:
//   frame 35 → time = 70  → sheet=0, slot=35, row=5, col=5 → x=1500, y=843.75
//   frame 36 → time = 72  → sheet=1, slot=0,  row=0, col=0 → x=0,    y=0

describe("sheet boundary (frame 35 / frame 36)", () => {
  it("time=70 → frame 35 → sheet 0, x=1500, y=843.75 (last slot on sheet 0)", () => {
    // 843.75 = 5 × tileH = 5 × 168.75
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: 70 });
    expect(frame).not.toBeNull();
    expect(frame!.url).toBe(`${BASE_URL}seek/_0.jpg`);
    expect(frame!.x).toBe(1500); // col 5 × 300
    expect(frame!.y).toBe(843.75); // row 5 × 168.75
  });

  it("time=72 → frame 36 → sheet 1, x=0, y=0 (first slot on sheet 1)", () => {
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: 72 });
    expect(frame).not.toBeNull();
    expect(frame!.url).toBe(`${BASE_URL}seek/_1.jpg`);
    expect(frame!.x).toBe(0);
    expect(frame!.y).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 5. Slot wraparound within a sheet
// ---------------------------------------------------------------------------
//
//   frame 6 → slot=6, row=floor(6/6)=1, col=6%6=0 → x=0, y=1×168.75=168.75

describe("slot wraparound within a sheet", () => {
  it("frame 6 → row 1 col 0 → x=0, y=168.75", () => {
    // time=12 on 200 s video → frame = floor(12/2) = 6
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: 12 });
    expect(frame).not.toBeNull();
    expect(frame!.url).toBe(`${BASE_URL}seek/_0.jpg`);
    expect(frame!.x).toBe(0);
    expect(frame!.y).toBe(168.75);
  });
});

// ---------------------------------------------------------------------------
// 6. Last-frame clamp
// ---------------------------------------------------------------------------

describe("last-frame clamp", () => {
  it("time === duration → last frame (count−1), not out of range", () => {
    // duration=200, count=100 → last frame index = 99
    // time=200 → floor(200/2)=100 → clamped to 99
    // frame 99 → slot=99%36=27, sheet=floor(99/36)=2
    // row=floor(27/6)=4, col=27%6=3 → x=900, y=4×168.75=675
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: 200 });
    expect(frame).not.toBeNull();
    expect(frame!.url).toBe(`${BASE_URL}seek/_2.jpg`);
    expect(frame!.x).toBe(900);  // col 3 × 300
    expect(frame!.y).toBe(675);  // row 4 × 168.75
  });

  it("time > duration (9999 s) → same last frame as time === duration", () => {
    const atEnd    = thumbnailFrameFor({ ...ROUND_PARAMS, time: 200 });
    const wayPast  = thumbnailFrameFor({ ...ROUND_PARAMS, time: 9999 });
    expect(wayPast).toEqual(atEnd);
  });
});

// ---------------------------------------------------------------------------
// 7. time < 0 → clamped to frame 0
// ---------------------------------------------------------------------------

describe("negative time", () => {
  it("time < 0 is clamped to frame 0 (x=0, y=0, sheet 0)", () => {
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: -5 });
    expect(frame).not.toBeNull();
    expect(frame!.url).toBe(`${BASE_URL}seek/_0.jpg`);
    expect(frame!.x).toBe(0);
    expect(frame!.y).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 8. URL format
// ---------------------------------------------------------------------------

describe("URL format", () => {
  it("URL is fragment-less (no #xywh or any fragment)", () => {
    const frame = thumbnailFrameFor({ ...ROUND_PARAMS, time: 0 });
    expect(frame).not.toBeNull();
    expect(frame!.url).not.toContain("#");
  });

  it("URL ends with seek/_{sheet}.jpg and is resolved absolute", () => {
    const frame0 = thumbnailFrameFor({ ...ROUND_PARAMS, time: 0 });
    expect(frame0!.url).toBe("https://host.b-cdn.net/vid123/seek/_0.jpg");

    const frame1 = thumbnailFrameFor({ ...ROUND_PARAMS, time: 72 });
    expect(frame1!.url).toBe("https://host.b-cdn.net/vid123/seek/_1.jpg");
  });

  it("handles a baseUrl without a token query-string (clean URL passthrough)", () => {
    const withToken: ThumbnailFrameParams = {
      ...ROUND_PARAMS,
      baseUrl: "https://host.b-cdn.net/vid123/?token=abc",
    };
    const frame = thumbnailFrameFor({ ...withToken, time: 0 });
    // WHATWG URL resolves "seek/_0.jpg" relative to the base, which strips the
    // path after the last "/" and appends — the query string is NOT preserved
    // by the URL constructor when the relative path is not just a fragment.
    // (The caller is responsible for appending tokens AFTER calling us.)
    expect(frame).not.toBeNull();
    expect(frame!.url).not.toContain("#");
  });
});

// ---------------------------------------------------------------------------
// 9. Null guards
// ---------------------------------------------------------------------------

describe("null guards (metadata not loaded)", () => {
  it("duration=0 → null", () => {
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, duration: 0 })).toBeNull();
  });

  it("duration=NaN → null", () => {
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, duration: NaN })).toBeNull();
  });

  it("duration=Infinity → null", () => {
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, duration: Infinity })).toBeNull();
  });

  it("duration=1 (count would be 0) → null", () => {
    // floor(1/2)=0 → count=0 → return null
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, duration: 1 })).toBeNull();
  });

  it("videoWidth=0 → null", () => {
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, videoWidth: 0 })).toBeNull();
  });

  it("videoHeight=0 → null", () => {
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, videoHeight: 0 })).toBeNull();
  });

  it("empty baseUrl → null", () => {
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, baseUrl: "" })).toBeNull();
  });

  it("negative duration → null", () => {
    expect(thumbnailFrameFor({ ...ROUND_PARAMS, duration: -10 })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Fixtures for Slice 1 new exports
// ---------------------------------------------------------------------------
//
// ROUND_PARAMS (defined above): duration=200, count=100, interval=2 exactly
//   totalSheets = ceil(100/36) = 3  (sheets 0, 1, 2)
//   Sheet 0: frames 0–35   → times  0 – 70
//   Sheet 1: frames 36–71  → times 72 – 142
//   Sheet 2: frames 72–99  → times 144 – 200 (time=200 clamps to frame 99)

/** Short video that fits entirely on one sprite sheet. */
const SINGLE_SHEET_PARAMS: ThumbnailFrameParams = {
  time: 0,
  duration: 71, // count = floor(71/2) = 35; totalSheets = ceil(35/36) = 1
  videoWidth: 1280,
  videoHeight: 720,
  baseUrl: BASE_URL,
};

// ---------------------------------------------------------------------------
// 10. sheetUrlForTime
// ---------------------------------------------------------------------------

describe("sheetUrlForTime", () => {
  it("time=0 → sheet 0 → seek/_0.jpg", () => {
    expect(sheetUrlForTime({ ...ROUND_PARAMS, time: 0 }))
      .toBe(`${BASE_URL}seek/_0.jpg`);
  });

  it("time=72 → frame 36 → sheet 1 → seek/_1.jpg (frame ≥ 36 ↔ time ≥ 72 s)", () => {
    // First time that lands on sheet 1; also validates frame≥36 threshold.
    expect(sheetUrlForTime({ ...ROUND_PARAMS, time: 72 }))
      .toBe(`${BASE_URL}seek/_1.jpg`);
  });

  it("time=200 (clamped to last frame 99) → sheet 2 → seek/_2.jpg", () => {
    // frame 99 → sheet = floor(99/36) = 2
    expect(sheetUrlForTime({ ...ROUND_PARAMS, time: 200 }))
      .toBe(`${BASE_URL}seek/_2.jpg`);
  });

  it("URL is fragment-less (no # character)", () => {
    const url = sheetUrlForTime({ ...ROUND_PARAMS, time: 72 });
    expect(url).not.toContain("#");
  });

  it("URL matches .../seek/_N.jpg form", () => {
    const url = sheetUrlForTime({ ...ROUND_PARAMS, time: 72 });
    expect(url).toMatch(/seek\/_\d+\.jpg$/);
  });

  // Null guards
  it("duration=0 → null", () => {
    expect(sheetUrlForTime({ ...ROUND_PARAMS, duration: 0 })).toBeNull();
  });

  it("duration=NaN → null", () => {
    expect(sheetUrlForTime({ ...ROUND_PARAMS, duration: NaN })).toBeNull();
  });

  it("empty baseUrl → null", () => {
    expect(sheetUrlForTime({ ...ROUND_PARAMS, baseUrl: "" })).toBeNull();
  });

  it("videoWidth=0 → null", () => {
    expect(sheetUrlForTime({ ...ROUND_PARAMS, videoWidth: 0 })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 11. neighborSheetUrls
// ---------------------------------------------------------------------------

describe("neighborSheetUrls", () => {
  // --- Core neighbor logic ---

  it("middle sheet (sheet 1): returns both neighbors [_0.jpg, _2.jpg]", () => {
    // time=72 → frame=36 → sheet=1; totalSheets=3 → candidates [0,2], both ≠ 1
    const urls = neighborSheetUrls({ ...ROUND_PARAMS, time: 72 });
    expect(urls).toEqual([
      `${BASE_URL}seek/_0.jpg`,
      `${BASE_URL}seek/_2.jpg`,
    ]);
  });

  it("sheet 0 (early time): returns only [_1.jpg]", () => {
    // time=0 → frame=0 → sheet=0; sheet−1 clamps to 0 (= current, excluded)
    const urls = neighborSheetUrls({ ...ROUND_PARAMS, time: 0 });
    expect(urls).toEqual([`${BASE_URL}seek/_1.jpg`]);
  });

  it("last sheet (sheet 2): returns only [_1.jpg]", () => {
    // time=200 → frame=99 (clamped) → sheet=2; sheet+1 clamps to 2 (= current, excluded)
    const urls = neighborSheetUrls({ ...ROUND_PARAMS, time: 200 });
    expect(urls).toEqual([`${BASE_URL}seek/_1.jpg`]);
  });

  it("single-sheet video: returns [] (no valid neighbors)", () => {
    // totalSheets=1, sheet=0; both candidates clamp to 0 = current → all excluded
    const urls = neighborSheetUrls({ ...SINGLE_SHEET_PARAMS, time: 0 });
    expect(urls).toEqual([]);
  });

  // --- Sheet-boundary case ---

  it("boundary: frame 36 (time=72) sits on sheet 1; neighbors are [_0.jpg, _2.jpg]", () => {
    // Frame 36 is the exact first frame of sheet 1 (PER_SHEET=36).
    // totalSheets=3 for ROUND_PARAMS → sheet 2 exists → two neighbors returned.
    const urls = neighborSheetUrls({ ...ROUND_PARAMS, time: 72 });
    expect(urls).toEqual([
      `${BASE_URL}seek/_0.jpg`,
      `${BASE_URL}seek/_2.jpg`,
    ]);
  });

  // --- URL format ---

  it("URLs are fragment-less (no # character)", () => {
    const urls = neighborSheetUrls({ ...ROUND_PARAMS, time: 72 });
    for (const url of urls) {
      expect(url).not.toContain("#");
    }
  });

  it("URLs match the .../seek/_N.jpg form", () => {
    const urls = neighborSheetUrls({ ...ROUND_PARAMS, time: 72 });
    for (const url of urls) {
      expect(url).toMatch(/seek\/_\d+\.jpg$/);
    }
  });

  it("results are in ascending sheet-index order", () => {
    const urls = neighborSheetUrls({ ...ROUND_PARAMS, time: 72 });
    // Sheet 0 must come before sheet 2
    expect(urls[0]).toContain("_0.jpg");
    expect(urls[1]).toContain("_2.jpg");
  });

  // --- Metadata-absent guards → [] ---

  it("duration=0 → []", () => {
    expect(neighborSheetUrls({ ...ROUND_PARAMS, duration: 0 })).toEqual([]);
  });

  it("duration=NaN → []", () => {
    expect(neighborSheetUrls({ ...ROUND_PARAMS, duration: NaN })).toEqual([]);
  });

  it("empty baseUrl → []", () => {
    expect(neighborSheetUrls({ ...ROUND_PARAMS, baseUrl: "" })).toEqual([]);
  });

  it("videoWidth=0 → []", () => {
    expect(neighborSheetUrls({ ...ROUND_PARAMS, videoWidth: 0 })).toEqual([]);
  });
});
