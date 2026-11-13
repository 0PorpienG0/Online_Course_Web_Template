// T2 — watch-session.ts tests. Plain-logic module (mint() does a fetch,
// attach() wires the ProtectionController) — no DOM needed, so this runs in
// the default `node` vitest environment (see web/vitest.config.ts) with
// global.fetch mocked, mirroring the mocking idiom in player-core.test.tsx
// and controller.test.ts.

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { TokenRef } from "@/features/video-protect/token-ref";
import type { SessionAttachContext } from "./playback-session";

const mockControllerDetach = vi.fn();
const mockControllerAttach = vi.fn(() => mockControllerDetach);
const mockControllerStop = vi.fn();
const mockControllerAccessCheck = vi.fn(() => Promise.resolve());
const mockCreateProtectionController = vi.fn(
  (deps: { onStatusChange?: (s: string) => void }) => {
    lastOnStatusChange = deps.onStatusChange;
    return {
      attach: mockControllerAttach,
      stop: mockControllerStop,
      accessCheck: mockControllerAccessCheck,
      beatNow: vi.fn(),
      onPlay: vi.fn(),
      onPause: vi.fn(),
      onVisible: vi.fn(),
      getStatus: vi.fn(() => "idle"),
    };
  },
);
let lastOnStatusChange: ((s: string) => void) | undefined;

vi.mock("@/features/video-protect/controller", () => ({
  createProtectionController: (deps: { onStatusChange?: (s: string) => void }) =>
    mockCreateProtectionController(deps),
}));

import { createWatchSession, BOOTSTRAP_MESSAGES } from "./watch-session";
import { WATCH_COPY } from "./watch-copy";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  mockControllerAttach.mockClear();
  mockControllerDetach.mockClear();
  mockControllerStop.mockClear();
  mockControllerAccessCheck.mockClear();
  mockCreateProtectionController.mockClear();
  lastOnStatusChange = undefined;
});

describe("createWatchSession().mint", () => {
  it("returns ok with token/expires/hlsUrl/thumb fields on 200", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        jsonResponse(200, {
          token: "tok-123",
          expires: 9999999999,
          hlsUrl: "https://cdn.example.com/video.m3u8",
          thumbToken: "thumb-tok",
          thumbExpires: 8888888888,
        }),
      ),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/video-protect/mint",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId: "lesson-1" }),
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: {
        token: "tok-123",
        expires: 9999999999,
        hlsUrl: "https://cdn.example.com/video.m3u8",
        thumbToken: "thumb-tok",
        thumbExpires: 8888888888,
      },
    });
  });

  it("omits thumb fields when the server doesn't send them", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        jsonResponse(200, {
          token: "tok-123",
          expires: 9999999999,
          hlsUrl: "https://cdn.example.com/video.m3u8",
        }),
      ),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.thumbToken).toBeUndefined();
      expect(result.value.thumbExpires).toBeUndefined();
    }
  });

  it("F12: maps a network failure (fetch throws) to the misconfigured message + reason", async () => {
    global.fetch = vi.fn(() => Promise.reject(new Error("network down"))) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result).toEqual({
      ok: false,
      message: BOOTSTRAP_MESSAGES.misconfigured,
      reason: "misconfigured",
    });
  });

  it("F12: maps 401 to the logged-out message + reason", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(jsonResponse(401, {})),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result).toEqual({
      ok: false,
      message: BOOTSTRAP_MESSAGES.loggedout,
      reason: "loggedout",
    });
  });

  it.each([
    ["capped", BOOTSTRAP_MESSAGES.capped],
    ["expired", BOOTSTRAP_MESSAGES.expired],
    ["none", BOOTSTRAP_MESSAGES.none],
  ] as const)("F12: maps 403 reason=%s to its message + reason", async (reason, expectedMessage) => {
    global.fetch = vi.fn(() =>
      Promise.resolve(jsonResponse(403, { reason })),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result).toEqual({ ok: false, message: expectedMessage, reason });
  });

  it("F12: maps an unrecognized 403 reason to the misconfigured message + reason", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(jsonResponse(403, { reason: "something-unknown" })),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result).toEqual({
      ok: false,
      message: BOOTSTRAP_MESSAGES.misconfigured,
      reason: "misconfigured",
    });
  });

  it("F12: maps an unparseable 403 body to the misconfigured message + reason", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(new Response("not json", { status: 403 })),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result).toEqual({
      ok: false,
      message: BOOTSTRAP_MESSAGES.misconfigured,
      reason: "misconfigured",
    });
  });

  it("F12: maps any other error status (e.g. 500) to the generic misconfigured message + reason", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(jsonResponse(500, {})),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result).toEqual({
      ok: false,
      message: BOOTSTRAP_MESSAGES.misconfigured,
      reason: "misconfigured",
    });
  });

  it("F12: maps an unparseable 200 body to the misconfigured message + reason", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(new Response("not json", { status: 200 })),
    ) as unknown as typeof fetch;

    const session = createWatchSession();
    const result = await session.mint("lesson-1");

    expect(result).toEqual({
      ok: false,
      message: BOOTSTRAP_MESSAGES.misconfigured,
      reason: "misconfigured",
    });
  });
});

