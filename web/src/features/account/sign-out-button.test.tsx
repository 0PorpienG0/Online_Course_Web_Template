// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// T8 — RTL coverage for the standalone sign-out affordance on /account,
// written first (TDD red). Mirrors the mocking idiom in
// app-sidebar.test.tsx: mock next/navigation's useRouter (for refresh) and
// @/features/auth/client's signOut so the button doesn't need a real
// better-auth round-trip.

const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRouterRefresh }),
}));

const mockSignOut = vi.fn();

vi.mock("@/features/auth/client", () => ({
  signOut: () => mockSignOut(),
}));

import { SignOutButton } from "./sign-out-button";

// The Thai label /account renders. Matched exactly rather than by a loose
// /sign out/i regex: the point of the assertion is that the button is
// findable BY ITS ACCESSIBLE NAME in the language the page ships in.
const SIGN_OUT_LABEL = "ออกจากระบบ";

describe("SignOutButton", () => {
  it("renders a sign-out button labelled in Thai", () => {
    render(<SignOutButton />);

    expect(screen.getByRole("button", { name: SIGN_OUT_LABEL })).toBeInTheDocument();
  });

  it("calls signOut then router.refresh on click", async () => {
    render(<SignOutButton />);

    fireEvent.click(screen.getByRole("button", { name: SIGN_OUT_LABEL }));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalled();
      expect(mockRouterRefresh).toHaveBeenCalled();
    });
  });

  it("re-enables the button if signOut rejects", async () => {
    mockSignOut.mockRejectedValueOnce(new Error("network failure"));
    render(<SignOutButton />);

    const button = screen.getByRole("button", { name: SIGN_OUT_LABEL });
    fireEvent.click(button);

    await waitFor(() => {
      expect(button).not.toBeDisabled();
    });
  });
});
