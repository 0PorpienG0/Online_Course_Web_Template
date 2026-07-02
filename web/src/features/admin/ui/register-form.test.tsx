// @vitest-environment jsdom
//
// T5 — RegisterForm admin UI. registerStudentAction is mocked; these tests pin
// the surface: name+email fields render, submit calls the action with the
// trimmed field values, a success result shows the temp password (once) with
// a working copy button, a refusal shows the mapped error copy, and the
// submit button is disabled while either field is empty.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/admin/register", () => ({
  registerStudentAction: vi.fn(),
}));

import { registerStudentAction } from "@/features/admin/register";
import { RegisterForm } from "./register-form";

const mockRegister = vi.mocked(registerStudentAction);

beforeEach(() => {
  mockRegister.mockReset();
});

afterEach(() => {
  cleanup();
});

function fillForm(name: string, email: string) {
  fireEvent.change(screen.getByLabelText(/name/i), {
    target: { value: name },
  });
  fireEvent.change(screen.getByLabelText(/email/i), {
    target: { value: email },
  });
}

describe("RegisterForm", () => {
  it("renders the name and email fields", () => {
    render(<RegisterForm />);
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
  });

  it("submits with the entered name and email", async () => {
    mockRegister.mockResolvedValue({
      ok: true,
      userId: "u1",
      tempPassword: "Temp-Pass-1234",
    });
    render(<RegisterForm />);

    fillForm("Alice", "alice@example.com");
    fireEvent.click(screen.getByRole("button", { name: /register/i }));

    await waitFor(() => expect(mockRegister).toHaveBeenCalled());
    expect(mockRegister).toHaveBeenCalledWith({
      name: "Alice",
      email: "alice@example.com",
    });
  });

  it("shows the temp password once on success, with a working copy button", async () => {
    mockRegister.mockResolvedValue({
      ok: true,
      userId: "u1",
      tempPassword: "Temp-Pass-1234",
    });
    Object.assign(navigator, { clipboard: { writeText: vi.fn() } });
    render(<RegisterForm />);

    fillForm("Alice", "alice@example.com");
    fireEvent.click(screen.getByRole("button", { name: /register/i }));

    await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
    expect(screen.getByText("Temp-Pass-1234")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /copy password/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("Temp-Pass-1234");
  });

  it("shows the error copy when the action refuses", async () => {
    mockRegister.mockResolvedValue({ ok: false, reason: "email_in_use" });
    render(<RegisterForm />);

    fillForm("Alice", "alice@example.com");
    fireEvent.click(screen.getByRole("button", { name: /register/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/already registered/i);
  });

  it("disables the submit button when name or email is empty", () => {
    render(<RegisterForm />);
    const submit = screen.getByRole("button", { name: /register/i });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: "Alice" },
    });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "alice@example.com" },
    });
    expect(submit).not.toBeDisabled();
  });
});
