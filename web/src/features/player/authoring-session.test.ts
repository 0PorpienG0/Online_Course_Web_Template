// T4 — authoring-session tests.
//
// Ported from the (soon to be deleted, T6) chapter-authoring-player.test.tsx,
// adapted from component-render assertions to the session-level API:
//   - mint() success/failure mapping.
//   - attach() schedules EXACTLY ONE re-mint at the refresh boundary.
//   - ZERO heartbeat / lease calls — every fetch hits only the mint URL.
//   - retry resilience: a transient re-mint failure retries and recovers,
//     rotating tokenRef in place.
//   - retries exhausted -> terminal setFailMessage with the "unavailable"
//     string, and the timer stops (no further fetches).
//
// Test env defaults to node (see web/vitest.config.ts); no DOM/React needed
// since the session is plain TS. fetch is mocked; timers are fake.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { createAuthoringSession, MINT_URL } from "./authoring-session";
import type { SessionAttachContext } from "./playback-session";
import type { TokenValue } from "@/features/video-protect/token-ref";

const HEARTBEAT_URL = "/api/video-protect/heartbeat";

const REFRESH_BUFFER_SECONDS = 30;
const REFRESH_RETRY_MS = 5000;
const REFRESH_MAX_RETRIES = 5;

const NOW_MS = Date.UTC(2026, 6, 11, 0, 0, 0);
const NOW_SEC = Math.floor(NOW_MS / 1000);
const TTL_SECONDS = 300;
const EXPIRES_SEC = NOW_SEC + TTL_SECONDS;
// (expires - buffer - now) * 1000 = (300 - 30) * 1000.
const REFRESH_DELAY_MS = (TTL_SECONDS - REFRESH_BUFFER_SECONDS) * 1000; // 270_000

// expires is relative to the CURRENT virtual clock (not a fixed constant) so
// that repeated re-mints (each fired at t = previous expires - buffer) always
// produce a fresh future expiry — mirroring a real mint endpoint. A fixed
// absolute expires would make every re-mint's recomputed delay collapse to 0
// forever (fixed point), spinning vi.advanceTimersByTimeAsync indefinitely.
function mintOkResponse(): Response {
  return new Response(
    JSON.stringify({
      token: "tok-" + Math.random().toString(36).slice(2),
      expires: Math.floor(Date.now() / 1000) + TTL_SECONDS,
      hlsUrl: "https://cdn.example.com/lesson/master.m3u8",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function makeCtx(initial: TokenValue | null): {
  ctx: SessionAttachContext;
  tokenRef: { current: TokenValue | null };
  setStatus: ReturnType<typeof vi.fn>;
  setFailMessage: ReturnType<typeof vi.fn>;
} {
  const tokenRef = { current: initial };
  const setStatus = vi.fn();
  const setFailMessage = vi.fn();
  const ctx: SessionAttachContext = {
    lessonId: "lesson-1",
    // Session code under test never touches ctx.video directly.
    video: {} as HTMLVideoElement,
    tokenRef,
    setStatus,
    setFailMessage,
  };
  return { ctx, tokenRef, setStatus, setFailMessage };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW_MS);
  global.fetch = vi.fn(() => Promise.resolve(mintOkResponse()));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// mint() — success/failure mapping
// ---------------------------------------------------------------------------

describe("createAuthoringSession — mint", () => {
  it("POSTs the mint URL with { lessonId } and maps a 200 to MintResult ok", async () => {
    const session = createAuthoringSession();
    const result = await session.mint("lesson-1");

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe(MINT_URL);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ lessonId: "lesson-1" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.expires).toBe(EXPIRES_SEC);
      expect(result.value.hlsUrl).toBe("https://cdn.example.com/lesson/master.m3u8");
    }
  });

  it("maps a non-2xx response to ok:false with a user-facing message", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 409 })),
    );
    const session = createAuthoringSession();
    const result = await session.mint("lesson-1");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/still processing/i);
    }
  });

  it("maps a network failure to the unavailable message", async () => {
    global.fetch = vi.fn(() => Promise.reject(new Error("network down")));
    const session = createAuthoringSession();
    const result = await session.mint("lesson-1");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/unavailable/i);
    }
  });
});

// ---------------------------------------------------------------------------
// attach() — re-mint scheduling
// ---------------------------------------------------------------------------

