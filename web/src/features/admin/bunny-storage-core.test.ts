// F9 — pure validation/key/url helpers for the admin course-thumbnail
// Bunny Storage upload. No I/O, no "server-only" — mirrors the
// bunny-stream.ts mapBunnyStatus split (pure logic factored out of the
// server-only HTTP module so it's unit-testable without stubbing fetch/env).

import { describe, expect, it } from "vitest";

import {
  joinPullZoneUrl,
  thumbnailObjectKey,
  validateThumbnail,
} from "./bunny-storage-core";

describe("validateThumbnail", () => {
  it.each([
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
  ] as const)("accepts %s and maps it to ext %s", (type, ext) => {
    const result = validateThumbnail({ type, size: 1024 });
    expect(result).toEqual({ ok: true, ext });
  });

  it("rejects an unrecognized mime type", () => {
    const result = validateThumbnail({ type: "image/gif", size: 1024 });
    expect(result).toEqual({ ok: false, reason: "unsupported_type" });
  });

  it("rejects an empty mime type", () => {
    const result = validateThumbnail({ type: "", size: 1024 });
    expect(result).toEqual({ ok: false, reason: "unsupported_type" });
  });

  const FIVE_MB = 5 * 1024 * 1024;

  it("accepts a file at exactly the 5 MB boundary", () => {
    const result = validateThumbnail({ type: "image/png", size: FIVE_MB });
    expect(result).toEqual({ ok: true, ext: "png" });
  });

  it("rejects a file one byte over the 5 MB boundary", () => {
    const result = validateThumbnail({ type: "image/png", size: FIVE_MB + 1 });
    expect(result).toEqual({ ok: false, reason: "too_large" });
  });

  it("rejects an unsupported type even when it is also too large (type checked first)", () => {
    const result = validateThumbnail({ type: "image/gif", size: FIVE_MB + 1 });
    expect(result).toEqual({ ok: false, reason: "unsupported_type" });
  });
});

describe("thumbnailObjectKey", () => {
  it("formats as course-thumbnails/{courseId}-{timestamp}.{ext}", () => {
    expect(thumbnailObjectKey("course-1", "jpg", 1700000000000)).toBe(
      "course-thumbnails/course-1-1700000000000.jpg",
    );
  });

  it("varies with ext", () => {
    expect(thumbnailObjectKey("course-1", "webp", 42)).toBe(
      "course-thumbnails/course-1-42.webp",
    );
  });

  it("url-encodes the courseId so slashes/traversal can't reshape the path", () => {
    expect(thumbnailObjectKey("../../etc/passwd", "jpg", 7)).toBe(
      "course-thumbnails/..%2F..%2Fetc%2Fpasswd-7.jpg",
    );
  });
});

describe("joinPullZoneUrl", () => {
  it("joins a base URL without a trailing slash", () => {
    expect(joinPullZoneUrl("https://xxx.b-cdn.net", "course-thumbnails/a.jpg")).toBe(
      "https://xxx.b-cdn.net/course-thumbnails/a.jpg",
    );
  });

  it("joins a base URL with a trailing slash without doubling it", () => {
    expect(joinPullZoneUrl("https://xxx.b-cdn.net/", "course-thumbnails/a.jpg")).toBe(
      "https://xxx.b-cdn.net/course-thumbnails/a.jpg",
    );
  });
});
