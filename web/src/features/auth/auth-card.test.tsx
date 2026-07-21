// @vitest-environment jsdom
//
// AuthCard — the sign-in card's container chrome, extracted out of
// auth-form.tsx so its surrounding chrome (border/background/shadow/padding)
// can vary independent of content via the `frame` prop (`CardFrame`, defined
// in auth-card.tsx). This suite only tests the container's class recipe per
// frame + that children/className pass through — it does NOT re-test
// AuthForm's behavior (that stays in auth-form.test.tsx).
//
// "bordered" must stay pixel-identical to the as-built recipe so that
// AuthForm's unchanged visual output (frame left unspecified) is provably
// unaffected by this refactor.
//
// The round-2/round-3 auth panel review board's "glass" frame (only ever
// rendered inside the now-deleted dark-glass "swing" panels) was rejected
// wholesale and deleted along with those panels — `CardFrame` is now
// "bordered" | "borderless" | "filled" only.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { AuthCard } from "./auth-card";

afterEach(() => {
  cleanup();
});

describe("AuthCard", () => {
  it("renders children", () => {
    render(
      <AuthCard>
        <p>hello</p>
      </AuthCard>,
    );

    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("defaults to the bordered frame with the relit, roomier recipe (auth relight decision 2)", () => {
    render(
      <AuthCard>
        <p>content</p>
      </AuthCard>,
    );

    const card = screen.getByText("content").parentElement;
    expect(card).toHaveClass("rounded-xl");
    expect(card).toHaveClass("border");
    expect(card).toHaveClass("border-border");
    expect(card).toHaveClass("bg-background");
    // Grown from p-8 (32px) so the card reads roomier, not just wider —
    // p-10 (40px) on mobile, p-12 (48px, DESIGN's "2xl" step) from sm: up.
    expect(card).toHaveClass("p-10");
    expect(card).toHaveClass("sm:p-12");
    expect(card).not.toHaveClass("p-8");
    expect(card).toHaveClass("shadow-sm");
    expect(card).toHaveClass("space-y-6");
  });

  it('frame="borderless" has no border, shadow, or background fill', () => {
    render(
      <AuthCard frame="borderless">
        <p>content</p>
      </AuthCard>,
    );

    const card = screen.getByText("content").parentElement;
    expect(card).not.toHaveClass("border");
    expect(card).not.toHaveClass("border-border");
    expect(card).not.toHaveClass("shadow-sm");
    expect(card).not.toHaveClass("bg-background");
    expect(card).toHaveClass("space-y-6");
  });

  it('frame="filled" has a bg-muted-family class and no border', () => {
    render(
      <AuthCard frame="filled">
        <p>content</p>
      </AuthCard>,
    );

    const card = screen.getByText("content").parentElement;
    expect(card?.className).toMatch(/\bbg-muted(\/\d+)?\b/);
    expect(card).not.toHaveClass("border");
    expect(card).not.toHaveClass("border-border");
    expect(card).not.toHaveClass("shadow-sm");
  });

  it("merges a caller-supplied className (e.g. a width utility)", () => {
    render(
      <AuthCard className="max-w-sm">
        <p>content</p>
      </AuthCard>,
    );

    const card = screen.getByText("content").parentElement;
    expect(card).toHaveClass("max-w-sm");
  });
});