describe("createAuthoringSession — attach re-mint scheduling", () => {
  it("calls setStatus('ok') immediately after wiring", () => {
    const session = createAuthoringSession();
    const { ctx, setStatus } = makeCtx({ token: "seed", expires: EXPIRES_SEC });

    const teardown = session.attach(ctx);

    expect(setStatus).toHaveBeenCalledWith("ok");
    teardown();
  });

  it("fires EXACTLY ONE re-mint at the refresh boundary (not before)", async () => {
    const session = createAuthoringSession();
    const { ctx } = makeCtx({ token: "seed", expires: EXPIRES_SEC });
    const teardown = session.attach(ctx);

    // No mint yet — attach() itself does not mint, only schedules.
    expect(global.fetch).toHaveBeenCalledTimes(0);

    // Advance to JUST BEFORE the boundary — no re-mint yet.
    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS - 1);
    expect(global.fetch).toHaveBeenCalledTimes(0);

    // Cross the boundary — exactly ONE re-mint fires.
    await vi.advanceTimersByTimeAsync(1);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // The re-mint reschedules exactly one further timer — no runaway doubling.
    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS);
    expect(global.fetch).toHaveBeenCalledTimes(2);

    teardown();
  });

  it("rotates ctx.tokenRef IN PLACE on each successful re-mint", async () => {
    const session = createAuthoringSession();
    const { ctx, tokenRef } = makeCtx({ token: "seed", expires: EXPIRES_SEC });
    const originalRef = tokenRef;
    const teardown = session.attach(ctx);

    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS);

    expect(tokenRef).toBe(originalRef); // same object identity
    expect(tokenRef.current).not.toBeNull();
    expect(tokenRef.current?.token).not.toBe("seed");
    // Re-minted expiry is a fresh future timestamp (> the original).
    expect(tokenRef.current?.expires ?? 0).toBeGreaterThan(EXPIRES_SEC);

    teardown();
  });

  it("issues ZERO heartbeat and ZERO lease calls — only the mint URL is ever hit", async () => {
    const session = createAuthoringSession();
    const { ctx } = makeCtx({ token: "seed", expires: EXPIRES_SEC });
    const teardown = session.attach(ctx);

    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS);
    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS);

    const urls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0],
    );
    expect(urls.length).toBeGreaterThanOrEqual(2);
    expect(urls.every((u) => u === MINT_URL)).toBe(true);
    expect(urls).not.toContain(HEARTBEAT_URL);

    teardown();
  });

  it("clears the outstanding re-mint timer on teardown (no re-mint after)", async () => {
    const session = createAuthoringSession();
    const { ctx } = makeCtx({ token: "seed", expires: EXPIRES_SEC });
    const teardown = session.attach(ctx);

    teardown();

    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS * 2);
    expect(global.fetch).toHaveBeenCalledTimes(0);
  });
});

// ---------------------------------------------------------------------------
// attach() — re-mint retry resilience
// ---------------------------------------------------------------------------

describe("createAuthoringSession — re-mint retry resilience", () => {
  it("recovers from a transient re-mint failure without surfacing an error", async () => {
    // The boundary re-mint (call 1) blips; the retry (call 2) succeeds.
    let call = 0;
    global.fetch = vi.fn(() => {
      call += 1;
      if (call === 1) return Promise.reject(new Error("transient blip"));
      return Promise.resolve(mintOkResponse());
    });

    const session = createAuthoringSession();
    const { ctx, tokenRef, setFailMessage } = makeCtx({
      token: "seed",
      expires: EXPIRES_SEC,
    });
    const teardown = session.attach(ctx);

    // Cross the refresh boundary — the re-mint fires and fails silently.
    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(setFailMessage).not.toHaveBeenCalled();
    expect(tokenRef.current?.token).toBe("seed"); // not rotated yet

    // The scheduled retry fires and succeeds — rotation resumes.
    await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(setFailMessage).not.toHaveBeenCalled();
    expect(tokenRef.current?.token).not.toBe("seed");

    teardown();
  });

  it("surfaces the terminal 'unavailable' message only after all retries are exhausted, then stops", async () => {
    // Every re-mint attempt fails.
    global.fetch = vi.fn(() => Promise.reject(new Error("mint down")));

    const session = createAuthoringSession();
    const { ctx, setFailMessage } = makeCtx({
      token: "seed",
      expires: EXPIRES_SEC,
    });
    const teardown = session.attach(ctx);

    // Boundary re-mint fails (call 1) and schedules the first retry — still
    // no terminal error, the current token is presumed valid through the
    // retry window.
    await vi.advanceTimersByTimeAsync(REFRESH_DELAY_MS);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(setFailMessage).not.toHaveBeenCalled();

    // Exhaust every retry (each on its own REFRESH_RETRY_MS timer).
    for (let i = 0; i < REFRESH_MAX_RETRIES; i++) {
      await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS);
    }

    // 1 boundary re-mint + MAX_RETRIES failed retries.
    expect(global.fetch).toHaveBeenCalledTimes(1 + REFRESH_MAX_RETRIES);
    expect(setFailMessage).toHaveBeenCalledTimes(1);
    expect(setFailMessage).toHaveBeenCalledWith(expect.stringMatching(/unavailable/i));

    // No further timer is scheduled after retries are exhausted.
    await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS * 3);
    expect(global.fetch).toHaveBeenCalledTimes(1 + REFRESH_MAX_RETRIES);

    teardown();
  });
});
