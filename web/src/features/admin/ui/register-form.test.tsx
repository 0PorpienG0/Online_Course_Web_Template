// @vitest-environment jsdom
//
// T5 — RegisterForm admin UI. registerStudentAction is mocked; these tests pin
// the surface: name+email fields render, submit calls the action with the
// trimmed field values, a success result shows the temp password (once) with
// a working copy button, a refusal shows the mapped error copy, and the
// submit button is disabled while either field is empty.
//
// ST-4 (D1 + D2 + D7): also pins the wired-up success block — invite text
// (buildInviteText, copy-able), Regenerate password (resetStudentPasswordAction
// swaps the displayed password in place), and inline enroll
// (enrollStudentsAction against the passed-in `courses` list).
//
// Redesign: assertions now go through ADMIN_COPY (the frozen Thai glossary)
// instead of hardcoded English strings, so the test and the component can't
// silently drift apart. buildInviteText itself is unchanged/out of scope for
// this redesign (no Thai template was supplied for it), so the invite-text
// assertions still match its English output.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/admin/register", () => ({
  registerStudentAction: vi.fn(),
}));
vi.mock("@/features/admin/reset-password", () => ({
  resetStudentPasswordAction: vi.fn(),
}));
vi.mock("@/features/admin/enroll", () => ({
  enrollStudentsAction: vi.fn(),
}));

import { registerStudentAction } from "@/features/admin/register";
import { resetStudentPasswordAction } from "@/features/admin/reset-password";
import { enrollStudentsAction } from "@/features/admin/enroll";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { authzReasonCopy } from "./authz-reason-copy";
import { RegisterForm } from "./register-form";

const mockRegister = vi.mocked(registerStudentAction);
const mockReset = vi.mocked(resetStudentPasswordAction);
const mockEnroll = vi.mocked(enrollStudentsAction);

const COPY = ADMIN_COPY.pages.register;
const COMMON = ADMIN_COPY.common;
const COURSE_LABEL = ADMIN_COPY.pages.enroll.courseLabel;

const COURSES = [
  { id: "c1", title: "Web Bootcamp" },
  { id: "c2", title: "Data Science 101" },
];

beforeEach(() => {
  mockRegister.mockReset();
  mockReset.mockReset();
  mockEnroll.mockReset();
});

afterEach(() => {
  cleanup();
});

function fillForm(name: string, email: string) {
  fireEvent.change(screen.getByLabelText(COPY.nameLabel), {
    target: { value: name },
  });
  fireEvent.change(screen.getByLabelText(COPY.emailLabel), {
    target: { value: email },
  });
}

async function registerAlice() {
  mockRegister.mockResolvedValue({
    ok: true,
    userId: "u1",
    tempPassword: "Temp-Pass-1234",
  });
  fillForm("Alice", "alice@example.com");
  fireEvent.click(screen.getByRole("button", { name: COPY.submitLabel }));
  await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
}

describe("RegisterForm", () => {
  it("renders the name and email fields", () => {
    render(<RegisterForm courses={[]} />);
    expect(screen.getByLabelText(COPY.nameLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(COPY.emailLabel)).toBeInTheDocument();
  });

  it("submits with the entered name and email", async () => {
    mockRegister.mockResolvedValue({
      ok: true,
      userId: "u1",
      tempPassword: "Temp-Pass-1234",
    });
    render(<RegisterForm courses={[]} />);

    fillForm("Alice", "alice@example.com");
    fireEvent.click(screen.getByRole("button", { name: COPY.submitLabel }));

    await waitFor(() => expect(mockRegister).toHaveBeenCalled());
    expect(mockRegister).toHaveBeenCalledWith({
      name: "Alice",
      email: "alice@example.com",
    });
  });

  it("shows the temp password once on success, with a working copy button", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn() } });
    render(<RegisterForm courses={[]} />);

    await registerAlice();
    expect(screen.getByText("Temp-Pass-1234")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: COMMON.copyPasswordAria }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("Temp-Pass-1234");
  });

  it("shows the error copy when the action refuses", async () => {
    mockRegister.mockResolvedValue({ ok: false, reason: "email_in_use" });
    render(<RegisterForm courses={[]} />);

    fillForm("Alice", "alice@example.com");
    fireEvent.click(screen.getByRole("button", { name: COPY.submitLabel }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(COPY.reasons.email_in_use);
  });

  it("disables the submit button when name or email is empty", () => {
    render(<RegisterForm courses={[]} />);
    const submit = screen.getByRole("button", { name: COPY.submitLabel });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(COPY.nameLabel), {
      target: { value: "Alice" },
    });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(COPY.emailLabel), {
      target: { value: "alice@example.com" },
    });
    expect(submit).not.toBeDisabled();
  });

  it("shows an invite message containing the email and temp password after success", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn() } });
    render(<RegisterForm courses={[]} />);

    await registerAlice();

    const invite = screen.getByText(/sign in at/i);
    expect(invite.textContent).toContain("alice@example.com");
    expect(invite.textContent).toContain("Temp-Pass-1234");
  });

  it("copies the invite text via the Copy invite button", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn() } });
    render(<RegisterForm courses={[]} />);

    await registerAlice();

    fireEvent.click(screen.getByRole("button", { name: COMMON.copyInviteLabel }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        expect.stringContaining("Temp-Pass-1234"),
      ),
    );
  });

  it("regenerates the password and updates the displayed value", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn() } });
    mockReset.mockResolvedValue({ ok: true, tempPassword: "New-Pass-9999" });
    render(<RegisterForm courses={[]} />);

    await registerAlice();
    expect(screen.getByText("Temp-Pass-1234")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: COMMON.resetPasswordLabel }));

    await waitFor(() => expect(mockReset).toHaveBeenCalledWith({ targetUserId: "u1" }));
    await waitFor(() => expect(screen.getByText("New-Pass-9999")).toBeInTheDocument());
    expect(screen.queryByText("Temp-Pass-1234")).not.toBeInTheDocument();
  });

  it("shows the mapped error when regenerate is refused", async () => {
    mockReset.mockResolvedValue({ ok: false, reason: "admin_only" });
    render(<RegisterForm courses={[]} />);

    await registerAlice();
    fireEvent.click(screen.getByRole("button", { name: COMMON.resetPasswordLabel }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(authzReasonCopy.admin_only);
  });

  it("enrolls the new student into a selected course", async () => {
    mockEnroll.mockResolvedValue({
      ok: true,
      enrolled: ["u1"],
      alreadyEnrolled: [],
      failed: [],
    });
    render(<RegisterForm courses={COURSES} />);

    await registerAlice();

    fireEvent.change(screen.getByLabelText(COURSE_LABEL), {
      target: { value: "c2" },
    });
    fireEvent.click(screen.getByRole("button", { name: COMMON.enrollButton }));

    await waitFor(() =>
      expect(mockEnroll).toHaveBeenCalledWith({
        courseId: "c2",
        studentUserIds: ["u1"],
      }),
    );
    await waitFor(() =>
      expect(screen.getByText(COMMON.enrolledMessage)).toBeInTheDocument(),
    );
  });

  it("shows a hint instead of a course picker when no courses are available", async () => {
    render(<RegisterForm courses={[]} />);
    await registerAlice();

    expect(screen.getByText(COMMON.noCoursesToEnroll)).toBeInTheDocument();
    expect(screen.queryByLabelText(COURSE_LABEL)).not.toBeInTheDocument();
  });
});
