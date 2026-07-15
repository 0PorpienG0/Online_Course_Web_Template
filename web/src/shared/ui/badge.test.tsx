// @vitest-environment jsdom
//
// Badge — visual-intent scale (never domain state). Covers: children render,
// default variant token classes, each of the 5 variants' signature token
// classes, custom className merge-through, data-slot attribute, and a
// regression guard against numbered Tailwind palette classes leaking into
// any variant's rendered className.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Badge } from "./badge";

afterEach(() => {
  cleanup();
});

describe("Badge", () => {
  it("renders children text", () => {
    render(<Badge>ใหม่</Badge>);
    expect(screen.getByText("ใหม่")).toBeInTheDocument();
  });

  it("defaults to the outline variant", () => {
    render(<Badge>default</Badge>);
    const el = screen.getByText("default");
    expect(el.className).toContain("border-border");
    expect(el.className).toContain("text-foreground");
  });

  it("sets data-slot=\"badge\"", () => {
    render(<Badge>slot</Badge>);
    expect(screen.getByText("slot")).toHaveAttribute("data-slot", "badge");
  });

  it("merges a custom className through", () => {
    render(<Badge className="mt-4">custom</Badge>);
    expect(screen.getByText("custom").className).toContain("mt-4");
  });

  // Resolved on the kit board: pill shape (1ก) and tinted+bordered fill (3ก)
  // kept as-is; only the density moved (2ข), to give Thai vowels and tone
  // marks room above and below the baseline.
  it("uses the comfortable density, not the tight box", () => {
    render(<Badge>density</Badge>);
    const className = screen.getByText("density").className;
    expect(className).toContain("px-2.5");
    expect(className).toContain("py-1");
  });

  it("keeps the pill shape", () => {
    render(<Badge>shape</Badge>);
    expect(screen.getByText("shape").className).toContain("rounded-full");
  });

  it.each([
    ["outline", ["border-border", "text-foreground"]],
    ["neutral", ["bg-muted", "text-muted-foreground"]],
    ["accent", ["bg-accent", "text-accent-foreground"]],
    ["warning", ["bg-warning/10", "text-foreground"]],
    ["success", ["bg-success/10", "text-foreground"]],
  ] as const)("variant=%s applies its signature token classes", (variant, tokens) => {
    render(<Badge variant={variant}>v-{variant}</Badge>);
    const el = screen.getByText(`v-${variant}`);
    for (const token of tokens) {
      expect(el.className).toContain(token);
    }
  });

  it("never emits a numbered Tailwind palette class on any variant", () => {
    const numberedPalette =
      /\b(bg|text|border)-(amber|orange|yellow|green|emerald|red|stone|gray|slate|zinc|neutral)-\d{2,3}\b/;
    const variants = ["outline", "neutral", "accent", "warning", "success"] as const;

    for (const variant of variants) {
      render(<Badge variant={variant}>numbered-{variant}</Badge>);
      const el = screen.getByText(`numbered-${variant}`);
      expect(el.className).not.toMatch(numberedPalette);
    }
  });
});
