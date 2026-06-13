// C4 / TC5 (CC-5) — Protection controller tests.
//
// Tests use Vitest fake timers + a mocked fetch + direct onPlay/onVisible calls
// so no real DOM events or real network I/O occurs. The test file runs in the
// default Node environment (no jsdom pragma needed) because we drive the
// controller through its public API (onPlay/onVisible) rather than DOM events.
//
// Test coverage:
//   TC5 event-driven: onPlay() / onVisible() fire an immediate beat (fetch
//     called immediately, before any interval elapses).
//   TC5 routing: a resume-beat that returns capped or 401 → routes to those
//     states, not "ok" / "playing".
//   C4 client loop:
//     - fetch error → "reconnecting" + retry on backoff
//     - {ok:true} → "ok" + tokenRef.current updated
//     - capped → interval stopped (no further fetches)
//     - 401 → interval stopped (no further fetches)
//   Stale-closure guard: after an ok beat the ref object identity is stable
//     and .current carries the new value.

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { createProtectionController, type FetchFn } from "./controller";
import { createTokenRef } from "./token-ref";

// Flush pending microtasks (Promise chains) without advancing fake timers.
// Uses vi.advanceTimersByTimeAsync(0) which also drains microtasks in Vitest 4.
async function flushMicrotasks(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Create a mock fetch that returns a canned response. */
function makeFetch(responseBody: unknown, status = 200): Mock & FetchFn {
  return vi.fn().mockResolvedValue({
    status,
    json: () => Promise.resolve(responseBody),
  } as unknown as Response) as unknown as Mock & FetchFn;
}

/** Create a mock fetch that rejects (network error). */
function makeNetworkErrorFetch(): Mock & FetchFn {
  return vi.fn().mockRejectedValue(
    new Error("network failure"),
  ) as unknown as Mock & FetchFn;
}

/** Return an ok heartbeat response body. */
function okBody(token = "tok-new", expires = 9999): object {
  return { ok: true, token, expires };
}

function cappedBody(): object {
  return { ok: false, reason: "capped" };
}

// Beat interval in milliseconds (matches controller.ts BEAT_MS = BEAT_SECONDS * 1000).
const BEAT_MS = 15_000;

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// TC5 — Event-driven beats: onPlay() / onVisible() fire immediately
// ---------------------------------------------------------------------------

describe("TC5 — event-driven beats", () => {
  it("onPlay() fires an immediate beat before any interval elapses", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onPlay();

    // Fetch should have been called already (before advancing timers).
    // We flush microtasks (the Promise chain) without advancing the fake clock.
    await flushMicrotasks();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("onVisible() fires an immediate beat before any interval elapses", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onVisible();
    await flushMicrotasks();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("onPlay() fires the immediate beat AND the interval fires again after BEAT_MS", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onPlay();
    await flushMicrotasks();
    expect(fetchImpl).toHaveBeenCalledTimes(1); // immediate beat

    // Advance one full interval.
    await vi.advanceTimersByTimeAsync(BEAT_MS);
    await flushMicrotasks();
    expect(fetchImpl).toHaveBeenCalledTimes(2); // interval beat

    ctrl.stop();
  });
});

// ---------------------------------------------------------------------------
// TC5 — Resume-beat routing: capped / 401 on onPlay / onVisible
// ---------------------------------------------------------------------------

describe("TC5 — resume-beat routing", () => {
  it("onPlay() that returns capped → status 'capped', not 'ok'", async () => {
    const fetchImpl = makeFetch(cappedBody());
    const tokenRef = createTokenRef();
    const statuses: string[] = [];
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      onStatusChange: (s) => statuses.push(s),
    });

    ctrl.onPlay();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("capped");
    expect(statuses).toContain("capped");
    expect(statuses).not.toContain("ok");
  });

  it("onVisible() that returns capped → status 'capped', not 'ok'", async () => {
    const fetchImpl = makeFetch(cappedBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onVisible();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("capped");
  });

  it("onPlay() that returns HTTP 401 → status 'loggedout'", async () => {
    const fetchImpl = makeFetch({}, 401);
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onPlay();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("loggedout");
  });

  it("onVisible() that returns HTTP 401 → status 'loggedout'", async () => {
    const fetchImpl = makeFetch({}, 401);
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onVisible();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("loggedout");
  });
});

// ---------------------------------------------------------------------------
// C4 — Client loop: fetch outcomes
// ---------------------------------------------------------------------------

describe("C4 — client heartbeat loop", () => {
  it("{ok:true} response → status 'ok' and tokenRef.current updated", async () => {
    const fetchImpl = makeFetch(okBody("new-token", 2000));
    const tokenRef = createTokenRef({ token: "old", expires: 1 });
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await ctrl.beatNow();

    expect(ctrl.getStatus()).toBe("ok");
    expect(tokenRef.current).toEqual({ token: "new-token", expires: 2000 });
  });

  it("fetch network error → status 'reconnecting' and retry fires after backoff", async () => {
    const fetchImpl = makeNetworkErrorFetch();
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.start();
    await flushMicrotasks();

    // Trigger first beat via interval.
    await vi.advanceTimersByTimeAsync(BEAT_MS);
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("reconnecting");
    const callsAfterFirstBeat = fetchImpl.mock.calls.length;

    // Advance past the initial backoff (5 s).
    await vi.advanceTimersByTimeAsync(5_000);
    await flushMicrotasks();

    // A retry fetch should have fired.
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(callsAfterFirstBeat);

    ctrl.stop();
  });

  it("capped response → status 'capped' and interval stopped (no further fetches)", async () => {
    const fetchImpl = makeFetch(cappedBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onPlay();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("capped");
    const callsAtCap = fetchImpl.mock.calls.length;

    // Advance several intervals — the interval must be stopped.
    await vi.advanceTimersByTimeAsync(BEAT_MS * 3);
    await flushMicrotasks();

    expect(fetchImpl.mock.calls.length).toBe(callsAtCap);
  });

  it("401 response → status 'loggedout' and interval stopped (no further fetches)", async () => {
    const fetchImpl = makeFetch({}, 401);
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onPlay();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("loggedout");
    const callsAt401 = fetchImpl.mock.calls.length;

    await vi.advanceTimersByTimeAsync(BEAT_MS * 3);
    await flushMicrotasks();

    expect(fetchImpl.mock.calls.length).toBe(callsAt401);
  });

  it("403 response (none/expired) → status 'ended' and interval stopped (no further fetches)", async () => {
    const fetchImpl = makeFetch({ ok: false, reason: "expired" }, 403);
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onPlay();
    await flushMicrotasks();

    // Terminal access-ended state — NOT a retrying "reconnecting" loop.
    expect(ctrl.getStatus()).toBe("ended");
    const callsAtEnd = fetchImpl.mock.calls.length;

    await vi.advanceTimersByTimeAsync(BEAT_MS * 3);
    await flushMicrotasks();

    expect(fetchImpl.mock.calls.length).toBe(callsAtEnd);
  });

  it("fetch rejects → status 'reconnecting' + retry eventually recovers to 'ok'", async () => {
    // First call rejects; second call succeeds.
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue({
        status: 200,
        json: () => Promise.resolve(okBody("recovered", 5000)),
      } as unknown as Response) as unknown as Mock & FetchFn;

    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await ctrl.beatNow();
    // After first (failing) beat.
    expect(ctrl.getStatus()).toBe("reconnecting");

    // Advance past the first retry backoff (5 s).
    await vi.advanceTimersByTimeAsync(5_000);
    await flushMicrotasks();

    // Second call succeeded.
    expect(ctrl.getStatus()).toBe("ok");
    expect(tokenRef.current).toEqual({ token: "recovered", expires: 5000 });
  });
});

// ---------------------------------------------------------------------------
// Stale-closure guard — ref identity + content after an ok beat
// ---------------------------------------------------------------------------

describe("stale-closure guard", () => {
  it("after an ok beat, the ref object identity is stable and .current has the new value", async () => {
    const fetchImpl = makeFetch(okBody("rotated", 42));
    const tokenRef = createTokenRef({ token: "original", expires: 1 });
    const originalRef = tokenRef; // capture reference identity

    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });
    await ctrl.beatNow();

    // Object identity: same ref, not a replacement.
    expect(tokenRef).toBe(originalRef);
    // Content updated in place.
    expect(tokenRef.current?.token).toBe("rotated");
    expect(tokenRef.current?.expires).toBe(42);
  });

  it("repeated ok beats keep updating .current on the same ref", async () => {
    let callCount = 0;
    const tokens = ["T1", "T2", "T3"];
    const fetchImpl = vi.fn().mockImplementation(() =>
      Promise.resolve({
        status: 200,
        json: () =>
          Promise.resolve(okBody(tokens[callCount++] ?? "T3", callCount * 100)),
      } as unknown as Response),
    ) as unknown as Mock & FetchFn;

    const tokenRef = createTokenRef({ token: "init", expires: 0 });
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await ctrl.beatNow();
    expect(tokenRef.current?.token).toBe("T1");

    await ctrl.beatNow();
    expect(tokenRef.current?.token).toBe("T2");

    await ctrl.beatNow();
    expect(tokenRef.current?.token).toBe("T3");
  });
});

// ---------------------------------------------------------------------------
// Heartbeat request shape
// ---------------------------------------------------------------------------

describe("heartbeat request", () => {
  it("POSTs to /api/video-protect/heartbeat with {lessonId} JSON body", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({
      lessonId: "lesson-abc",
      tokenRef,
      fetchImpl,
    });

    await ctrl.beatNow();

    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/video-protect/heartbeat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ lessonId: "lesson-abc" }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// stop() cancels the interval
// ---------------------------------------------------------------------------

describe("stop()", () => {
  it("stop() prevents further interval beats", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.start();
    ctrl.stop();

    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();

    // No beats should have fired (interval cancelled before first tick).
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("stop() prevents a later erroring beat from resurrecting the retry loop", async () => {
    const fetchImpl = makeNetworkErrorFetch();
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.start();
    ctrl.stop();

    // A beat issued after stop() must be a no-op: no fetch, no scheduled retry.
    // (Regression guard for the always-true handleNetworkError condition.)
    await ctrl.beatNow();
    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();

    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
