// @vitest-environment jsdom
//
// SectionHeading — the dashboard pilot's section-level heading primitive,
// deliberately quieter than PageTitle. Covers: renders as an <h2>, children
// render, data-slot attribute, default size classes, and custom className
// merge-through.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { SectionHeading } from "./section-heading";

afterEach(() => {
  cleanup();
});

describe("SectionHeading", () => {
  it("renders as an h2", () => {
    render(<SectionHeading>คอร์สของฉัน</SectionHeading>);
    const el = screen.getByRole("heading", { level: 2 });
    expect(el.tagName).toBe("H2");
  });

  it("renders children text", () => {
    render(<SectionHeading>คอร์สของฉัน</SectionHeading>);
    expect(screen.getByText("คอร์สของฉัน")).toBeInTheDocument();
  });

  it('sets data-slot="section-heading"', () => {
    render(<SectionHeading>slot</SectionHeading>);
    expect(screen.getByText("slot")).toHaveAttribute(
      "data-slot",
      "section-heading"
    );
  });

  it("applies the default size classes", () => {
    render(<SectionHeading>size</SectionHeading>);
    const className = screen.getByText("size").className;
    expect(className).toContain("text-xl");
    expect(className).toContain("font-semibold");
    expect(className).toContain("tracking-tight");
  });

  it("merges a custom className through", () => {
    render(<SectionHeading className="mt-4">custom</SectionHeading>);
    const className = screen.getByText("custom").className;
    expect(className).toContain("mt-4");
    expect(className).toContain("text-xl");
  });
});
