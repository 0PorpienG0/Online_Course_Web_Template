import { describe, it, expect, vi } from "vitest";
import { createFetchShim, GATED_PATHS } from "./shim-core";

const SELF_ORIGIN = "https://app.example.com";

const FAKE_HEADERS = {
  "x-shell-platform": "android",
  "x-shell-version": "1.0.0",
  "x-shell-ts": "1700000000000",
  "x-shell-sig": "deadbeef",
};

function makeOriginalFetch() {
  const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    return new Response("ok");
  });
  return { fn, calls };
}

describe("GATED_PATHS", () => {
  it("contains exactly the mint and heartbeat endpoints", () => {
    expect(GATED_PATHS).toEqual([
      "/api/video-protect/mint",
      "/api/video-protect/heartbeat",
    ]);
  });
});

describe("createFetchShim", () => {
  it("signs a gated same-origin POST to /api/video-protect/mint", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async (_method: string, _path: string) => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    await shimFetch(`${SELF_ORIGIN}/api/video-protect/mint`, { method: "POST" });

    expect(sign).toHaveBeenCalledWith("POST", "/api/video-protect/mint");
    expect(originalFetch).toHaveBeenCalledTimes(1);

    const { input, init } = calls[0];
    // headers should be present either on init.headers or on a Request input
    let headers: Headers;
    if (input instanceof Request) {
      headers = input.headers;
    } else {
      headers = new Headers(init?.headers);
    }
    expect(headers.get("x-shell-platform")).toBe("android");
    expect(headers.get("x-shell-version")).toBe("1.0.0");
    expect(headers.get("x-shell-ts")).toBe("1700000000000");
    expect(headers.get("x-shell-sig")).toBe("deadbeef");
  });

  it("signs the gated heartbeat path likewise", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    await shimFetch(`${SELF_ORIGIN}/api/video-protect/heartbeat`, { method: "POST" });

    expect(sign).toHaveBeenCalledWith("POST", "/api/video-protect/heartbeat");
    const { input, init } = calls[0];
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
    expect(headers.get("x-shell-sig")).toBe("deadbeef");
  });

  it("does not sign a non-gated path and passes through untouched", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    const url = `${SELF_ORIGIN}/api/other`;
    const init: RequestInit = { method: "GET" };
    await shimFetch(url, init);

    expect(sign).not.toHaveBeenCalled();
    expect(originalFetch).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toBe(url);
    expect(calls[0].init).toBe(init);
  });

  it("does not sign a Bunny CDN URL and passes through untouched", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    const url = "https://video-cdn.b-cdn.net/some/segment.ts";
    await shimFetch(url);

    expect(sign).not.toHaveBeenCalled();
    expect(originalFetch).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toBe(url);
    expect(calls[0].init).toBeUndefined();
  });

  it("does not sign a cross-origin request even to a gated path", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    const url = "https://evil.example.com/api/video-protect/mint";
    const init: RequestInit = { method: "POST" };
    await shimFetch(url, init);

    expect(sign).not.toHaveBeenCalled();
    expect(originalFetch).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toBe(url);
    expect(calls[0].init).toBe(init);
  });

  it("falls back to unsigned passthrough when sign throws", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => {
      throw new Error("native bridge exploded");
    });
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    const url = `${SELF_ORIGIN}/api/video-protect/mint`;
    const init: RequestInit = { method: "POST" };

    await expect(shimFetch(url, init)).resolves.toBeInstanceOf(Response);

    expect(originalFetch).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toBe(url);
    expect(calls[0].init).toBe(init);
  });

  it("falls back to unsigned passthrough when sign resolves an empty object", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({}));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    const url = `${SELF_ORIGIN}/api/video-protect/heartbeat`;
    const init: RequestInit = { method: "POST" };
    await shimFetch(url, init);

    expect(originalFetch).toHaveBeenCalledTimes(1);
    expect(calls[0].input).toBe(url);
    expect(calls[0].init).toBe(init);
  });

  it("preserves caller-supplied headers alongside the injected 4", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    await shimFetch(`${SELF_ORIGIN}/api/video-protect/mint`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-custom": "abc" },
    });

    const { input, init } = calls[0];
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-custom")).toBe("abc");
    expect(headers.get("x-shell-sig")).toBe("deadbeef");
  });

  it("defaults method to GET and signs a gated GET request", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    await shimFetch(`${SELF_ORIGIN}/api/video-protect/mint`);

    expect(sign).toHaveBeenCalledWith("GET", "/api/video-protect/mint");
    const { input, init } = calls[0];
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
    expect(headers.get("x-shell-sig")).toBe("deadbeef");
  });

  it("signs a relative-path caller with a JSON body (real-caller shape), preserving content-type and body verbatim", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    const body = JSON.stringify({ lessonId: "abc" });
    await shimFetch("/api/video-protect/mint", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });

    expect(sign).toHaveBeenCalledWith("POST", "/api/video-protect/mint");
    expect(originalFetch).toHaveBeenCalledTimes(1);

    const { input, init } = calls[0];
    // The relative path was resolved against selfOrigin, so no Request
    // reconstruction was needed — input stays the original relative string.
    expect(input).toBe("/api/video-protect/mint");

    const headers = new Headers(init?.headers);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-shell-platform")).toBe("android");
    expect(headers.get("x-shell-version")).toBe("1.0.0");
    expect(headers.get("x-shell-ts")).toBe("1700000000000");
    expect(headers.get("x-shell-sig")).toBe("deadbeef");

    expect(init?.body).toBe(body);
  });

  it("supports a Request object as input, preserving method via the Request", async () => {
    const { fn: originalFetch, calls } = makeOriginalFetch();
    const sign = vi.fn(async () => ({ ...FAKE_HEADERS }));
    const shimFetch = createFetchShim({ originalFetch, sign, selfOrigin: SELF_ORIGIN });

    const req = new Request(`${SELF_ORIGIN}/api/video-protect/heartbeat`, { method: "POST" });
    await shimFetch(req);

    expect(sign).toHaveBeenCalledWith("POST", "/api/video-protect/heartbeat");
    const { input } = calls[0];
    expect(input).toBeInstanceOf(Request);
    const headers = (input as Request).headers;
    expect(headers.get("x-shell-sig")).toBe("deadbeef");
  });
});
