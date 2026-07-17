// @vitest-environment jsdom
//
// F3 — CourseRoster admin UI (per-course student roster, display + inline
// revoke). Mirrors revoke-form.test.tsx: revokeEnrollmentAction is mocked;
// these tests pin the surface: renders name/email/enrolled/expiry/watch-time
// columns, formats null expiry as "Lifetime" and null cap as "Uncapped",
// clicking Revoke on a row calls revokeEnrollmentAction with
// { courseId, studentUserId } and removes the row / shows a confirmation on
// success, and shows mapped copy on refusal. The component receives its
// initial `students` as a prop — it does not fetch on its own (page
// composition is out of scope for this component).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/admin/revoke", () => ({
  revokeEnrollmentAction: vi.fn(),
}));

import { revokeEnrollmentAction } from "@/features/admin/revoke";
import { CourseRoster } from "./course-roster";
import type { CourseStudentRow } from "@/features/admin/types";

const mockRevoke = vi.mocked(revokeEnrollmentAction);

const ALICE: CourseStudentRow = {
  userId: "student-1",
  name: "Alice",
  email: "alice@example.com",
  enrolledAt: new Date("2026-01-15T00:00:00.000Z"),
  expiresAt: new Date("2026-08-01T00:00:00.000Z"),
  watchSecondsUsed: 1800, // 30m
  watchCapSeconds: 7200, // 2h
};

const BOB: CourseStudentRow = {
  userId: "student-2",
  name: "Bob",
  email: "bob@example.com",
  enrolledAt: new Date("2026-02-01T00:00:00.000Z"),
  expiresAt: null, // lifetime
  watchSecondsUsed: 0,
  watchCapSeconds: null, // uncapped
};

beforeEach(() => {
  mockRevoke.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("CourseRoster", () => {
  it("renders a header with the student count and each student's name/email", () => {
    render(<CourseRoster courseId="course-1" students={[ALICE, BOB]} />);

    expect(screen.getByText("Students (2)")).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("bob@example.com")).toBeInTheDocument();
  });

  it("formats a null expiry as Lifetime and a null watch cap as Uncapped", () => {
    render(<CourseRoster courseId="course-1" students={[BOB]} />);

    expect(screen.getByText("Lifetime")).toBeInTheDocument();
    expect(screen.getByText(/Uncapped/)).toBeInTheDocument();
  });

  it("formats a real expiry date and watch-time-used vs. cap", () => {
    render(<CourseRoster courseId="course-1" students={[ALICE]} />);

    expect(screen.getByText(ALICE.expiresAt!.toLocaleDateString())).toBeInTheDocument();
    // 1800s used -> 30 นาที, 7200s cap -> 2 ชม.
    expect(screen.getByText(/30 นาที/)).toBeInTheDocument();
    expect(screen.getByText(/2 ชม./)).toBeInTheDocument();
  });

  it("shows an empty-state message when there are no students", () => {
    render(<CourseRoster courseId="course-1" students={[]} />);

    expect(screen.getByText("Students (0)")).toBeInTheDocument();
    expect(screen.getByText(/no students/i)).toBeInTheDocument();
  });

  it("revokes a student and removes the row on success", async () => {
    mockRevoke.mockResolvedValue({ ok: true, removed: 1 });
    render(<CourseRoster courseId="course-1" students={[ALICE, BOB]} />);

    fireEvent.click(screen.getAllByRole("button", { name: /^revoke$/i })[0]);

    await waitFor(() =>
      expect(mockRevoke).toHaveBeenCalledWith({
        courseId: "course-1",
        studentUserId: "student-1",
      }),
    );
    await waitFor(() => expect(screen.queryByText("Alice")).not.toBeInTheDocument());
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText("Students (1)")).toBeInTheDocument();
  });

  it("shows mapped error copy when the revoke action refuses, and keeps the row", async () => {
    mockRevoke.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<CourseRoster courseId="course-1" students={[ALICE]} />);

    fireEvent.click(screen.getByRole("button", { name: /^revoke$/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  it("disables the Revoke button on the busy row while the action is in flight", async () => {
    let resolveRevoke!: (v: { ok: true; removed: number }) => void;
    mockRevoke.mockReturnValue(
      new Promise((resolve) => {
        resolveRevoke = resolve;
      }),
    );
    render(<CourseRoster courseId="course-1" students={[ALICE]} />);

    const button = screen.getByRole("button", { name: /^revoke$/i });
    fireEvent.click(button);

    await waitFor(() => expect(button).toBeDisabled());
    resolveRevoke({ ok: true, removed: 1 });
    await waitFor(() => expect(screen.queryByText("Alice")).not.toBeInTheDocument());
  });
});
