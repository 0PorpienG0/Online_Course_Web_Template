// @vitest-environment jsdom
//
// AdminCourseList (the locked list-rows presentation) component tests.
//
// Behavioral only — no class-name assertions except where a DESIGN rule IS the
// class (the flat placeholder, which must never become a gradient). Covers the
// rich contract each row must honor: link-to-editor, title, status label,
// lesson & enrollment counts, the teacher line's show/hide by `showTeacher`,
// and the gradient-free no-thumbnail placeholder.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import {
  deriveAdminCourseListItem,
  type AdminCourseListItemView,
  type AdminCourseListRow,
} from "@/features/admin/admin-course-list-core";
import { AdminCourseList } from "./course-list";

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

describe("AdminCourseList", () => {
  it("links each course row to its editor route", () => {
    render(<AdminCourseList items={[makeItem({ id: "abc" })]} showTeacher />);

    expect(screen.getByRole("link")).toHaveAttribute("href", "/admin/courses/abc");
  });

  it("renders every course title", () => {
    render(
      <AdminCourseList
        items={[
          makeItem({ id: "a", title: "คอร์สหนึ่ง" }),
          makeItem({ id: "b", title: "คอร์สสอง" }),
        ]}
        showTeacher
      />,
    );

    expect(screen.getByText("คอร์สหนึ่ง")).toBeInTheDocument();
    expect(screen.getByText("คอร์สสอง")).toBeInTheDocument();
  });

  it("shows the Thai status label for a published course", () => {
    render(<AdminCourseList items={[makeItem({ published: true })]} showTeacher />);

    expect(screen.getByText("เผยแพร่แล้ว")).toBeInTheDocument();
  });

  it("shows the Thai status label for a draft course", () => {
    render(<AdminCourseList items={[makeItem({ published: false })]} showTeacher />);

    expect(screen.getByText("ฉบับร่าง")).toBeInTheDocument();
  });

  it("renders the lesson and enrollment counts, including zero", () => {
    render(
      <AdminCourseList items={[makeItem({ lessonCount: 0, enrollmentCount: 0 })]} showTeacher />,
    );

    expect(screen.getByText("บทเรียน", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("ผู้เรียน", { exact: false })).toBeInTheDocument();
    // both counts render "0", not blank
    expect(screen.getAllByText("0").length).toBeGreaterThanOrEqual(2);
  });

  it("shows the owning teacher when showTeacher is true", () => {
    render(<AdminCourseList items={[makeItem({ teacherName: "วิภาวรรณ" })]} showTeacher />);

    expect(screen.getByText(/วิภาวรรณ/)).toBeInTheDocument();
  });

  it("omits the teacher entirely when showTeacher is false", () => {
    render(
      <AdminCourseList items={[makeItem({ teacherName: "วิภาวรรณ" })]} showTeacher={false} />,
    );

    expect(screen.queryByText(/วิภาวรรณ/)).not.toBeInTheDocument();
  });

  // DESIGN "Media & Placeholders": no-thumbnail = flat surface-2 tile + the
  // course initial in muted. No gradient, no white text.
  it("renders a flat, gradient-free placeholder with a muted initial when there is no thumbnail", () => {
    render(<AdminCourseList items={[makeItem({ title: "English", thumbnailUrl: null })]} showTeacher />);

    const initial = screen.getByText("E", { selector: "span[aria-hidden]" });
    expect(initial.className).toContain("text-muted-foreground");
    expect(initial.className).not.toMatch(/text-white/);

    const tile = initial.parentElement as HTMLElement;
    expect(tile.className).toContain("bg-secondary");
    expect(tile.className).not.toMatch(/bg-gradient/);
    expect(tile.getAttribute("style") ?? "").not.toMatch(/gradient/i);
  });

  it("renders a thumbnail image (no placeholder initial) when a thumbnail is present", () => {
    // alt="" makes the thumbnail presentational (role="none"), so query the
    // element directly rather than by the "img" role.
    const { container } = render(
      <AdminCourseList
        items={[makeItem({ title: "English", thumbnailUrl: "https://cdn.example.com/t.jpg" })]}
        showTeacher
      />,
    );

    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://cdn.example.com/t.jpg");
    expect(screen.queryByText("E", { selector: "span[aria-hidden]" })).not.toBeInTheDocument();
  });
});
