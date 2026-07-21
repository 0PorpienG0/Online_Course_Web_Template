// @vitest-environment jsdom
//
// Card primitive — consolidates the `rounded-xl border border-border
// bg-background shadow-sm` idiom that was previously hand-rolled inline in
// stat-strip.tsx / dashboard-empty-state.tsx. Composable: Card > CardHeader
// (title left, CardAction right) > CardContent.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Card, CardHeader, CardTitle, CardAction, CardContent } from "./card";

afterEach(() => {
  cleanup();
});

describe("Card", () => {
  it("renders children and the default card look, with data-slot", () => {
    render(<Card data-testid="card">content</Card>);
    const card = screen.getByTestId("card");
    expect(card).toHaveTextContent("content");
    expect(card).toHaveAttribute("data-slot", "card");
    expect(card).toHaveClass("rounded-xl", "border", "border-border", "bg-background", "shadow-sm");
  });

  it("merges a custom className without dropping the base look", () => {
    render(<Card data-testid="card" className="p-8" />);
    const card = screen.getByTestId("card");
    expect(card).toHaveClass("p-8");
    expect(card).toHaveClass("rounded-xl");
  });

  it("CardHeader renders CardTitle on the left and CardAction on the right", () => {
    render(
      <Card>
        <CardHeader data-testid="header">
          <CardTitle>Recent activity</CardTitle>
          <CardAction>
            <a href="/all">View all</a>
          </CardAction>
        </CardHeader>
      </Card>
    );

    expect(screen.getByText("Recent activity")).toBeInTheDocument();
    expect(screen.getByText("View all")).toBeInTheDocument();
    expect(screen.getByTestId("header")).toHaveAttribute("data-slot", "card-header");
  });

  it("CardContent renders with its data-slot", () => {
    render(
      <Card>
        <CardContent data-testid="content">body</CardContent>
      </Card>
    );
    const content = screen.getByTestId("content");
    expect(content).toHaveTextContent("body");
    expect(content).toHaveAttribute("data-slot", "card-content");
  });

  it("CardTitle and CardAction carry their own data-slots", () => {
    render(
      <>
        <CardTitle data-testid="title">Title</CardTitle>
        <CardAction data-testid="action">3</CardAction>
      </>
    );
    expect(screen.getByTestId("title")).toHaveAttribute("data-slot", "card-title");
    expect(screen.getByTestId("action")).toHaveAttribute("data-slot", "card-action");
  });
});
