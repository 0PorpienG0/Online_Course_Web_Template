import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * Regression coverage for the FIX #1 bug: `shim.ts` used to read
 * `win.Capacitor?.Plugins?.Attest?.sign` ONCE at IIFE install time (i.e. at
 * document-start injection), then close over that captured value forever.
 * If Capacitor's plugin proxy isn't registered yet at that instant, the
 * shim permanently sends every mint/heartbeat unsigned — silently, because
 * the fail-open behavior swallows the missing bridge.
 *
 * These tests exercise `./shim`'s real IIFE against stubbed `window`/
 * `location` globals (no DOM/jsdom available — plain node env), simulating
 * the native plugin registering AFTER the shim has already installed
 * itself on `window.fetch`.
 */

const SELF_ORIGIN = "https://app.example.com";

function installFakeWindowAndLocation(fetchImpl: (...args: unknown[]) => unknown) {
  const fakeWindow = { fetch: fetchImpl } as unknown as Window & Record<string, unknown>;
  (globalThis as unknown as { window: unknown }).window = fakeWindow;
  (globalThis as unknown as { location: unknown }).location = { origin: SELF_ORIGIN };
  return fakeWindow;
}

describe("shim.ts install (lazy per-call plugin lookup)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    delete (globalThis as unknown as { location?: unknown }).location;
  });

  it("signs mint/heartbeat calls even when Attest registers AFTER install (late plugin registration)", async () => {
    const originalFetchImpl = vi.fn(async (_input: unknown, _init?: unknown) => new Response("ok"));
    const fakeWindow = installFakeWindowAndLocation(originalFetchImpl);

    // Import the IIFE BEFORE Capacitor's plugin proxy exists at all.
    expect((fakeWindow as Record<string, unknown>).Capacitor).toBeUndefined();
    await import("./shim");

    // Simulate the native bridge registering itself some time after
    // document-start injection completed.
    const nativeSign = vi.fn(async (_opts: { method: string; path: string }) => ({
      "x-shell-platform": "android",
      "x-shell-version": "1.0.0",
      "x-shell-ts": "1700000000000",
      "x-shell-sig": "deadbeef",
    }));
    (fakeWindow as Record<string, unknown>).Capacitor = {
      Plugins: { Attest: { sign: nativeSign } },
    };

    const shimmedFetch = fakeWindow.fetch as typeof fetch;
    await shimmedFetch(`${SELF_ORIGIN}/api/video-protect/mint`, { method: "POST" });

    // The whole point of the fix: the now-available native signer WAS
    // reached, because the lookup happens per-call, not once at install.
    expect(nativeSign).toHaveBeenCalledWith({
      method: "POST",
      path: "/api/video-protect/mint",
    });
    expect(originalFetchImpl).toHaveBeenCalledTimes(1);

    const [, init] = originalFetchImpl.mock.calls[0] as [unknown, RequestInit | undefined];
    const headers = new Headers(init?.headers);
    expect(headers.get("x-shell-platform")).toBe("android");
    expect(headers.get("x-shell-version")).toBe("1.0.0");
    expect(headers.get("x-shell-ts")).toBe("1700000000000");
    expect(headers.get("x-shell-sig")).toBe("deadbeef");
  });

  it("fails open (unsigned, no throw) when the Attest plugin is never registered", async () => {
    const originalFetchImpl = vi.fn(async (_input: unknown, _init?: unknown) => new Response("ok"));
    const fakeWindow = installFakeWindowAndLocation(originalFetchImpl);

    await import("./shim");

    const shimmedFetch = fakeWindow.fetch as typeof fetch;
    await expect(
      shimmedFetch(`${SELF_ORIGIN}/api/video-protect/mint`, { method: "POST" }),
    ).resolves.toBeInstanceOf(Response);

    expect(originalFetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = originalFetchImpl.mock.calls[0] as [unknown, RequestInit | undefined];
    // Unsigned passthrough: original init reaches originalFetch unchanged.
    expect(init).toEqual({ method: "POST" });
  });
});
