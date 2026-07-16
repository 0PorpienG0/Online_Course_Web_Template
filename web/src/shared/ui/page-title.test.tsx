// @vitest-environment jsdom
//
// PageTitle — the dashboard pilot's page-level heading primitive. Covers:
// renders as an <h1>, children render, data-slot attribute, default size
// classes, and custom className merge-through.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PageTitle } from "./page-title";

afterEach(() => {
  cleanup();
});

describe("PageTitle", () => {
  it("renders as an h1", () => {
    render(<PageTitle>หน้าแรก</PageTitle>);
    const el = screen.getByRole("heading", { level: 1 });
    expect(el.tagName).toBe("H1");
  });

  it("renders children text", () => {
    render(<PageTitle>หน้าแรก</PageTitle>);
    expect(screen.getByText("หน้าแรก")).toBeInTheDocument();
  });

  it('sets data-slot="page-title"', () => {
    render(<PageTitle>slot</PageTitle>);
    expect(screen.getByText("slot")).toHaveAttribute(
      "data-slot",
      "page-title"
    );
  });

  it("applies the default size classes", () => {
    render(<PageTitle>size</PageTitle>);
    const className = screen.getByText("size").className;
    expect(className).toContain("text-3xl");
    expect(className).toContain("font-semibold");
    expect(className).toContain("tracking-tight");
  });

  it("merges a custom className through", () => {
    render(<PageTitle className="mt-4">custom</PageTitle>);
    const className = screen.getByText("custom").className;
    expect(className).toContain("mt-4");
    expect(className).toContain("text-3xl");
  });
});
