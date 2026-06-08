import { describe, it, expect } from "vitest";
import {
  validateSession,
  type SessionRow,
  type SessionStore,
} from "./session-guard";

// B3/B4 (★★★) — sessionGuard. Validates the session row backing a request and
// returns 401 when it is missing (revoked = the row was deleted by a newer
// login, see single-session), expired, or absent. The player route and the
// heartbeat endpoint both gate on this. Pure decision logic over an injected
// store so it tests offline; the Next request wrapper supplies the real token +
// a Prisma-backed store.
function fakeStore(rows: SessionRow[]): SessionStore {
  const byToken = new Map(rows.map((r) => [r.token, r]));
  return {
    findByToken: async (token) => byToken.get(token) ?? null,
  };
}

const now = new Date("2026-06-05T12:00:00.000Z");
const future = new Date("2026-06-05T13:00:00.000Z");
const past = new Date("2026-06-05T11:00:00.000Z");

const validRow: SessionRow = {
  id: "sess-1",
  userId: "user-1",
  token: "live-token",
  expiresAt: future,
};

describe("validateSession", () => {
  it("returns 401 when no token is presented", async () => {
    const store = fakeStore([validRow]);
    expect(await validateSession(store, null, now)).toEqual({
      ok: false,
      status: 401,
    });
    expect(await validateSession(store, undefined, now)).toEqual({
      ok: false,
      status: 401,
    });
    expect(await validateSession(store, "", now)).toEqual({
      ok: false,
      status: 401,
    });
  });

  it("returns 401 when the session row is gone (revoked by a newer login)", async () => {
    const store = fakeStore([validRow]);
    expect(await validateSession(store, "revoked-token", now)).toEqual({
      ok: false,
      status: 401,
    });
  });

  it("returns 401 when the session row has expired", async () => {
    const store = fakeStore([{ ...validRow, expiresAt: past }]);
    expect(await validateSession(store, "live-token", now)).toEqual({
      ok: false,
      status: 401,
    });
  });

  it("returns 401 at the exact expiry boundary (expiresAt == now)", async () => {
    const store = fakeStore([{ ...validRow, expiresAt: now }]);
    expect(await validateSession(store, "live-token", now)).toEqual({
      ok: false,
      status: 401,
    });
  });

  it("returns ok with the session for a present, unexpired row", async () => {
    const store = fakeStore([validRow]);
    expect(await validateSession(store, "live-token", now)).toEqual({
      ok: true,
      session: validRow,
    });
  });
});
