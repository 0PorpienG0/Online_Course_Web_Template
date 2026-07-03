import { beforeEach, describe, expect, it, vi } from "vitest";

// requireSession wraps sessionGuard (the cookie-based Better Auth lookup) and
// redirects unauthenticated requests to /login. We mock at sessionGuard's own
// dependencies (`./auth` + `next/headers`) rather than mocking sessionGuard
// itself, so this test exercises requireSession's real narrowing/redirect
// behavior end to end.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

const redirectMock = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

const getSessionMock = vi.fn();
vi.mock("./auth", () => ({
  auth: { api: { getSession: getSessionMock } },
}));

// `requireSession` is wrapped in React's `cache()`, which memoizes per
// request — there is no request boundary between test cases in Vitest, so we
// reset modules and re-import between cases to keep tests independent instead
// of one case's memoized result leaking into the next.
beforeEach(() => {
  vi.resetModules();
  redirectMock.mockClear();
  getSessionMock.mockReset();
});

describe("requireSession", () => {
  it("resolves to the narrowed { user, session } when a session exists", async () => {
    const session = { id: "sess-1", userId: "user-1" };
    const user = { id: "user-1", email: "ada@example.com" };
    getSessionMock.mockResolvedValue({ session, user });

    const { requireSession } = await import("./session-guard.server");
    const result = await requireSession();

    expect(result).toEqual({ user, session });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("redirects to /login (no returnTo) when there is no session", async () => {
    getSessionMock.mockResolvedValue(null);

    const { requireSession } = await import("./session-guard.server");

    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
    expect(redirectMock).toHaveBeenCalledWith("/login");
    expect(redirectMock).toHaveBeenCalledTimes(1);
  });
});
