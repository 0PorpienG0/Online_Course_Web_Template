// @vitest-environment jsdom
//
// BrandPanel is the "studio" side of the split login screen. Originally built
// as a cinematic near-black stage (auth redesign Q1b), it was relit onto this
// project's light design tokens (auth relight decisions 1/3/4): same split
// concept, same ambient glow, but on `bg-background`/`text-foreground` with a
// pale/warm glow instead of the dark `--stage-*` tier. It is presentational
// and server-safe: no "use client", no hooks, no interactivity. These tests
// cover the contract a future eng review will hold it to:
//
//   - the wordmark and tagline come from the shared brand config module
//     (white-label: never hardcode a fake brand identity here)
//   - the hairline motif is decorative (aria-hidden) and switches with the
//     `motif` prop
//   - the panel is STATIC — no `animate-` utility class anywhere in the
//     rendered markup
//   - no gradient string anywhere in the rendered markup — the glow is a CSS
//     class (`.stage-glow`) painted in globals.css, never a raw gradient in
//     the component (design-system.test.ts Rule 5 bans gradient strings in
//     .tsx outside features/player/, and this is features/auth/)
//   - the root carries the light tokens (bg-background) + the glow class
//     (`.stage-glow` — the class NAME survives the relight unchanged, only
//     its CSS color-mix source moved from the dark `--stage-glow` to the
//     light `--ember` token; see globals.css)
//
// The round-2/round-3 auth panel review board (compositions "b"/"c" and the
// dark-glass "swing" panels "d"/"e"/"f") was rejected wholesale and deleted.
// This is now a single composition — the as-built baseline the board judged
// against — with no `panel` prop/axis left to choose between alternatives.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { BrandPanel } from "./brand-panel";
import { brand } from "@/shared/brand";

afterEach(() => {
  cleanup();
});

describe("BrandPanel", () => {
  it("renders the wordmark from the shared brand config", () => {
    render(<BrandPanel />);
    expect(screen.getByText(brand.name)).toBeInTheDocument();
  });

  it("renders the Thai tagline from the shared brand config as the hero line", () => {
    render(<BrandPanel />);
    expect(screen.getByText(brand.tagline)).toBeInTheDocument();
  });

  it("defaults to a motif and marks it aria-hidden + decorative", () => {
    const { container } = render(<BrandPanel />);
    const motif = container.querySelector("[data-motif]");
    expect(motif).not.toBeNull();
    expect(motif).toHaveAttribute("aria-hidden", "true");
  });

  it("switches the motif element via the data-motif hook when the prop changes", () => {
    const { container: rings } = render(<BrandPanel motif="rings" />);
    expect(rings.querySelector('[data-motif="rings"]')).not.toBeNull();
    cleanup();

    const { container: rail } = render(<BrandPanel motif="rail" />);
    expect(rail.querySelector('[data-motif="rail"]')).not.toBeNull();
  });

  it("never renders an animation utility class anywhere in the markup (STATIC panel)", () => {
    const { container } = render(<BrandPanel />);
    expect(container.innerHTML).not.toMatch(/\banimate-[\w-]+/);
  });

  it("never renders a gradient string in the markup — the glow lives in globals.css", () => {
    const { container } = render(<BrandPanel />);
    expect(container.innerHTML.toLowerCase()).not.toMatch(/gradient/);
  });

  it("root carries the light background + glow classes, no dark stage tokens (relight decisions 1/3/4)", () => {
    const { container } = render(<BrandPanel />);
    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root).toHaveClass("bg-background");
    expect(root).toHaveClass("stage-glow");
    expect(root).not.toHaveClass("bg-stage");
    expect(root!.className).not.toMatch(/text-stage-foreground/);
  });

  it("motif is also pointer-events-none (pure decoration, never intercepts input)", () => {
    const { container } = render(<BrandPanel />);
    const motif = container.querySelector("[data-motif]");
    expect(motif?.className ?? "").toMatch(/pointer-events-none/);
  });

  it("motif hairlines use the light border token, not the dark stage-border (relight decision 1)", () => {
    const { container: rings } = render(<BrandPanel motif="rings" />);
    const ringEl = rings.querySelector('[data-motif="rings"]');
    expect(ringEl!.innerHTML).toMatch(/\bborder-border\b/);
    expect(ringEl!.innerHTML).not.toMatch(/border-stage-border/);
    cleanup();

    const { container: rail } = render(<BrandPanel motif="rail" />);
    const railEl = rail.querySelector('[data-motif="rail"]');
    expect(railEl!.innerHTML).toMatch(/\bbg-border\b/);
    expect(railEl!.innerHTML).not.toMatch(/bg-stage-border/);
  });

  // ── the surviving composition's layout shape — pinning it so a future
  // edit cannot accidentally drift from the as-built recipe. ──

  it("splits wordmark/tagline top-bottom (justify-between)", () => {
    const { container } = render(<BrandPanel />);
    const root = container.firstElementChild;
    expect(root).toHaveClass("justify-between");
  });

  it("keeps the motif in the compact corner variant", () => {
    const { container } = render(<BrandPanel motif="rings" />);
    const motif = container.querySelector("[data-motif]");
    expect(motif).toHaveAttribute("data-motif-variant", "corner");
  });
});
