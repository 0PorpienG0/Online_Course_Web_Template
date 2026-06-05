import { describe, it, expect } from "vitest";
import { sessionsToRevoke, type SessionRecord } from "./single-session";

// B2/B4 (★★★) — single active session. On a new login, every prior session row
// for the user is revoked (deleted) so a second device dies within ~1 beat. The
// rule is extracted as a pure function so it is testable without a live DB; the
// Better Auth session-create hook wires it to Prisma.
describe("sessionsToRevoke", () => {
  const rows = (...tokens: string[]): SessionRecord[] =>
    tokens.map((token, i) => ({ id: `s${i}-${token}`, token }));

  it("revokes nothing when only the just-created session exists", () => {
    expect(sessionsToRevoke(rows("keep"), "keep")).toEqual([]);
  });

  it("revokes the single prior session on a new login", () => {
    const sessions = rows("old", "keep");
    expect(sessionsToRevoke(sessions, "keep")).toEqual(["s0-old"]);
  });

  it("revokes every stale session, keeping only the current one", () => {
    const sessions = rows("old1", "keep", "old2", "old3");
    expect(sessionsToRevoke(sessions, "keep")).toEqual([
      "s0-old1",
      "s2-old2",
      "s3-old3",
    ]);
  });

  it("returns nothing for an empty session list", () => {
    expect(sessionsToRevoke([], "keep")).toEqual([]);
  });

  it("revokes all rows when the kept token is absent (defensive)", () => {
    const sessions = rows("a", "b");
    expect(sessionsToRevoke(sessions, "missing")).toEqual(["s0-a", "s1-b"]);
  });
});
