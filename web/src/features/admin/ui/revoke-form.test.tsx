// @vitest-environment jsdom
//
// T7 — RevokeForm admin UI (user-first revoke). All three server actions are
// mocked; these tests pin the surface: search lists candidate users, selecting
// one loads their owner-scoped enrollments, clicking Revoke on a row calls the
// revoke action with { courseId, studentUserId } and removes the row / shows a
// confirmation on success, shows the mapped copy on refusal, and shows a
// "No courses to revoke." message for a user with zero enrollments.
//
// ST-4 (D2 + D7): also pins the "Reset password" section that hangs off the
// selected-student block — resetStudentPasswordAction is mocked alongside the
// existing three.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/admin/search-students", () => ({
  searchStudentsAction: vi.fn(),
}));
vi.mock("@/features/admin/list-enrollments", () => ({
  listEnrollmentsForUserAction: vi.fn(),
}));
vi.mock("@/features/admin/revoke", () => ({
  revokeEnrollmentAction: vi.fn(),
}));
vi.mock("@/features/admin/reset-password", () => ({
  resetStudentPasswordAction: vi.fn(),
}));

import { searchStudentsAction } from "@/features/admin/search-students";
import { listEnrollmentsForUserAction } from "@/features/admin/list-enrollments";
import { revokeEnrollmentAction } from "@/features/admin/revoke";
import { resetStudentPasswordAction } from "@/features/admin/reset-password";
import { RevokeForm } from "./revoke-form";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { authzReasonCopy } from "./authz-reason-copy";

const mockSearch = vi.mocked(searchStudentsAction);
const mockListEnrollments = vi.mocked(listEnrollmentsForUserAction);
const mockRevoke = vi.mocked(revokeEnrollmentAction);
const mockResetPassword = vi.mocked(resetStudentPasswordAction);

const COPY = ADMIN_COPY.pages.revoke;
const COMMON = ADMIN_COPY.common;

const ALICE = { id: "u1", name: "Alice", email: "alice@example.com" };

beforeEach(() => {
  mockSearch.mockReset();
  mockListEnrollments.mockReset();
  mockRevoke.mockReset();
  mockResetPassword.mockReset();
});

afterEach(() => {
  cleanup();
});

// Search for Alice and select her from the results.
async function searchAndSelectAlice() {
  mockSearch.mockResolvedValue([ALICE]);
  fireEvent.change(screen.getByPlaceholderText(COMMON.searchPlaceholder), {
    target: { value: "ali" },
  });
  fireEvent.click(screen.getByRole("button", { name: COMMON.searchButton }));
  await waitFor(() => expect(screen.getByText("Alice")).toBeInTheDocument());
  fireEvent.click(screen.getByText("Alice"));
}

describe("RevokeForm", () => {
  it("searches for a user, selects them, and lists their enrolled courses", async () => {
    mockListEnrollments.mockResolvedValue([
      { courseId: "c1", courseTitle: "Web Bootcamp", expiresAt: null },
    ]);
    render(<RevokeForm />);
    await searchAndSelectAlice();

    expect(mockSearch).toHaveBeenCalledWith("ali");
    await waitFor(() => expect(mockListEnrollments).toHaveBeenCalledWith("u1"));
    await waitFor(() =>
      expect(screen.getByText("Web Bootcamp")).toBeInTheDocument(),
    );
  });

  it("revokes a course and removes the row on success", async () => {
    mockListEnrollments.mockResolvedValue([
      { courseId: "c1", courseTitle: "Web Bootcamp", expiresAt: null },
    ]);
    mockRevoke.mockResolvedValue({ ok: true, removed: 1 });
    render(<RevokeForm />);
    await searchAndSelectAlice();
    await waitFor(() =>
      expect(screen.getByText("Web Bootcamp")).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: COPY.revokeButton }));

    await waitFor(() =>
      expect(mockRevoke).toHaveBeenCalledWith({
        courseId: "c1",
        studentUserId: "u1",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Web Bootcamp")).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      `${COPY.revokedMessagePrefix}Web Bootcamp${COPY.revokedMessageSuffix}`,
    );
  });

  it("shows the mapped error copy when the revoke action refuses", async () => {
    mockListEnrollments.mockResolvedValue([
      { courseId: "c1", courseTitle: "Web Bootcamp", expiresAt: null },
    ]);
    mockRevoke.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<RevokeForm />);
    await searchAndSelectAlice();
    await waitFor(() =>
      expect(screen.getByText("Web Bootcamp")).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: COPY.revokeButton }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(COPY.reasons.not_owner);
  });

  it("shows a 'No courses to revoke.' message for a user with zero enrollments", async () => {
    mockListEnrollments.mockResolvedValue([]);
    render(<RevokeForm />);
    await searchAndSelectAlice();

    await waitFor(() =>
      expect(screen.getByText(COPY.noCoursesToRevoke)).toBeInTheDocument(),
    );
  });

  // M5 — long name/email in a search-result row must truncate instead of
  // overflowing at mobile widths (mirrors lease-list.tsx's min-w-0 + truncate).
  it("wraps a long search-result name/email in a truncating min-w-0 container", async () => {
    const LONG = {
      id: "u2",
      name: "Bartholomew Alexander Christopherson-Montgomery",
      email: "bartholomew.alexander.christopherson.montgomery@extremely-long-domain-example.com",
    };
    mockSearch.mockResolvedValue([LONG]);
    render(<RevokeForm />);

    fireEvent.change(screen.getByPlaceholderText(COMMON.searchPlaceholder), {
      target: { value: "bart" },
    });
    fireEvent.click(screen.getByRole("button", { name: COMMON.searchButton }));
    await waitFor(() => expect(screen.getByText(LONG.name)).toBeInTheDocument());

    const nameEl = screen.getByText(LONG.name);
    const emailEl = screen.getByText(LONG.email);
    expect(nameEl.className).toContain("truncate");
    expect(emailEl.className).toContain("truncate");
    const wrapper = nameEl.closest(".min-w-0");
    expect(wrapper).not.toBeNull();
    expect(wrapper?.contains(emailEl)).toBe(true);
  });

  it("resets the selected student's password and shows the new temp password", async () => {
    mockListEnrollments.mockResolvedValue([]);
    mockResetPassword.mockResolvedValue({ ok: true, tempPassword: "Temp-Pass-9999" });
    render(<RevokeForm />);
    await searchAndSelectAlice();

    fireEvent.click(screen.getByRole("button", { name: COMMON.resetPasswordLabel }));

    await waitFor(() =>
      expect(mockResetPassword).toHaveBeenCalledWith({ targetUserId: "u1" }),
    );
    await waitFor(() =>
      expect(screen.getByText("Temp-Pass-9999")).toBeInTheDocument(),
    );
  });

  it("shows the mapped admin-only copy when a reset-password refusal is admin_only", async () => {
    mockListEnrollments.mockResolvedValue([]);
    mockResetPassword.mockResolvedValue({ ok: false, reason: "admin_only" });
    render(<RevokeForm />);
    await searchAndSelectAlice();

    fireEvent.click(screen.getByRole("button", { name: COMMON.resetPasswordLabel }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(authzReasonCopy.admin_only);
  });
});
