// Pure view-model tests for the admin course-list derivation (no DOM).
//
// Covers the two seams: `toAdminCourseListRow` (Prisma selection -> flat row)
// and `deriveAdminCourseListItem` (flat row -> presentation view-model). Both
// are pure; these run in the default node environment.

import { describe, it, expect } from "vitest";

import {
  COURSE_STATUS_LABEL,
  deriveAdminCourseListItem,
  filterAdminCourseListItems,
  toAdminCourseListRow,
  type AdminCourseListFilter,
  type AdminCourseListItemView,
  type AdminCourseListRow,
  type AdminCoursePrismaRow,
} from "./admin-course-list-core";

function makePrismaRow(overrides: Partial<AdminCoursePrismaRow> = {}): AdminCoursePrismaRow {
  return {
    id: "course-1",
    title: "ภาษาอังกฤษเข้มข้น",
    slug: "english-intensive",
    thumbnailUrl: null,
    published: true,
    teacher: { name: "ครูสมชาย" },
    _count: { enrollments: 12 },
    contentNodes: [{ id: "n1" }, { id: "n2" }, { id: "n3" }],
    ...overrides,
  };
}

function makeRow(overrides: Partial<AdminCourseListRow> = {}): AdminCourseListRow {
  return {
    id: "course-1",
    title: "ภาษาอังกฤษเข้มข้น",
    slug: "english-intensive",
    thumbnailUrl: null,
    published: true,
    teacherName: "ครูสมชาย",
    lessonCount: 8,
    enrollmentCount: 12,
    ...overrides,
  };
}

describe("toAdminCourseListRow", () => {
  it("lifts the teacher name out of the relation", () => {
    const row = toAdminCourseListRow(makePrismaRow({ teacher: { name: "ครูมานี" } }));
    expect(row.teacherName).toBe("ครูมานี");
  });

  it("counts the pre-filtered lesson nodes by length", () => {
    const row = toAdminCourseListRow(
      makePrismaRow({ contentNodes: [{ id: "a" }, { id: "b" }] }),
    );
    expect(row.lessonCount).toBe(2);
  });

  it("reports zero lessons for a course with no lesson nodes", () => {
    const row = toAdminCourseListRow(makePrismaRow({ contentNodes: [] }));
    expect(row.lessonCount).toBe(0);
  });

  it("unwraps the enrollment _count aggregate", () => {
    const row = toAdminCourseListRow(makePrismaRow({ _count: { enrollments: 0 } }));
    expect(row.enrollmentCount).toBe(0);
  });

  it("passes through id, title, slug, thumbnail and published", () => {
    const row = toAdminCourseListRow(
      makePrismaRow({
        id: "c9",
        title: "T",
        slug: "s9",
        thumbnailUrl: "https://cdn.example.com/x.jpg",
        published: false,
      }),
    );
    expect(row).toMatchObject({
      id: "c9",
      title: "T",
      slug: "s9",
      thumbnailUrl: "https://cdn.example.com/x.jpg",
      published: false,
    });
  });
});

