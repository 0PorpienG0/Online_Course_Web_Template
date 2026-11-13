// @vitest-environment jsdom
//
// T9 — EnrollForm admin UI. Both server actions are mocked; these tests pin
// the surface: course options render, search calls the staff-gated action and
// lists students, checking one selects it, and submit calls the enroll action
// with the chosen course, the selected student ids, and any populated
// override, then renders the result buckets (or the error copy on a
// refusal). Assertions read Thai copy from ADMIN_COPY so the test and the
// component can never silently drift.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/admin/search-students", () => ({
  searchStudentsAction: vi.fn(),
}));
vi.mock("@/features/admin/enroll", () => ({
  enrollStudentsAction: vi.fn(),
}));

import { searchStudentsAction } from "@/features/admin/search-students";
import { enrollStudentsAction } from "@/features/admin/enroll";
import { EnrollForm } from "./enroll-form";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import type { CourseOption } from "@/features/admin/types";

const mockSearch = vi.mocked(searchStudentsAction);
const mockEnroll = vi.mocked(enrollStudentsAction);

const COURSES: CourseOption[] = [
  { id: "c1", title: "Web Bootcamp" },
  { id: "c2", title: "Design 101" },
];

const ALICE = { id: "u1", name: "Alice", email: "alice@example.com" };

beforeEach(() => {
  mockSearch.mockReset();
  mockEnroll.mockReset();
});

afterEach(() => {
  cleanup();
});

// Search for + tick Alice, so the submit button is enabled.
async function searchAndSelectAlice() {
  mockSearch.mockResolvedValue([ALICE]);
  fireEvent.change(screen.getByPlaceholderText(ADMIN_COPY.common.searchPlaceholder), {
    target: { value: "ali" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: ADMIN_COPY.common.searchButton }),
  );
  await waitFor(() => expect(screen.getByText("Alice")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("checkbox"));
}

describe("EnrollForm", () => {
  it("renders the course options", () => {
    render(<EnrollForm courses={COURSES} />);
    expect(
      screen.getByRole("option", { name: "Web Bootcamp" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Design 101" }),
    ).toBeInTheDocument();
  });

  it("searches for students and selects one", async () => {
    render(<EnrollForm courses={COURSES} />);
    await searchAndSelectAlice();

    expect(mockSearch).toHaveBeenCalledWith("ali");
    expect(
      screen.getByText(new RegExp(ADMIN_COPY.pages.enroll.selectedStudentsLabel)),
    ).toBeInTheDocument();
    // The count renders as its own tabular-nums element, never baked into
    // the Thai sentence (DESIGN.md hard rule). Two "1"s are on screen at
    // this point (the selected-count label and the submit button) — both
    // must carry tabular-nums.
    const counts = screen.getAllByText("1");
    expect(counts.length).toBeGreaterThan(0);
    for (const el of counts) {
      expect(el).toHaveClass("tabular-nums");
    }
  });

  it("enrolls the selected students with course + override and shows the summary", async () => {
    mockEnroll.mockResolvedValue({
      ok: true,
      enrolled: ["u1"],
      alreadyEnrolled: [],
      failed: [],
    });
    render(<EnrollForm courses={COURSES} />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "c2" } });
    await searchAndSelectAlice();
    fireEvent.change(screen.getByLabelText(ADMIN_COPY.pages.enroll.capHoursLabel), {
      target: { value: "10" },
    });
    fireEvent.change(
      screen.getByLabelText(ADMIN_COPY.pages.enroll.durationDaysLabel),
      { target: { value: "30" } },
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(ADMIN_COPY.pages.enroll.submitPrefix),
      }),
    );

    await waitFor(() => expect(mockEnroll).toHaveBeenCalled());
    expect(mockEnroll).toHaveBeenCalledWith({
      courseId: "c2",
      studentUserIds: ["u1"],
      override: { watchTimeCapHours: 10, durationDays: 30 },
    });
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        new RegExp(ADMIN_COPY.pages.enroll.resultEnrolledLabel),
      ),
    );
    expect(screen.getByRole("status")).toHaveTextContent("1");
  });

  it("omits the override when the cap/duration fields are blank", async () => {
    mockEnroll.mockResolvedValue({
      ok: true,
      enrolled: ["u1"],
      alreadyEnrolled: [],
      failed: [],
    });
    render(<EnrollForm courses={COURSES} />);

    await searchAndSelectAlice();
    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(ADMIN_COPY.pages.enroll.submitPrefix),
      }),
    );

    await waitFor(() => expect(mockEnroll).toHaveBeenCalled());
    expect(mockEnroll).toHaveBeenCalledWith({
      courseId: "c1",
      studentUserIds: ["u1"],
      override: undefined,
    });
  });

  it("shows the error copy when the action refuses", async () => {
    mockEnroll.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<EnrollForm courses={COURSES} />);

    await searchAndSelectAlice();
    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(ADMIN_COPY.pages.enroll.submitPrefix),
      }),
    );

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(
      ADMIN_COPY.pages.enroll.reasons.not_owner,
    );
  });

  // DESIGN.md must-fix gap 4 — zero-result student search must be
  // distinguishable from "not searched yet".
  it("shows the no-results EmptyState only after a search returns nothing", async () => {
    render(<EnrollForm courses={COURSES} />);

    expect(
      screen.queryByText(ADMIN_COPY.common.noResults.title),
    ).not.toBeInTheDocument();

    mockSearch.mockResolvedValue([]);
    fireEvent.change(screen.getByPlaceholderText(ADMIN_COPY.common.searchPlaceholder), {
      target: { value: "nobody" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: ADMIN_COPY.common.searchButton }),
    );

    await waitFor(() =>
      expect(
        screen.getByText(ADMIN_COPY.common.noResults.title),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByText(ADMIN_COPY.common.noResults.description),
    ).toBeInTheDocument();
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
    render(<EnrollForm courses={COURSES} />);

    fireEvent.change(screen.getByPlaceholderText(ADMIN_COPY.common.searchPlaceholder), {
      target: { value: "bart" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: ADMIN_COPY.common.searchButton }),
    );
    await waitFor(() => expect(screen.getByText(LONG.name)).toBeInTheDocument());

    const nameEl = screen.getByText(LONG.name);
    const emailEl = screen.getByText(LONG.email);
    expect(nameEl.className).toContain("truncate");
    expect(emailEl.className).toContain("truncate");
    // The wrapper wraps both text elements and constrains their shared width.
    const wrapper = nameEl.closest(".min-w-0");
    expect(wrapper).not.toBeNull();
    expect(wrapper?.contains(emailEl)).toBe(true);
  });

  // L5 — the selected-user remove chip needs a taller tap target on mobile.
  it("gives the selected-user remove chip a taller tap target (min-h-11)", async () => {
    render(<EnrollForm courses={COURSES} />);
    await searchAndSelectAlice();

    const chip = screen.getByRole("button", {
      name: `${ADMIN_COPY.pages.enroll.removeAriaPrefix} Alice`,
    });
    expect(chip.className).toContain("min-h-11");
  });
});
