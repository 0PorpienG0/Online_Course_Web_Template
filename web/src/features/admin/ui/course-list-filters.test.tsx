// @vitest-environment jsdom
//
// AdminCourseListFilters — search + status filter wrapper around the locked
// `AdminCourseList` presentation (decision B). Search matches title OR
// teacher name (no separate teacher dropdown); status filters
// published/draft/all. Behavioral only.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  deriveAdminCourseListItem,
  type AdminCourseListItemView,
  type AdminCourseListRow,
} from "@/features/admin/admin-course-list-core";
import { AdminCourseListFilters } from "./course-list-filters";

function makeItem(overrides: Partial<AdminCourseListRow> = {}): AdminCourseListItemView {
  return deriveAdminCourseListItem({
    id: "course-1",
    title: "ภาษาอังกฤษเข้มข้น",
    slug: "english-intensive",
    thumbnailUrl: null,
    published: true,
    teacherName: "สมชาย ใจดี",
    lessonCount: 8,
    enrollmentCount: 12,
    ...overrides,
  });
}

const items: AdminCourseListItemView[] = [
  makeItem({ id: "a", title: "English Intensive", teacherName: "Somchai", published: true }),
  makeItem({ id: "b", title: "คณิตศาสตร์ ม.ปลาย", teacherName: "ครูมานี", published: false }),
  makeItem({ id: "c", title: "Physics Basics", teacherName: "ครูวิภาวรรณ", published: true }),
];

describe("AdminCourseListFilters", () => {
  it("renders every item when no filter is applied", () => {
    render(<AdminCourseListFilters items={items} showTeacher />);

    expect(screen.getByText("English Intensive")).toBeInTheDocument();
    expect(screen.getByText("คณิตศาสตร์ ม.ปลาย")).toBeInTheDocument();
    expect(screen.getByText("Physics Basics")).toBeInTheDocument();
  });

  it("narrows the list by a title substring in the search box", async () => {
    const user = userEvent.setup();
    render(<AdminCourseListFilters items={items} showTeacher />);

    await user.type(screen.getByRole("textbox"), "English");

    expect(screen.getByText("English Intensive")).toBeInTheDocument();
    expect(screen.queryByText("คณิตศาสตร์ ม.ปลาย")).not.toBeInTheDocument();
    expect(screen.queryByText("Physics Basics")).not.toBeInTheDocument();
  });

  it("narrows the list by a teacher-name substring in the search box", async () => {
    const user = userEvent.setup();
    render(<AdminCourseListFilters items={items} showTeacher />);

    await user.type(screen.getByRole("textbox"), "มานี");

    expect(screen.getByText("คณิตศาสตร์ ม.ปลาย")).toBeInTheDocument();
    expect(screen.queryByText("English Intensive")).not.toBeInTheDocument();
    expect(screen.queryByText("Physics Basics")).not.toBeInTheDocument();
  });

  it("narrows the list by status (draft)", async () => {
    const user = userEvent.setup();
    render(<AdminCourseListFilters items={items} showTeacher />);

    await user.selectOptions(screen.getByRole("combobox"), "draft");

    expect(screen.getByText("คณิตศาสตร์ ม.ปลาย")).toBeInTheDocument();
    expect(screen.queryByText("English Intensive")).not.toBeInTheDocument();
    expect(screen.queryByText("Physics Basics")).not.toBeInTheDocument();
  });

  it("narrows the list by status (published)", async () => {
    const user = userEvent.setup();
    render(<AdminCourseListFilters items={items} showTeacher />);

    await user.selectOptions(screen.getByRole("combobox"), "published");

    expect(screen.getByText("English Intensive")).toBeInTheDocument();
    expect(screen.getByText("Physics Basics")).toBeInTheDocument();
    expect(screen.queryByText("คณิตศาสตร์ ม.ปลาย")).not.toBeInTheDocument();
  });

  it("combines search and status filters (AND)", async () => {
    const user = userEvent.setup();
    render(<AdminCourseListFilters items={items} showTeacher />);

    await user.type(screen.getByRole("textbox"), "Physics");
    await user.selectOptions(screen.getByRole("combobox"), "draft");

    expect(screen.queryByText("Physics Basics")).not.toBeInTheDocument();
    expect(screen.queryByText("English Intensive")).not.toBeInTheDocument();
    expect(screen.queryByText("คณิตศาสตร์ ม.ปลาย")).not.toBeInTheDocument();
  });

  it("restores the full (or status-filtered) list when the search is cleared", async () => {
    const user = userEvent.setup();
    render(<AdminCourseListFilters items={items} showTeacher />);

    const search = screen.getByRole("textbox");
    await user.type(search, "English");
    expect(screen.queryByText("Physics Basics")).not.toBeInTheDocument();

    await user.clear(search);

    expect(screen.getByText("English Intensive")).toBeInTheDocument();
    expect(screen.getByText("คณิตศาสตร์ ม.ปลาย")).toBeInTheDocument();
    expect(screen.getByText("Physics Basics")).toBeInTheDocument();
  });

  it("shows a Thai no-results message when the filter matches nothing", async () => {
    const user = userEvent.setup();
    render(<AdminCourseListFilters items={items} showTeacher />);

    await user.type(screen.getByRole("textbox"), "zzz-no-such-course");

    expect(screen.getByText("ไม่พบคอร์สที่ตรงกับการค้นหา")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows the no-results message for an empty items array", () => {
    render(<AdminCourseListFilters items={[]} showTeacher />);

    expect(screen.getByText("ไม่พบคอร์สที่ตรงกับการค้นหา")).toBeInTheDocument();
  });
});
