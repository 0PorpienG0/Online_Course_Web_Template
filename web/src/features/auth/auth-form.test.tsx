// @vitest-environment jsdom
//
// L6 — AuthForm sign-up Name field is missing autoComplete, which trips up
// browser/password-manager autofill. Mocks mirror sign-out-button.test.tsx /
// nav-auth.test.tsx: next/navigation's useRouter (unused branch here, but the
// component calls it unconditionally) and @/features/auth/client's
// signIn/signUp/signOut/useSession so no real better-auth round-trip happens.
// useSession returns a signed-out session so the sign-in/sign-up form (not the
// "you're signed in" card) renders.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const mockRouterPush = vi.fn();
const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush, refresh: mockRouterRefresh }),
}));

vi.mock("@/features/auth/client", () => ({
  signIn: { email: vi.fn() },
  signUp: { email: vi.fn() },
  signOut: vi.fn(),
  useSession: () => ({ data: null, isPending: false, refetch: vi.fn() }),
}));

import { AuthForm } from "./auth-form";

afterEach(() => {
  cleanup();
});

describe("AuthForm — sign-up Name field autoComplete (L6)", () => {
  it("sets autoComplete='name' on the Name input in sign-up mode", () => {
    render(<AuthForm />);

    // Switch to sign-up mode, which reveals the Name field.
    fireEvent.click(screen.getByRole("button", { name: /^sign up$/i }));

    const nameInput = screen.getByPlaceholderText("Name");
    expect(nameInput).toHaveAttribute("autocomplete", "name");
  });
});
