// F9 — Bunny Storage HTTP module tests. Mirrors bunny-stream.test.ts's
// harness (stub env + global fetch, misconfigured/success/non-2xx/throw).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { isBunnyStorageConfigured, uploadThumbnail } from "./bunny-storage";

const ZONE = "my-zone";
const REGION_HOST = "storage.bunnycdn.com";
const ACCESS_KEY = "test-storage-key";
const PULL_ZONE_URL = "https://xxx.b-cdn.net";

function stubEnv() {
  vi.stubEnv("BUNNY_STORAGE_ZONE", ZONE);
  vi.stubEnv("BUNNY_STORAGE_REGION_HOST", REGION_HOST);
  vi.stubEnv("BUNNY_STORAGE_ACCESS_KEY", ACCESS_KEY);
  vi.stubEnv("BUNNY_STORAGE_PULL_ZONE_URL", PULL_ZONE_URL);
}

function mockFetchOnce(response: { ok: boolean; status: number }) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const BYTES = new Uint8Array([1, 2, 3]);

describe("isBunnyStorageConfigured", () => {
  it("returns false when env vars are unset", () => {
    expect(isBunnyStorageConfigured()).toBe(false);
  });

  it("returns false when only some env vars are set", () => {
    vi.stubEnv("BUNNY_STORAGE_ZONE", ZONE);
    vi.stubEnv("BUNNY_STORAGE_REGION_HOST", REGION_HOST);
    expect(isBunnyStorageConfigured()).toBe(false);
  });

  it("returns true when all four env vars are set", () => {
    stubEnv();
    expect(isBunnyStorageConfigured()).toBe(true);
  });
});

describe("uploadThumbnail", () => {
  it("returns misconfigured when env vars are unset, and does not call fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadThumbnail({
      courseId: "course-1",
      contentType: "image/png",
      size: 1024,
      bytes: BYTES,
    });

    expect(result).toEqual({ ok: false, reason: "misconfigured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a validation error and does not call fetch when the type is unsupported", async () => {
    stubEnv();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadThumbnail({
      courseId: "course-1",
      contentType: "image/gif",
      size: 1024,
      bytes: BYTES,
    });

    expect(result).toEqual({ ok: false, reason: "unsupported_type" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a validation error and does not call fetch when the file is too large", async () => {
    stubEnv();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadThumbnail({
      courseId: "course-1",
      contentType: "image/png",
      size: 5 * 1024 * 1024 + 1,
      bytes: BYTES,
    });

    expect(result).toEqual({ ok: false, reason: "too_large" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns the pull-zone URL on success and PUTs to the right URL/method/headers/body", async () => {
    stubEnv();
    const fetchMock = mockFetchOnce({ ok: true, status: 200 });

    const result = await uploadThumbnail({
      courseId: "course-1",
      contentType: "image/png",
      size: 1024,
      bytes: BYTES,
    });

    const expectedTimestamp = Date.now();
    expect(result).toEqual({
      ok: true,
      url: `${PULL_ZONE_URL}/course-thumbnails/course-1-${expectedTimestamp}.png`,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      `https://${REGION_HOST}/${ZONE}/course-thumbnails/course-1-${expectedTimestamp}.png`,
    );
    expect(init.method).toBe("PUT");
    expect(init.headers).toMatchObject({
      AccessKey: ACCESS_KEY,
      "Content-Type": "image/png",
    });
    expect(init.body).toBe(BYTES);
  });

  it("returns bunny_error with status on non-2xx response", async () => {
    stubEnv();
    mockFetchOnce({ ok: false, status: 404 });

    const result = await uploadThumbnail({
      courseId: "course-1",
      contentType: "image/png",
      size: 1024,
      bytes: BYTES,
    });

    expect(result).toEqual({ ok: false, reason: "bunny_error", status: 404 });
  });

  it("returns bunny_error when fetch throws (network failure)", async () => {
    stubEnv();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    const result = await uploadThumbnail({
      courseId: "course-1",
      contentType: "image/png",
      size: 1024,
      bytes: BYTES,
    });

    expect(result).toEqual({ ok: false, reason: "bunny_error" });
  });
});
