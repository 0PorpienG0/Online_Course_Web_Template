// @vitest-environment jsdom
//
// F5 — AuthForm is sign-in only (public self-signup removed for this closed
// app; accounts are admin-provisioned via auth.api.createUser). Mocks mirror
// sign-out-button.test.tsx / account-footer.test.tsx: next/navigation's
// useRouter (unused in the signed-out branch, but the component calls it
// unconditionally) and @/features/auth/client's signIn/signUp/signOut/
// useSession so no real better-auth round-trip happens. `signUp` stays in the
// mock object purely so tests can assert it is never called.
//
// Thai restyle — this is the app's Thai beachhead (the sidebar redesign found
// the app shipped zero Thai copy). All three states (sign-in form,
// already-signed-in card, inline error) are now Thai-first, so the assertions
// below target Thai labels/copy instead of the old English placeholders.
// `useSession` is mocked as a controllable function (not a fixed return) so
// the same suite can render both the signed-out form and the signed-in card.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const mockRouterPush = vi.fn();
const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush, refresh: mockRouterRefresh }),
}));

const mockSignInEmail = vi.fn();
const mockSignUpEmail = vi.fn();
const mockSignOut = vi.fn();
const mockUseSession = vi.fn();

vi.mock("@/features/auth/client", () => ({
  signIn: { email: (...args: unknown[]) => mockSignInEmail(...args) },
  signUp: { email: (...args: unknown[]) => mockSignUpEmail(...args) },
  signOut: (...args: unknown[]) => mockSignOut(...args),
  useSession: () => mockUseSession(),
}));

import { AuthForm } from "./auth-form";

const SIGNED_OUT = { data: null, isPending: false, refetch: vi.fn() };

beforeEach(() => {
  mockSignInEmail.mockReset().mockResolvedValue({ error: null });
  mockSignUpEmail.mockReset().mockResolvedValue({ error: null });
  mockSignOut.mockReset();
  mockUseSession.mockReset().mockReturnValue(SIGNED_OUT);
  mockRouterPush.mockClear();
  mockRouterRefresh.mockClear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AuthForm — sign-in form (Thai)", () => {
  it("renders sign-in only: no sign-up toggle, no Name field", () => {
    render(<AuthForm />);

    expect(
      screen.queryByRole("button", { name: /^เข้าสู่ระบบ$/ }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("ชื่อ")).not.toBeInTheDocument();
  });

  it("submitting email+password calls signIn.email and never signUp.email", async () => {
    render(<AuthForm />);

    fireEvent.change(screen.getByLabelText("อีเมล"), {
      target: { value: "student@example.com" },
    });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), {
      target: { value: "hunter22" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^เข้าสู่ระบบ$/ }));

    await waitFor(() => expect(mockSignInEmail).toHaveBeenCalledTimes(1));
    expect(mockSignInEmail).toHaveBeenCalledWith({
      email: "student@example.com",
      password: "hunter22",
    });
    expect(mockSignUpEmail).not.toHaveBeenCalled();
  });

  it("disables the submit button while busy", async () => {
    let resolveSignIn!: (value: { error: null }) => void;
    mockSignInEmail.mockReturnValue(
      new Promise((resolve) => {
        resolveSignIn = resolve;
      }),
    );

    render(<AuthForm />);

    fireEvent.change(screen.getByLabelText("อีเมล"), {
      target: { value: "student@example.com" },
    });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), {
      target: { value: "hunter22hunter22" },
    });

    const submit = screen.getByRole("button", { name: /^เข้าสู่ระบบ$/ });
    fireEvent.click(submit);

    await waitFor(() => expect(submit).toBeDisabled());
    expect(screen.getByText("กำลังเข้าสู่ระบบ…")).toBeInTheDocument();

    // Release the pending sign-in so the test doesn't leak a dangling
    // promise/timer into the next test.
    resolveSignIn({ error: null });
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalledWith("/"));
  });

  it("maps an invalid-credentials error to calm Thai copy, not the raw English server message", async () => {
    mockSignInEmail.mockResolvedValue({
      error: {
        code: "INVALID_EMAIL_OR_PASSWORD",
        message: "Invalid email or password",
        statusText: "Unauthorized",
      },
    });

    render(<AuthForm />);

    fireEvent.change(screen.getByLabelText("อีเมล"), {
      target: { value: "student@example.com" },
    });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), {
      target: { value: "wrongpassword" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^เข้าสู่ระบบ$/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    expect(screen.queryByText(/Invalid email or password/i)).not.toBeInTheDocument();
  });

  it("maps an unknown/unexpected error to the generic Thai fallback, never raw English", async () => {
    mockSignInEmail.mockResolvedValue({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Something went wrong on the server",
        statusText: "Internal Server Error",
      },
    });

    render(<AuthForm />);

    fireEvent.change(screen.getByLabelText("อีเมล"), {
      target: { value: "student@example.com" },
    });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), {
      target: { value: "hunter22hunter22" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^เข้าสู่ระบบ$/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง");
    expect(screen.queryByText(/Something went wrong/i)).not.toBeInTheDocument();
  });
});

describe("AuthForm — already-signed-in card (Thai)", () => {
  const SIGNED_IN_REFETCH = vi.fn();

  beforeEach(() => {
    SIGNED_IN_REFETCH.mockClear();
    mockUseSession.mockReturnValue({
      data: { user: { name: "Ada Lovelace", email: "ada@example.com" } },
      isPending: false,
      refetch: SIGNED_IN_REFETCH,
    });
  });

  it("renders the Thai signed-in heading and identity line", () => {
    render(<AuthForm />);

    expect(screen.getByText("คุณเข้าสู่ระบบอยู่แล้ว")).toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByText(/ada@example.com/)).toBeInTheDocument();
  });

  it("Continue pushes \"/\"", () => {
    render(<AuthForm />);

    fireEvent.click(screen.getByRole("button", { name: "ไปหน้าหลัก" }));

    expect(mockRouterPush).toHaveBeenCalledWith("/");
  });

  it("sign-out calls signOut and refetches the session", async () => {
    render(<AuthForm />);

    fireEvent.click(screen.getByRole("button", { name: "ออกจากระบบ" }));

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    expect(SIGNED_IN_REFETCH).toHaveBeenCalledTimes(1);
  });
});