describe("deriveAdminCourseListItem", () => {
  it("links to the course editor route", () => {
    const view = deriveAdminCourseListItem(makeRow({ id: "abc123" }));
    expect(view.href).toBe("/admin/courses/abc123");
  });

  it("maps a published course to the published status + Thai label", () => {
    const view = deriveAdminCourseListItem(makeRow({ published: true }));
    expect(view.status).toBe("published");
    expect(view.statusLabel).toBe("เผยแพร่แล้ว");
    expect(view.statusLabel).toBe(COURSE_STATUS_LABEL.published);
  });

  it("maps an unpublished course to the draft status + Thai label", () => {
    const view = deriveAdminCourseListItem(makeRow({ published: false }));
    expect(view.status).toBe("draft");
    expect(view.statusLabel).toBe("ฉบับร่าง");
  });

  it("derives the placeholder initial from the first character (Thai)", () => {
    const view = deriveAdminCourseListItem(makeRow({ title: "ภาษาอังกฤษ" }));
    expect(view.initial).toBe("ภ");
  });

  it("upper-cases a Latin initial", () => {
    const view = deriveAdminCourseListItem(makeRow({ title: "python for beginners" }));
    expect(view.initial).toBe("P");
  });

  it("ignores leading whitespace when choosing the initial", () => {
    const view = deriveAdminCourseListItem(makeRow({ title: "   spaced" }));
    expect(view.initial).toBe("S");
  });

  it("falls back to '?' for an empty/whitespace-only title", () => {
    expect(deriveAdminCourseListItem(makeRow({ title: "" })).initial).toBe("?");
    expect(deriveAdminCourseListItem(makeRow({ title: "   " })).initial).toBe("?");
  });

  it("passes through counts, teacher, thumbnail and title unchanged", () => {
    const view = deriveAdminCourseListItem(
      makeRow({
        title: "คอร์สเดียว",
        thumbnailUrl: "https://cdn.example.com/t.jpg",
        teacherName: "ครูเอ",
        lessonCount: 0,
        enrollmentCount: 0,
      }),
    );
    expect(view).toMatchObject({
      title: "คอร์สเดียว",
      thumbnailUrl: "https://cdn.example.com/t.jpg",
      teacherName: "ครูเอ",
      lessonCount: 0,
      enrollmentCount: 0,
    });
  });
});

describe("filterAdminCourseListItems", () => {
  function makeItem(overrides: Partial<AdminCourseListRow> = {}): AdminCourseListItemView {
    return deriveAdminCourseListItem(makeRow(overrides));
  }

  const noFilter: AdminCourseListFilter = { query: "", status: "all" };

  it("matches items whose title contains the query (case-insensitive)", () => {
    const items = [
      makeItem({ id: "a", title: "English Intensive" }),
      makeItem({ id: "b", title: "คณิตศาสตร์" }),
    ];

    const result = filterAdminCourseListItems(items, { query: "english", status: "all" });

    expect(result.map((i) => i.id)).toEqual(["a"]);
  });

  it("matches items whose teacher name contains the query (case-insensitive)", () => {
    const items = [
      makeItem({ id: "a", title: "English Intensive", teacherName: "Somchai" }),
      makeItem({ id: "b", title: "คณิตศาสตร์", teacherName: "ครูมานี" }),
    ];

    const result = filterAdminCourseListItems(items, { query: "มานี", status: "all" });

    expect(result.map((i) => i.id)).toEqual(["b"]);
  });

  it("excludes items matching neither the title nor the teacher name", () => {
    const items = [makeItem({ id: "a", title: "English Intensive", teacherName: "Somchai" })];

    const result = filterAdminCourseListItems(items, { query: "no-match-here", status: "all" });

    expect(result).toEqual([]);
  });

  it("filters by status alone when the query is empty", () => {
    const items = [
      makeItem({ id: "a", published: true }),
      makeItem({ id: "b", published: false }),
    ];

    const result = filterAdminCourseListItems(items, { query: "", status: "draft" });

    expect(result.map((i) => i.id)).toEqual(["b"]);
  });

  it("passes every status through when status is 'all'", () => {
    const items = [
      makeItem({ id: "a", published: true }),
      makeItem({ id: "b", published: false }),
    ];

    const result = filterAdminCourseListItems(items, noFilter);

    expect(result.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("combines query and status with AND, not OR", () => {
    const items = [
      makeItem({ id: "a", title: "English Intensive", published: true }),
      makeItem({ id: "b", title: "English Basics", published: false }),
      makeItem({ id: "c", title: "คณิตศาสตร์", published: false }),
    ];

    const result = filterAdminCourseListItems(items, { query: "english", status: "draft" });

    expect(result.map((i) => i.id)).toEqual(["b"]);
  });

  it("trims the query before matching", () => {
    const items = [makeItem({ id: "a", title: "English Intensive" })];

    const result = filterAdminCourseListItems(items, { query: "  english  ", status: "all" });

    expect(result.map((i) => i.id)).toEqual(["a"]);
  });

  it("returns an empty array for an empty items array", () => {
    expect(filterAdminCourseListItems([], noFilter)).toEqual([]);
    expect(filterAdminCourseListItems([], { query: "x", status: "draft" })).toEqual([]);
  });
});
