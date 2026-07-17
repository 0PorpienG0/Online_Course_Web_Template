// @vitest-environment jsdom
//
// AdminLayout — the route-guard shell for the whole /admin subtree (Arch-2).
// The guard logic itself (requireSession -> getViewerRole ->
// resolveAdminAccess -> redirect on deny) is frozen and NOT under test here
// beyond confirming the layout wires it correctly; this file exists mainly
// to pin the redesigned wrapper's classes and to cover the two guard
// branches at the layout's call site. Mocking mirrors
// session-guard.server.test.ts (redirect throws to halt execution, like the
// real Next.js redirect()) and preview-as-student.test.tsx
// (beforeEach/afterEach + cleanup()).

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

const requireSessionMock = vi.fn();
vi.mock("@/features/auth/session-guard.server", () => ({
  requireSession: requireSessionMock,
}));

const getViewerRoleMock = vi.fn();
vi.mock("@/features/admin/viewer-role.server", () => ({
  getViewerRole: getViewerRoleMock,
}));

// resolveAdminAccess is left real (pure, no I/O) — this test exercises the
// layout's real wiring into it, not a stand-in.
//
// AdminLayout is imported dynamically (below, inside beforeEach) rather than
// with a static top-level `import`, matching session-guard.server.test.ts:
// a static import is hoisted ahead of the `const ...Mock = vi.fn()`
// declarations above, which throws a TDZ ReferenceError once the mocked
// "./layout" module (and its next/navigation import) evaluates before those
// consts exist.
let AdminLayout: typeof import("./layout").default;

beforeEach(async () => {
  vi.resetModules();
  redirectMock.mockClear();
  requireSessionMock.mockReset();
  getViewerRoleMock.mockReset();
  requireSessionMock.mockResolvedValue({ user: { id: "user-1" } });
  ({ default: AdminLayout } = await import("./layout"));
});

afterEach(() => {
  cleanup();
});

describe("AdminLayout", () => {
  it.each(["student", null] as const)(
    "redirects to /courses and never renders children when the role is %s",
    async (role) => {
      getViewerRoleMock.mockResolvedValue(role);

      await expect(
        AdminLayout({ children: <div>Admin content</div> }),
      ).rejects.toThrow("REDIRECT:/courses");

      expect(redirectMock).toHaveBeenCalledWith("/courses");
      expect(redirectMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["teacher", "admin"] as const)(
    "renders children inside the wrapper when the role is %s",
    async (role) => {
      getViewerRoleMock.mockResolvedValue(role);

      const ui = await AdminLayout({ children: <div>Admin content</div> });
      render(ui);

      expect(screen.getByText("Admin content")).toBeInTheDocument();
      expect(redirectMock).not.toHaveBeenCalled();
    },
  );

  it("wraps children in the DESIGN.md-aligned page shell (max-w-6xl, 4px-scale spacing)", async () => {
    getViewerRoleMock.mockResolvedValue("admin");

    const ui = await AdminLayout({ children: <div>Admin content</div> });
    const { container } = render(ui);

    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    expect(main).toHaveClass(
      "mx-auto",
      "w-full",
      "max-w-6xl",
      "flex-1",
      "px-4",
      "py-12",
      "sm:px-6",
    );
  });
});
