// @vitest-environment jsdom
//
// Skeleton — calm loading placeholder, animate-pulse over bg-muted.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Skeleton } from "./skeleton";

afterEach(() => {
  cleanup();
});

describe("Skeleton", () => {
  it("renders with the pulse + muted-fill classes and data-slot", () => {
    render(<Skeleton data-testid="skeleton" />);
    const skeleton = screen.getByTestId("skeleton");
    expect(skeleton).toHaveClass("animate-pulse", "rounded-md", "bg-muted");
    expect(skeleton).toHaveAttribute("data-slot", "skeleton");
  });

  it("merges a custom className", () => {
    render(<Skeleton data-testid="skeleton" className="h-4 w-32" />);
    const skeleton = screen.getByTestId("skeleton");
    expect(skeleton).toHaveClass("h-4", "w-32");
    expect(skeleton).toHaveClass("animate-pulse");
  });
});
