// @vitest-environment jsdom
//
// T9 — ChangePasswordForm. changePassword (the Better Auth react client method)
// is mocked; these tests pin the surface: current/new/confirm fields render, a
// happy-path submit calls changePassword with revokeOtherSessions: false and
// shows a success status, a client-side new/confirm mismatch blocks the call
// and shows an alert, an API error shows the mapped alert, and submit is
// disabled while any field is empty.
//
// D5 — a new===current guard blocks the submit client-side (a temp password
// forced-changed to itself would defeat ST-1's whole point), and an optional
// redirectTo prop sends the user on after a successful change (used by the
// forced /must-change-password route instead of the inline "Password
// changed" status).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/auth/client", () => ({
  changePassword: vi.fn(),
}));

const mockPush = vi.fn();
const mockRefresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
}));

import { changePassword } from "@/features/auth/client";
import { ChangePasswordForm } from "./change-password-form";

const mockChangePassword = vi.mocked(changePassword);

beforeEach(() => {
  mockChangePassword.mockReset();
  mockPush.mockReset();
  mockRefresh.mockReset();
});

afterEach(() => {
  cleanup();
});

function fillForm(current: string, next: string, confirm: string) {
  fireEvent.change(screen.getByLabelText(/current password/i), {
    target: { value: current },
  });
  fireEvent.change(screen.getByLabelText(/^new password$/i), {
    target: { value: next },
  });
  fireEvent.change(screen.getByLabelText(/confirm new password/i), {
    target: { value: confirm },
  });
}

describe("ChangePasswordForm", () => {
  it("renders the current, new, and confirm password fields", () => {
    render(<ChangePasswordForm />);
    expect(screen.getByLabelText(/current password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^new password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm new password/i)).toBeInTheDocument();
  });

  it("submits current + new password with revokeOtherSessions: false and shows success", async () => {
    mockChangePassword.mockResolvedValue({ data: {}, error: null } as never);
    render(<ChangePasswordForm />);

    fillForm("OldPass1", "NewPass1", "NewPass1");
    fireEvent.click(screen.getByRole("button", { name: /change password/i }));

    await waitFor(() => expect(mockChangePassword).toHaveBeenCalled());
    expect(mockChangePassword).toHaveBeenCalledWith({
      currentPassword: "OldPass1",
      newPassword: "NewPass1",
      revokeOtherSessions: false,
    });
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/password changed/i),
    );
  });

  it("shows a mismatch alert and does not call changePassword when new/confirm differ", async () => {
    render(<ChangePasswordForm />);

    fillForm("OldPass1", "NewPass1", "Different1");
    fireEvent.click(screen.getByRole("button", { name: /change password/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/don.t match/i);
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("shows the API error message when changePassword refuses", async () => {
    mockChangePassword.mockResolvedValue({
      data: null,
      error: { message: "Invalid password" },
    } as never);
    render(<ChangePasswordForm />);

    fillForm("WrongPass1", "NewPass1", "NewPass1");
    fireEvent.click(screen.getByRole("button", { name: /change password/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/invalid password/i);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows a guard alert and does not call changePassword when new === current", async () => {
    render(<ChangePasswordForm />);

    fillForm("SamePass1", "SamePass1", "SamePass1");
    fireEvent.click(screen.getByRole("button", { name: /change password/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/different from your current password/i);
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("redirects via router.push(redirectTo) after a successful change when redirectTo is set", async () => {
    mockChangePassword.mockResolvedValue({ data: {}, error: null } as never);
    render(<ChangePasswordForm redirectTo="/" />);

    fillForm("OldPass1", "NewPass1", "NewPass1");
    fireEvent.click(screen.getByRole("button", { name: /change password/i }));

    await waitFor(() => expect(mockChangePassword).toHaveBeenCalled());
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/"));
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("disables submit while any field is empty", () => {
    render(<ChangePasswordForm />);
    const submit = screen.getByRole("button", { name: /change password/i });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/current password/i), {
      target: { value: "OldPass1" },
    });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^new password$/i), {
      target: { value: "NewPass1" },
    });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: "NewPass1" },
    });
    expect(submit).not.toBeDisabled();
  });
});
