import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

// getViewerRole centralizes the roleStore.getUserRole(user.id) +
// resolveAdminAccess pair that was previously re-derived independently in
// every RSC render-path file (the (app) layout, the admin layout, the admin
// page), each hitting Prisma once — 3x per /admin request. Wrapping the fetch
// in React's cache() (mirroring requireSession in
// src/features/auth/session-guard.server.ts) means a layout and the page it
// renders share ONE role lookup per request.
//
// `cache()` memoizes per request; there is no request boundary between test
// cases in Vitest, so we reset modules and re-import between cases to keep
// tests independent, same idiom as session-guard.server.test.ts.
vi.mock("server-only", () => ({}));

const getUserRoleMock = vi.fn();
vi.mock("./stores", () => ({
  roleStore: { getUserRole: getUserRoleMock },
}));

beforeEach(() => {
  vi.resetModules();
  getUserRoleMock.mockReset();
});

describe("getViewerRole", () => {
  it("returns whatever the underlying roleStore.getUserRole resolves to", async () => {
    getUserRoleMock.mockResolvedValueOnce("teacher");

    const { getViewerRole } = await import("./viewer-role.server");
    const role = await getViewerRole("user-1");

    expect(role).toBe("teacher");
    expect(getUserRoleMock).toHaveBeenCalledWith("user-1");
  });

  it("returns null when the store returns null", async () => {
    getUserRoleMock.mockResolvedValueOnce(null);

    const { getViewerRole } = await import("./viewer-role.server");
    const role = await getViewerRole("ghost");

    expect(role).toBeNull();
  });

  it("two calls with the same userId resolve to the same result", async () => {
    getUserRoleMock.mockResolvedValue("admin");

    const { getViewerRole } = await import("./viewer-role.server");
    const first = await getViewerRole("user-1");
    const second = await getViewerRole("user-1");

    expect(first).toBe("admin");
    expect(second).toBe("admin");
  });

  // React's cache() only dedupes within a real per-request cache scope (an
  // actual render, or a Node `AsyncLocalStorage`-backed request boundary) —
  // a plain Vitest unit test has neither, so calling getViewerRole twice
  // above does NOT observably dedupe the underlying store call the way it
  // would inside Next's RSC render. To still pin the seam's defining
  // property, assert directly on the source that the export is literally
  // wrapped in `cache(...)` (mirrors the pattern already used for
  // `requireSession` in session-guard.server.ts).
  it("getViewerRole is wrapped in React's cache()", () => {
    const filePath = fileURLToPath(new URL("./viewer-role.server.ts", import.meta.url));
    const source = readFileSync(filePath, "utf-8");

    expect(source).toMatch(/import\s*\{[^}]*\bcache\b[^}]*\}\s*from\s*["']react["']/);
    expect(source).toMatch(/export const getViewerRole = cache\(/);
  });
});

describe("resolveIsStaff", () => {
  it.each([
    ["admin", true],
    ["teacher", true],
    ["student", false],
    [null, false],
  ] as const)("role %s -> isStaff %s", async (role, expected) => {
    getUserRoleMock.mockResolvedValueOnce(role);

    const { resolveIsStaff } = await import("./viewer-role.server");
    const isStaff = await resolveIsStaff("user-1");

    expect(isStaff).toBe(expected);
  });
});
