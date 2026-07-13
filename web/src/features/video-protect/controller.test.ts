// C4 / TC5 (CC-5) — Protection controller tests.
//
// Most tests use Vitest fake timers + a mocked fetch + direct onPlay/onVisible
// calls so no real DOM events or real network I/O occurs (default Node env).
// The "play-gated interval" block additionally exercises attach()'s real DOM
// wiring via a fake media element (an EventTarget with a settable `paused`) and
// a stubbed `document`, since that wiring is where the paused-drain bug lived.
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
//   Play-gated interval (regression — paused-drain bug):
//     - paused ⇒ interval torn down (no further fetches)
//     - resume ⇒ interval re-armed
//     - tab becomes visible while paused ⇒ NO re-arm
//     - mount (attach + one access beat, no play) ⇒ no interval drain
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

/**
 * A minimal stand-in for HTMLMediaElement: a real EventTarget (so addEventListener
 * / dispatchEvent work in the Node env) plus a settable `paused` flag. attach()
 * only ever reads `media.paused` and (de)registers play/pause listeners.
 */
type FakeMedia = EventTarget & { paused: boolean };
function makeFakeMedia(): FakeMedia {
  return Object.assign(new EventTarget(), { paused: true });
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

    // onPlay arms the interval AND fires an immediate beat (network error).
    ctrl.onPlay();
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
// onRemaining — server-authoritative remaining watch-budget seconds, parsed
// from the {ok:true} heartbeat body and surfaced via the optional dep.
// ---------------------------------------------------------------------------

describe("onRemaining", () => {
  it("{ok:true, remainingSeconds:42} → onRemaining is called with 42", async () => {
    const fetchImpl = makeFetch({ ok: true, token: "tok", expires: 9999, remainingSeconds: 42 });
    const tokenRef = createTokenRef();
    const onRemaining = vi.fn();
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      onRemaining,
    });

    await ctrl.beatNow();

    expect(onRemaining).toHaveBeenCalledWith(42);
  });

  it("{ok:true, remainingSeconds:null} → onRemaining is called with null (uncapped)", async () => {
    const fetchImpl = makeFetch({ ok: true, token: "tok", expires: 9999, remainingSeconds: null });
    const tokenRef = createTokenRef();
    const onRemaining = vi.fn();
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      onRemaining,
    });

    await ctrl.beatNow();

    expect(onRemaining).toHaveBeenCalledWith(null);
  });

  it("{ok:true} response missing remainingSeconds entirely → onRemaining is called with null (defensive)", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const onRemaining = vi.fn();
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      onRemaining,
    });

    await ctrl.beatNow();

    expect(onRemaining).toHaveBeenCalledWith(null);
  });

  it("does not throw when onRemaining is not provided", async () => {
    const fetchImpl = makeFetch({ ok: true, token: "tok", expires: 9999, remainingSeconds: 7 });
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await expect(ctrl.beatNow()).resolves.not.toThrow();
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

  it("onPause() POSTs a pause beat with paused:true in the body", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({
      lessonId: "lesson-abc",
      tokenRef,
      fetchImpl,
    });

    ctrl.onPause();
    await flushMicrotasks();

    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/video-protect/heartbeat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ lessonId: "lesson-abc", paused: true }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// accessCheck — mount beat: resets the clock (paused:true) but still retries.
// ---------------------------------------------------------------------------

describe("accessCheck (mount access beat)", () => {
  it("POSTs paused:true so the server resets the clock (idle pre-play gap isn't counted)", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({
      lessonId: "lesson-abc",
      tokenRef,
      fetchImpl,
    });

    await ctrl.accessCheck();

    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/video-protect/heartbeat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ lessonId: "lesson-abc", paused: true }),
      }),
    );
  });

  it("confirms access on success → status 'ok'", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await ctrl.accessCheck();

    expect(ctrl.getStatus()).toBe("ok");
  });

  it("does NOT arm the interval (no beats after BEAT_MS without a play event)", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await ctrl.accessCheck();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("retries on network error (NOT silent like a pause beat) → status 'reconnecting'", async () => {
    const fetchImpl = makeNetworkErrorFetch();
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await ctrl.accessCheck();

    // The play button is gated on this beat, so a failed access check must
    // surface "reconnecting" and schedule a retry — unlike the best-effort pause beat.
    expect(ctrl.getStatus()).toBe("reconnecting");
    const callsAfterFirst = fetchImpl.mock.calls.length;

    await vi.advanceTimersByTimeAsync(5_000);
    await flushMicrotasks();
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(callsAfterFirst);

    ctrl.stop();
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

    // onPlay arms the interval and fires one immediate beat; stop() then cancels
    // the interval so no further beats fire.
    ctrl.onPlay();
    ctrl.stop();
    await flushMicrotasks();
    const callsAfterStop = fetchImpl.mock.calls.length; // the single immediate beat

    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();

    // No further beats — the interval was cancelled by stop().
    expect(fetchImpl.mock.calls.length).toBe(callsAfterStop);
  });

  it("stop() prevents a later erroring beat from resurrecting the retry loop", async () => {
    const fetchImpl = makeNetworkErrorFetch();
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.stop();

    // A beat issued after stop() must be a no-op: no fetch, no scheduled retry.
    // (Regression guard for the always-true handleNetworkError condition.)
    await ctrl.beatNow();
    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();

    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Play-gated interval — regression tests for the paused-drain bug.
//
// These drive attach()'s real DOM wiring: play/pause events on a fake media
// element and visibilitychange on a stubbed document. The bug was that the
// interval, once armed, beat every BEAT_MS whether or not the video was playing.
// ---------------------------------------------------------------------------

describe("play-gated interval (attach + DOM events)", () => {
  let fakeDoc: EventTarget & { visibilityState: string };

  beforeEach(() => {
    fakeDoc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", fakeDoc);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function attachController(
    fetchImpl: Mock & FetchFn,
    media: FakeMedia,
    genToken?: () => string,
  ) {
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      ...(genToken ? { genToken } : {}),
    });
    const detach = ctrl.attach(media as unknown as HTMLMediaElement);
    return { ctrl, detach };
  }

  it("pause tears down the interval — no further beats while paused (the bug)", async () => {
    const fetchImpl = makeFetch(okBody());
    const media = makeFakeMedia();
    const { detach } = attachController(fetchImpl, media);

    // Play: arms interval + immediate beat.
    media.paused = false;
    media.dispatchEvent(new Event("play"));
    await flushMicrotasks();
    // One interval tick beats again.
    await vi.advanceTimersByTimeAsync(BEAT_MS);
    await flushMicrotasks();
    expect(fetchImpl.mock.calls.length).toBe(2);

    // Pause: one final pause beat, then the interval is torn down.
    media.paused = true;
    media.dispatchEvent(new Event("pause"));
    await flushMicrotasks();
    const callsAfterPause = fetchImpl.mock.calls.length; // 3 (2 + pause beat)

    // Advance many intervals — NO further beats. This is the regression.
    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();
    expect(fetchImpl.mock.calls.length).toBe(callsAfterPause);

    detach();
  });

  it("the pause beat carries paused:true (and reuses the token claimed by the preceding play)", async () => {
    const fetchImpl = makeFetch(okBody());
    const media = makeFakeMedia();
    // Deterministic token so the pause beat's body is asserted exactly — the
    // play event (onPlay) claims "tok-play-1", and the pause beat (lease:
    // "renew") must reuse it rather than sending no token at all.
    const { detach } = attachController(fetchImpl, media, () => "tok-play-1");

    media.paused = false;
    media.dispatchEvent(new Event("play"));
    await flushMicrotasks();

    media.paused = true;
    media.dispatchEvent(new Event("pause"));
    await flushMicrotasks();

    expect(fetchImpl).toHaveBeenLastCalledWith(
      "/api/video-protect/heartbeat",
      expect.objectContaining({
        body: JSON.stringify({
          lessonId: "L1",
          paused: true,
          playbackToken: "tok-play-1",
          claim: false,
        }),
      }),
    );

    detach();
  });

  it("resume after pause re-arms the interval", async () => {
    const fetchImpl = makeFetch(okBody());
    const media = makeFakeMedia();
    const { detach } = attachController(fetchImpl, media);

    media.paused = false;
    media.dispatchEvent(new Event("play"));
    await flushMicrotasks();

    media.paused = true;
    media.dispatchEvent(new Event("pause"));
    await flushMicrotasks();

    // Resume.
    media.paused = false;
    media.dispatchEvent(new Event("play"));
    await flushMicrotasks();
    const callsAfterResume = fetchImpl.mock.calls.length;

    // The interval beats again after resume.
    await vi.advanceTimersByTimeAsync(BEAT_MS);
    await flushMicrotasks();
    expect(fetchImpl.mock.calls.length).toBe(callsAfterResume + 1);

    detach();
  });

  it("tab becomes visible while the video is PAUSED → does NOT re-arm the interval", async () => {
    const fetchImpl = makeFetch(okBody());
    const media = makeFakeMedia(); // paused = true
    const { detach } = attachController(fetchImpl, media);

    // Tab returns to foreground, but the video is paused.
    fakeDoc.visibilityState = "visible";
    fakeDoc.dispatchEvent(new Event("visibilitychange"));
    await flushMicrotasks();

    // No beat, and no interval armed.
    await vi.advanceTimersByTimeAsync(BEAT_MS * 3);
    await flushMicrotasks();
    expect(fetchImpl).not.toHaveBeenCalled();

    detach();
  });

  it("mount (attach + one access beat, no play event) does not drain via the interval", async () => {
    const fetchImpl = makeFetch(okBody());
    const media = makeFakeMedia(); // paused = true, as at mount
    const { ctrl, detach } = attachController(fetchImpl, media);

    // The mount path fires a single accessCheck() for the access check.
    await ctrl.accessCheck();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // Without a play event, the interval is never armed — no drain.
    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    detach();
  });
});

// ---------------------------------------------------------------------------
// CQ-R1 — "takenover" status: 200 {ok:false, reason:"taken_over"} is terminal,
// NOT a network error. Regression guard for the old perpetual-reconnecting bug
// (the body matched neither isOkResponse nor isCappedResponse and fell through
// to handleNetworkError()).
// ---------------------------------------------------------------------------

function takenOverBody(): object {
  return { ok: false, reason: "taken_over" };
}

describe("CQ-R1 — taken_over response → status 'takenover'", () => {
  it("200 {ok:false, reason:'taken_over'} → status 'takenover', interval + retry torn down, no further beats, NEVER 'reconnecting'", async () => {
    const fetchImpl = makeFetch(takenOverBody());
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

    expect(ctrl.getStatus()).toBe("takenover");
    expect(statuses).toContain("takenover");
    expect(statuses).not.toContain("reconnecting");

    const callsAtTakenOver = fetchImpl.mock.calls.length;

    // Advance many intervals AND past several retry-backoff windows — no
    // further beats should ever fire, and status must never flip to
    // "reconnecting" (the old bug: unknown shape → handleNetworkError()).
    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(60_000);
    await flushMicrotasks();

    expect(fetchImpl.mock.calls.length).toBe(callsAtTakenOver);
    expect(ctrl.getStatus()).toBe("takenover");
    expect(statuses).not.toContain("reconnecting");
  });

  it("onVisible() that returns taken_over → status 'takenover', not 'ok'", async () => {
    const fetchImpl = makeFetch(takenOverBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onVisible();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("takenover");
  });

  it("revival: after 'takenover', onPlay() beats again and can return to 'ok'", async () => {
    // First beat: taken over. Second beat (after onPlay revives): ok.
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        json: () => Promise.resolve(takenOverBody()),
      } as unknown as Response)
      .mockResolvedValue({
        status: 200,
        json: () => Promise.resolve(okBody("reclaimed", 12345)),
      } as unknown as Response) as unknown as Mock & FetchFn;

    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    ctrl.onPlay();
    await flushMicrotasks();
    expect(ctrl.getStatus()).toBe("takenover");

    // Revive: a later onPlay() must beat again (not be swallowed by `stopped`).
    ctrl.onPlay();
    await flushMicrotasks();

    expect(ctrl.getStatus()).toBe("ok");
    expect(tokenRef.current).toEqual({ token: "reclaimed", expires: 12345 });

    ctrl.stop();
  });
});

// ---------------------------------------------------------------------------
// A3 — Beat matrix: per-caller lease + token wiring.
//
// accessCheck  → lease:"none"  (no playbackToken/claim)
// onPlay       → lease:"claim" (fresh token via genToken, claim:true)
// onVisible    → lease:"renew" (existing token, claim:false)
// interval     → lease:"renew" (existing token, claim:false)
// onPause      → lease:"renew" (existing token, claim:false)
// ---------------------------------------------------------------------------

describe("A3 — beat matrix (lease + token wiring)", () => {
  function parseBody(call: unknown[]): Record<string, unknown> {
    const init = call[1] as RequestInit;
    return JSON.parse(init.body as string);
  }

  it("accessCheck() sends NO playbackToken/claim (lease:'none')", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    await ctrl.accessCheck();

    const body = parseBody(fetchImpl.mock.calls[0]);
    expect(body).not.toHaveProperty("playbackToken");
    expect(body).not.toHaveProperty("claim");
  });

  it("onPlay() generates a FRESH token (via injected genToken) and sends playbackToken + claim:true", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const genToken = vi.fn(() => "fresh-token-1");
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      genToken,
    });

    ctrl.onPlay();
    await flushMicrotasks();

    expect(genToken).toHaveBeenCalledTimes(1);
    const body = parseBody(fetchImpl.mock.calls[0]);
    expect(body.playbackToken).toBe("fresh-token-1");
    expect(body.claim).toBe(true);

    ctrl.stop();
  });

  it("onVisible() reuses the current token with claim:false (lease:'renew')", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const genToken = vi.fn(() => "fresh-token-2");
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      genToken,
    });

    // Claim first via onPlay so a token exists.
    ctrl.onPlay();
    await flushMicrotasks();
    ctrl.stop();
    fetchImpl.mockClear();

    ctrl.onVisible();
    await flushMicrotasks();

    expect(genToken).toHaveBeenCalledTimes(1); // NOT called again by onVisible
    const body = parseBody(fetchImpl.mock.calls[0]);
    expect(body.playbackToken).toBe("fresh-token-2");
    expect(body.claim).toBe(false);

    ctrl.stop();
  });

  it("the interval beat reuses the current token with claim:false", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const genToken = vi.fn(() => "fresh-token-3");
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      genToken,
    });

    ctrl.onPlay(); // immediate claim beat + arms interval
    await flushMicrotasks();
    fetchImpl.mockClear();

    await vi.advanceTimersByTimeAsync(BEAT_MS);
    await flushMicrotasks();

    expect(genToken).toHaveBeenCalledTimes(1); // interval never re-mints
    const body = parseBody(fetchImpl.mock.calls[0]);
    expect(body.playbackToken).toBe("fresh-token-3");
    expect(body.claim).toBe(false);

    ctrl.stop();
  });

  it("onPause() reuses the current token with claim:false (lease:'renew')", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const genToken = vi.fn(() => "fresh-token-4");
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl,
      genToken,
    });

    ctrl.onPlay();
    await flushMicrotasks();
    fetchImpl.mockClear();

    ctrl.onPause();
    await flushMicrotasks();

    const body = parseBody(fetchImpl.mock.calls[0]);
    expect(body.playbackToken).toBe("fresh-token-4");
    expect(body.claim).toBe(false);
    expect(body.paused).toBe(true);
  });

  it("a renew beat before any onPlay omits playbackToken/claim entirely (no null sent)", async () => {
    const fetchImpl = makeFetch(okBody());
    const tokenRef = createTokenRef();
    const ctrl = createProtectionController({ lessonId: "L1", tokenRef, fetchImpl });

    // onVisible fires a "renew" beat, but onPlay was never called — no token exists.
    ctrl.onVisible();
    await flushMicrotasks();

    const body = parseBody(fetchImpl.mock.calls[0]);
    expect(body).not.toHaveProperty("playbackToken");
    expect(body).not.toHaveProperty("claim");

    ctrl.stop();
  });

  it("a claim that races an in-flight beat is NOT dropped — it fires once that beat completes (self-kick regression)", async () => {
    // Repro of the two-device bug: the mount accessCheck() beat is still in
    // flight when the `play` event fires. onPlay() advances currentToken but the
    // `beating` guard drops its claim beat; every later renew then sends a token
    // the server never claimed a lease for → the freshly-played device kicks
    // itself (taken_over). The deferred claim must reach the server instead.
    const okResponse = {
      status: 200,
      json: () => Promise.resolve(okBody()),
    } as unknown as Response;
    let releaseAccess: () => void = () => {};
    const accessInFlight = new Promise<Response>((resolve) => {
      releaseAccess = () => resolve(okResponse);
    });
    const fetchImpl = vi
      .fn()
      .mockReturnValueOnce(accessInFlight) // mount accessCheck: stays pending
      .mockResolvedValue(okResponse); // later beats resolve immediately
    const tokenRef = createTokenRef();
    const genToken = vi.fn(() => "claim-token");
    const ctrl = createProtectionController({
      lessonId: "L1",
      tokenRef,
      fetchImpl: fetchImpl as unknown as FetchFn,
      genToken,
    });

    // Mount access-check beat starts and stays in flight (beating = true).
    void ctrl.accessCheck();
    await flushMicrotasks();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // play fires WHILE accessCheck is in flight → claim is deferred, not sent.
    ctrl.onPlay();
    await flushMicrotasks();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // accessCheck resolves → the deferred claim must now fire.
    releaseAccess();
    await flushMicrotasks();

    expect(fetchImpl.mock.calls.length).toBeGreaterThanOrEqual(2);
    const claimBody = parseBody(fetchImpl.mock.calls[1]);
    expect(claimBody.playbackToken).toBe("claim-token");
    expect(claimBody.claim).toBe(true);

    ctrl.stop();
  });
});
