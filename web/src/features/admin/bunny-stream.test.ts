// T3 — Bunny Stream HTTP module tests.
//
// Stubs the global fetch and env vars so createVideo/getVideoStatus/deleteVideo
// can be exercised without a real network call. Mirrors the env-read-inside,
// misconfigured-guard, non-2xx, and network-throw conventions used across the
// admin feature (see stores.ts mintToken/mintThumbToken).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createVideo,
  deleteVideo,
  getVideoStatus,
  mapBunnyStatus,
  mintTusUpload,
} from "./bunny-stream";
import { signTusUpload } from "./bunny-stream-signature";

const LIBRARY_ID = "12345";
const API_KEY = "test-api-key";
const BASE = `https://video.bunnycdn.com/library/${LIBRARY_ID}/videos`;

function stubEnv() {
  vi.stubEnv("BUNNY_STREAM_LIBRARY_ID", LIBRARY_ID);
  vi.stubEnv("BUNNY_STREAM_API_KEY", API_KEY);
}

function mockFetchOnce(response: { ok: boolean; status: number; json?: () => Promise<unknown> }) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("mapBunnyStatus", () => {
  it.each([
    [0, "uploading"],
    [1, "uploading"],
    [2, "processing"],
    [3, "processing"],
    [7, "processing"],
    [8, "processing"],
    [4, "finished"],
    [5, "errored"],
    [6, "errored"],
    [999, "processing"],
  ] as const)("maps code %d to %s", (code, expected) => {
    expect(mapBunnyStatus(code)).toBe(expected);
  });
});

describe("createVideo", () => {
  it("returns misconfigured when env vars are unset, and does not call fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await createVideo("My Video");

    expect(result).toEqual({ ok: false, reason: "misconfigured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns guid on success and calls fetch with the right URL/method/headers", async () => {
    stubEnv();
    const fetchMock = mockFetchOnce({
      ok: true,
      status: 200,
      json: async () => ({ guid: "video-guid-1" }),
    });

    const result = await createVideo("My Video");

    expect(result).toEqual({ ok: true, guid: "video-guid-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(BASE);
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      AccessKey: API_KEY,
      "Content-Type": "application/json",
    });
    expect(JSON.parse(init.body)).toEqual({ title: "My Video" });
  });

  it("returns bunny_error with status on non-2xx response", async () => {
    stubEnv();
    mockFetchOnce({ ok: false, status: 404 });

    const result = await createVideo("My Video");

    expect(result).toEqual({ ok: false, reason: "bunny_error", status: 404 });
  });

  it("returns bunny_error when fetch throws (network failure)", async () => {
    stubEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );

    const result = await createVideo("My Video");

    expect(result).toEqual({ ok: false, reason: "bunny_error" });
  });
});

describe("getVideoStatus", () => {
  it("returns misconfigured when env vars are unset, and does not call fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await getVideoStatus("video-guid-1");

    expect(result).toEqual({ ok: false, reason: "misconfigured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns finished status with durationSeconds when length > 0", async () => {
    stubEnv();
    const fetchMock = mockFetchOnce({
      ok: true,
      status: 200,
      json: async () => ({ status: 4, length: 123 }),
    });

    const result = await getVideoStatus("video-guid-1");

    expect(result).toEqual({ ok: true, status: "finished", durationSeconds: 123 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/video-guid-1`);
    expect(init.method).toBe("GET");
    expect(init.headers).toMatchObject({
      AccessKey: API_KEY,
      Accept: "application/json",
    });
  });

  it("returns processing status with durationSeconds null when length is 0", async () => {
    stubEnv();
    mockFetchOnce({
      ok: true,
      status: 200,
      json: async () => ({ status: 2, length: 0 }),
    });

    const result = await getVideoStatus("video-guid-1");

    expect(result).toEqual({ ok: true, status: "processing", durationSeconds: null });
  });

  it("returns bunny_error with status on non-2xx response", async () => {
    stubEnv();
    mockFetchOnce({ ok: false, status: 404 });

    const result = await getVideoStatus("video-guid-1");

    expect(result).toEqual({ ok: false, reason: "bunny_error", status: 404 });
  });

  it("returns bunny_error when fetch throws (network failure)", async () => {
    stubEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );

    const result = await getVideoStatus("video-guid-1");

    expect(result).toEqual({ ok: false, reason: "bunny_error" });
  });
});

describe("deleteVideo", () => {
  it("returns misconfigured when env vars are unset, and does not call fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await deleteVideo("video-guid-1");

    expect(result).toEqual({ ok: false, reason: "misconfigured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns ok on success and calls fetch with the right URL/method/headers", async () => {
    stubEnv();
    const fetchMock = mockFetchOnce({ ok: true, status: 200 });

    const result = await deleteVideo("video-guid-1");

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/video-guid-1`);
    expect(init.method).toBe("DELETE");
    expect(init.headers).toMatchObject({ AccessKey: API_KEY });
  });

  it("returns bunny_error with status on non-2xx response", async () => {
    stubEnv();
    mockFetchOnce({ ok: false, status: 404 });

    const result = await deleteVideo("video-guid-1");

    expect(result).toEqual({ ok: false, reason: "bunny_error", status: 404 });
  });

  it("returns bunny_error when fetch throws (network failure)", async () => {
    stubEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );

    const result = await deleteVideo("video-guid-1");

    expect(result).toEqual({ ok: false, reason: "bunny_error" });
  });
});

describe("mintTusUpload", () => {
  it("returns misconfigured when env vars are unset", () => {
    const result = mintTusUpload("video-guid-1");

    expect(result).toEqual({ ok: false, reason: "misconfigured" });
  });

  it("returns the signed upload envelope with a matching signature", () => {
    stubEnv();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const result = mintTusUpload("video-guid-1");

    const expectedExpiration = Math.floor(Date.now() / 1000) + 3600;
    const expectedSignature = signTusUpload(
      LIBRARY_ID,
      API_KEY,
      expectedExpiration,
      "video-guid-1",
    );

    expect(result).toEqual({
      ok: true,
      endpoint: "https://video.bunnycdn.com/tusupload",
      libraryId: LIBRARY_ID,
      guid: "video-guid-1",
      signature: expectedSignature,
      expiration: expectedExpiration,
    });
  });
});
