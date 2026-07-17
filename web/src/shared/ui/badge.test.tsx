// @vitest-environment jsdom
//
// Badge — the locked primitive.
//
// It was DECIDED in the kit-board grill ("generic shared/ui/badge.tsx keyed to
// visual intent, never domain state") and then never built, while the process
// notes went on describing it as already locked and reusable. Two things were
// independently about to grow their own pill — the admin course tree's "Draft"
// chip (which did, inline) and the sidebar's account footer — which is exactly
// the promotion test: two or more places would re-decide it, so it is a
// primitive.
//
// The rule these tests exist to hold: the badge is keyed to a VISUAL INTENT and
// never learns domain state. It must not know what "draft" or "teacher" means.
// The moment it grows a `role` or `status` prop, every new domain concept has to
// come back and edit it, and the mapping ends up in the one file that should be
// most reusable. Callers own the mapping; the badge owns the look.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Badge } from "./badge";

describe("Badge", () => {
  it("renders its children", () => {
    render(<Badge>Draft</Badge>);

    expect(screen.getByText("Draft")).toBeInTheDocument();
  });

  it("is neutral by default — the common case recedes", () => {
    render(<Badge>ผู้เรียน</Badge>);

    expect(screen.getByText("ผู้เรียน")).toHaveAttribute("data-intent", "neutral");
  });

  it("carries the requested visual intent", () => {
    render(<Badge intent="accent">Draft</Badge>);

    expect(screen.getByText("Draft")).toHaveAttribute("data-intent", "accent");
  });

  it("renders intents distinguishably — a badge that looks identical either way is not a badge", () => {
    const { rerender } = render(<Badge intent="neutral">x</Badge>);
    const neutral = screen.getByText("x").className;

    rerender(<Badge intent="accent">x</Badge>);
    const accent = screen.getByText("x").className;

    expect(neutral).not.toEqual(accent);
  });

  it("spends ember on the accent intent only — DESIGN.md's one accent, used rarely", () => {
    const { rerender } = render(<Badge intent="accent">x</Badge>);
    expect(screen.getByText("x").className).toEqual(expect.stringContaining("ember"));

    rerender(<Badge intent="neutral">x</Badge>);
    expect(screen.getByText("x").className).not.toEqual(expect.stringContaining("ember"));

    rerender(<Badge intent="warning">x</Badge>);
    expect(screen.getByText("x").className).not.toEqual(expect.stringContaining("ember"));

    rerender(<Badge intent="error">x</Badge>);
    expect(screen.getByText("x").className).not.toEqual(expect.stringContaining("ember"));
  });

  it("carries the warning intent — Security Tone's 'expected limit, not a failure'", () => {
    render(<Badge intent="warning">x</Badge>);

    const badge = screen.getByText("x");
    expect(badge).toHaveAttribute("data-intent", "warning");
    expect(badge.className).toEqual(expect.stringContaining("text-warning"));
  });

  it("carries the error intent, reusing the app-wide destructive token", () => {
    render(<Badge intent="error">x</Badge>);

    const badge = screen.getByText("x");
    expect(badge).toHaveAttribute("data-intent", "error");
    expect(badge.className).toEqual(expect.stringContaining("text-destructive"));
  });

  it("accepts a caller's className without dropping its own", () => {
    render(<Badge className="ml-2">x</Badge>);

    const badge = screen.getByText("x");
    expect(badge.className).toEqual(expect.stringContaining("ml-2"));
    expect(badge.className).toEqual(expect.stringContaining("rounded-full"));
  });

  // Thai clips where Latin does not — MEASURED (headless Chromium, canvas
  // TextMetrics, real webfonts), not assumed. At 12px/500 in the real sans
  // stack, "ผู้ดูแลระบบ" inks 14px (ผู้ stacks a vowel below while the tone mark
  // rides above) against leading-none's 12px box: a 2px clip. The identical
  // badge in Latin inks 11px and fits — which is precisely how this ships
  // unnoticed in a Thai-first app built by Latin-reading eyes.
  it("never uses leading-none — Thai vowel and tone marks clip in a 12px box", () => {
    render(<Badge>ผู้ดูแลระบบ</Badge>);

    expect(screen.getByText("ผู้ดูแลระบบ").className).not.toEqual(
      expect.stringContaining("leading-none"),
    );
  });
});
