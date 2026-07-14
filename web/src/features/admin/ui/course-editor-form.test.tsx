// @vitest-environment jsdom
//
// F9 — CourseEditorForm admin UI. updateCourseAction is mocked; the thumbnail
// uploader POSTs to /api/admin/courses/thumbnail via global fetch (also
// mocked) rather than a server action — see route.ts for why. Two modes,
// selected by the `thumbnailUploadEnabled` prop (server-computed from
// isBunnyStorageConfigured()):
//   - enabled: file uploader only, raw-URL <Input> is gone.
//   - disabled (misconfigured): the original raw-URL <Input>, unchanged.
// A successful upload sets the same `thumbnailUrl` state the raw-URL input
// used to drive directly, so Save still persists via updateCourseAction
// unchanged.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/admin/courses", () => ({
  updateCourseAction: vi.fn(),
}));

import { updateCourseAction } from "@/features/admin/courses";
import { CourseEditorForm } from "./course-editor-form";
import type { CourseRow } from "@/features/admin/types";

const mockUpdateCourse = vi.mocked(updateCourseAction);

const COURSE: CourseRow = {
  id: "course-1",
  title: "Intro to Testing",
  description: "Learn to test.",
  slug: "intro-to-testing",
  thumbnailUrl: null,
  priceTHB: 999,
  teacherId: "teacher-1",
  accessType: "lifetime",
  durationDays: null,
  watchTimeCapHours: null,
  published: true,
};

function makeFile(name = "thumb.png", type = "image/png", contents = "fake-bytes") {
  return new File([contents], name, { type });
}

beforeEach(() => {
  mockUpdateCourse.mockReset();
  mockUpdateCourse.mockResolvedValue({ ok: true });
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CourseEditorForm — thumbnailUploadEnabled=false (misconfigured fallback)", () => {
  it("shows the raw thumbnail-URL input and no file uploader", () => {
    render(<CourseEditorForm course={COURSE} thumbnailUploadEnabled={false} />);

    expect(screen.getByLabelText(/thumbnail url/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/upload course thumbnail/i)).not.toBeInTheDocument();
  });

  it("saves the pasted URL through updateCourseAction unchanged", async () => {
    render(<CourseEditorForm course={COURSE} thumbnailUploadEnabled={false} />);

    fireEvent.change(screen.getByLabelText(/thumbnail url/i), {
      target: { value: "https://example.com/pic.jpg" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(mockUpdateCourse).toHaveBeenCalledTimes(1));
    expect(mockUpdateCourse.mock.calls[0][0].patch.thumbnailUrl).toBe(
      "https://example.com/pic.jpg",
    );
  });
});

describe("CourseEditorForm — thumbnailUploadEnabled=true", () => {
  it("shows the file uploader and no raw thumbnail-URL input", () => {
    render(<CourseEditorForm course={COURSE} thumbnailUploadEnabled={true} />);

    expect(screen.getByLabelText(/upload course thumbnail/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^thumbnail url$/i)).not.toBeInTheDocument();
  });

  it("uploads the file, sets thumbnailUrl on success, and Save persists it", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, url: "https://xxx.b-cdn.net/course-thumbnails/course-1-1.png" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CourseEditorForm course={COURSE} thumbnailUploadEnabled={true} />);

    const input = screen.getByLabelText(/upload course thumbnail/i);
    const file = makeFile();
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/courses/thumbnail");
    expect(init.method).toBe("POST");
    const body = init.body as FormData;
    expect(body.get("courseId")).toBe("course-1");
    expect(body.get("file")).toBe(file);

    // Preview reflects the uploaded URL.
    await waitFor(() =>
      expect(screen.getByRole("img")).toHaveAttribute(
        "src",
        "https://xxx.b-cdn.net/course-thumbnails/course-1-1.png",
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(mockUpdateCourse).toHaveBeenCalledTimes(1));
    expect(mockUpdateCourse.mock.calls[0][0].patch.thumbnailUrl).toBe(
      "https://xxx.b-cdn.net/course-thumbnails/course-1-1.png",
    );
  });

  it("shows a validation error and does not set thumbnailUrl when the type is unsupported", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, reason: "unsupported_type" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CourseEditorForm course={COURSE} thumbnailUploadEnabled={true} />);

    fireEvent.change(screen.getByLabelText(/upload course thumbnail/i), {
      target: { files: [makeFile("thumb.gif", "image/gif")] },
    });

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/jpeg|png|webp/i);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows a validation error when the file is too large", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, reason: "too_large" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CourseEditorForm course={COURSE} thumbnailUploadEnabled={true} />);

    fireEvent.change(screen.getByLabelText(/upload course thumbnail/i), {
      target: { files: [makeFile()] },
    });

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/5 ?mb/i);
  });

  it("shows a generic error when the upload fails with a network error", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);

    render(<CourseEditorForm course={COURSE} thumbnailUploadEnabled={true} />);

    fireEvent.change(screen.getByLabelText(/upload course thumbnail/i), {
      target: { files: [makeFile()] },
    });

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
  });
});
