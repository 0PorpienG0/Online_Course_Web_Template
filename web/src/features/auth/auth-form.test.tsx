// @vitest-environment jsdom
//
// F5 — AuthForm is sign-in only now (public self-signup removed for this
// closed app; accounts are admin-provisioned via auth.api.createUser). Mocks
// mirror sign-out-button.test.tsx / nav-auth.test.tsx: next/navigation's
// useRouter (unused branch here, but the component calls it unconditionally)
// and @/features/auth/client's signIn/signUp/signOut/useSession so no real
// better-auth round-trip happens. `signUp` stays in the mock object purely so
// tests can assert it is never called. useSession returns a signed-out
// session so the sign-in form (not the "you're signed in" card) renders.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const mockRouterPush = vi.fn();
const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush, refresh: mockRouterRefresh }),
}));

vi.mock("@/features/auth/client", () => ({
  signIn: { email: vi.fn().mockResolvedValue({ error: null }) },
  signUp: { email: vi.fn().mockResolvedValue({ error: null }) },
  signOut: vi.fn(),
  useSession: () => ({ data: null, isPending: false, refetch: vi.fn() }),
}));

import { AuthForm } from "./auth-form";
import { signIn, signUp } from "@/features/auth/client";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AuthForm — sign-in only (F5)", () => {
  it("renders sign-in only: no sign-up toggle, no Name field", () => {
    render(<AuthForm />);

    expect(
      screen.queryByRole("button", { name: /^sign up$/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Name")).not.toBeInTheDocument();
  });

  it("submitting email+password calls signIn.email and never signUp.email", async () => {
    render(<AuthForm />);

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "student@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password (min 8 chars)"), {
      target: { value: "hunter22" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(signIn.email).toHaveBeenCalledTimes(1);
    expect(signIn.email).toHaveBeenCalledWith({
      email: "student@example.com",
      password: "hunter22",
    });
    expect(signUp.email).not.toHaveBeenCalled();
  });
});