describe("createWatchSession().attach", () => {
  function makeCtx(overrides?: Partial<SessionAttachContext>): SessionAttachContext {
    const tokenRef: TokenRef = { current: null };
    return {
      lessonId: "lesson-1",
      video: {} as HTMLVideoElement,
      tokenRef,
      setStatus: vi.fn(),
      setFailMessage: vi.fn(),
      setRemaining: vi.fn(),
      ...overrides,
    };
  }

  it("creates the protection controller with lessonId/tokenRef/onStatusChange, attaches to the video, and fires one accessCheck", () => {
    const ctx = makeCtx();
    const session = createWatchSession();

    session.attach(ctx);

    expect(mockCreateProtectionController).toHaveBeenCalledWith(
      expect.objectContaining({
        lessonId: "lesson-1",
        tokenRef: ctx.tokenRef,
        onStatusChange: expect.any(Function),
      }),
    );
    expect(mockControllerAttach).toHaveBeenCalledWith(ctx.video);
    expect(mockControllerAccessCheck).toHaveBeenCalledTimes(1);
  });

  it("wires onRemaining to ctx.setRemaining", () => {
    const ctx = makeCtx();
    const session = createWatchSession();

    session.attach(ctx);

    expect(mockCreateProtectionController).toHaveBeenCalledWith(
      expect.objectContaining({ onRemaining: ctx.setRemaining }),
    );
  });

  it("wires onStatusChange to ctx.setStatus", () => {
    const ctx = makeCtx();
    const session = createWatchSession();

    session.attach(ctx);
    lastOnStatusChange?.("reconnecting");

    expect(ctx.setStatus).toHaveBeenCalledWith("reconnecting");
  });

  it("teardown detaches the controller and stops it", () => {
    const ctx = makeCtx();
    const session = createWatchSession();

    const teardown = session.attach(ctx);
    expect(mockControllerDetach).not.toHaveBeenCalled();
    expect(mockControllerStop).not.toHaveBeenCalled();

    teardown();

    expect(mockControllerDetach).toHaveBeenCalledTimes(1);
    expect(mockControllerStop).toHaveBeenCalledTimes(1);
  });
});

describe("BOOTSTRAP_MESSAGES", () => {
  // Guards against a future edit silently changing user-facing copy: these
  // are the exact strings the terminal overlay renders.
  it("has the expected byte-identical strings", () => {
    expect(BOOTSTRAP_MESSAGES).toEqual({
      misconfigured: WATCH_COPY.bootstrap.misconfigured,
      capped: WATCH_COPY.bootstrap.capped,
      expired: WATCH_COPY.bootstrap.expired,
      none: WATCH_COPY.bootstrap.none,
      loggedout: WATCH_COPY.bootstrap.loggedout,
      unsupported: WATCH_COPY.bootstrap.unsupported,
    });
  });
});
