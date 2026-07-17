// @vitest-environment jsdom
//
// AttentionPanel — the needs-attention lane (decisions 2d, 7c). Five kinds,
// each a row where the subject's identity is the point. Tone lives in the
// Badge/text, never the icon (DESIGN.md: icons are hairline monochrome).
// `items` is already truncated + ordered by the data layer; `total` drives
// the overflow count note (there is no aggregate attention route, so it is
// a note, not a link).

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { AttentionPanel } from "./attention-panel";
import { ADMIN_COPY } from "./admin-copy";
import type { AttentionItem } from "./types";

afterEach(() => {
  cleanup();
});

const items: AttentionItem[] = [
  {
    id: "video_errored:1",
    kind: "video_errored",
    title: "บทที่ 3: การแนะนำตัว",
    context: "คอร์สภาษาอังกฤษพื้นฐาน",
    href: "/admin/courses/course-1",
  },
  {
    id: "near_expiry:2",
    kind: "near_expiry",
    title: "สมชาย ใจดี",
    context: "คอร์สคณิตศาสตร์ ม.3",
    href: "/admin/revoke",
  },
  {
    id: "never_logged_in:3",
    kind: "never_logged_in",
    title: "สมหญิง รักเรียน",
    // no context, no href — no surface fits
  },
];

describe("AttentionPanel", () => {
  it("renders the panel title and the total badge", () => {
    render(<AttentionPanel items={items} total={3} />);

    expect(screen.getByText(ADMIN_COPY.panels.attention)).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("renders each row's title, Thai kind label, and context", () => {
    render(<AttentionPanel items={items} total={3} />);

    expect(screen.getByText("บทที่ 3: การแนะนำตัว")).toBeInTheDocument();
    expect(screen.getByText("คอร์สภาษาอังกฤษพื้นฐาน")).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.attention.video_errored)).toBeInTheDocument();

    expect(screen.getByText("สมชาย ใจดี")).toBeInTheDocument();
    expect(screen.getByText("คอร์สคณิตศาสตร์ ม.3")).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.attention.near_expiry)).toBeInTheDocument();

    expect(screen.getByText("สมหญิง รักเรียน")).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.attention.never_logged_in)).toBeInTheDocument();
  });

  it("links a row with an href to the right destination", () => {
    render(<AttentionPanel items={items} total={3} />);

    const link = screen.getByRole("link", { name: /บทที่ 3: การแนะนำตัว/ });
    expect(link).toHaveAttribute("href", "/admin/courses/course-1");

    const link2 = screen.getByRole("link", { name: /สมชาย ใจดี/ });
    expect(link2).toHaveAttribute("href", "/admin/revoke");
  });

  it("does not render a link for a row with no href", () => {
    render(<AttentionPanel items={items} total={3} />);

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(screen.queryByRole("link", { name: /สมหญิง รักเรียน/ })).not.toBeInTheDocument();
  });

  it("shows the total badge as a tabular-nums number", () => {
    render(<AttentionPanel items={items} total={12} />);

    const badge = screen.getByText("12");
    expect(badge).toHaveClass("tabular-nums");
  });

  it("renders the overflow count note when total exceeds items shown", () => {
    render(<AttentionPanel items={items} total={8} />);

    expect(screen.getByText(/และอีก/)).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText(/รายการ/)).toBeInTheDocument();
  });

  it("does not render the overflow note when total equals items shown", () => {
    render(<AttentionPanel items={items} total={items.length} />);

    expect(screen.queryByText(/และอีก/)).not.toBeInTheDocument();
  });

  it("renders the EmptyState copy and no rows when items is empty", () => {
    render(<AttentionPanel items={[]} total={0} />);

    expect(screen.getByText(ADMIN_COPY.empty.attention.title)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText(ADMIN_COPY.attention.video_errored)).not.toBeInTheDocument();
  });
});
