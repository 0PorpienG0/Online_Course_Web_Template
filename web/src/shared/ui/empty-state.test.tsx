// @vitest-environment jsdom
//
// EmptyState — the centered-card empty pattern promoted off the kit board
// (candidate ก). Covers: the DESIGN.md "Interaction States → Empty" contract
// (heading + what-to-do-next sentence + at most one action), the optional
// icon/action slots, className merge-through, data-slot, and a regression
// guard against numbered Tailwind palette classes.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { BookOpen } from "lucide-react";

import { EmptyState } from "./empty-state";

afterEach(() => {
  cleanup();
});

describe("EmptyState", () => {
  it("renders the title and the description", () => {
    render(
      <EmptyState
        title="ยังไม่มีคอร์สเรียน"
        description="ติดต่อผู้สอนเพื่อขอลงทะเบียนเรียน"
      />
    );
    expect(screen.getByText("ยังไม่มีคอร์สเรียน")).toBeInTheDocument();
    expect(screen.getByText("ติดต่อผู้สอนเพื่อขอลงทะเบียนเรียน")).toBeInTheDocument();
  });

  it("renders the title as a heading so the empty state is navigable", () => {
    render(<EmptyState title="ยังไม่มีข้อมูล" description="ลองใหม่อีกครั้ง" />);
    expect(screen.getByRole("heading", { name: "ยังไม่มีข้อมูล" })).toBeInTheDocument();
  });

  it("stays centered — the layout axis this candidate won on", () => {
    render(<EmptyState title="ว่าง" description="ยังไม่มีอะไรที่นี่" />);
    const root = screen.getByTestId("empty-state");
    expect(root.className).toContain("text-center");
    expect(root.className).toContain("mx-auto");
  });

  it("sets data-slot=\"empty-state\"", () => {
    render(<EmptyState title="ว่าง" description="ยังไม่มีอะไรที่นี่" />);
    expect(screen.getByTestId("empty-state")).toHaveAttribute(
      "data-slot",
      "empty-state"
    );
  });

  it("renders the icon glyph when given one, hidden from assistive tech", () => {
    render(
      <EmptyState icon={BookOpen} title="ว่าง" description="ยังไม่มีอะไรที่นี่" />
    );
    const tile = screen.getByTestId("empty-state-glyph");
    expect(tile).toBeInTheDocument();
    expect(tile).toHaveAttribute("aria-hidden", "true");
  });

  it("omits the glyph tile entirely when no icon is given", () => {
    render(<EmptyState title="ว่าง" description="ยังไม่มีอะไรที่นี่" />);
    expect(screen.queryByTestId("empty-state-glyph")).not.toBeInTheDocument();
  });

  it("renders an action when given one", () => {
    render(
      <EmptyState
        title="ว่าง"
        description="ยังไม่มีอะไรที่นี่"
        action={<button type="button">ติดต่อผู้สอน</button>}
      />
    );
    expect(screen.getByRole("button", { name: "ติดต่อผู้สอน" })).toBeInTheDocument();
  });

  it("omits the action slot entirely when the user is powerless to act", () => {
    render(<EmptyState title="ว่าง" description="ยังไม่มีอะไรที่นี่" />);
    expect(screen.queryByTestId("empty-state-action")).not.toBeInTheDocument();
  });

  it("merges a custom className through", () => {
    render(
      <EmptyState className="mt-8" title="ว่าง" description="ยังไม่มีอะไรที่นี่" />
    );
    expect(screen.getByTestId("empty-state").className).toContain("mt-8");
  });

  it("never emits a numbered Tailwind palette class", () => {
    const numberedPalette =
      /\b(bg|text|border)-(amber|orange|yellow|green|emerald|red|stone|gray|slate|zinc|neutral)-\d{2,3}\b/;
    const { container } = render(
      <EmptyState icon={BookOpen} title="ว่าง" description="ยังไม่มีอะไรที่นี่" />
    );
    for (const el of container.querySelectorAll("*")) {
      expect(el.className.toString()).not.toMatch(numberedPalette);
    }
  });
});
