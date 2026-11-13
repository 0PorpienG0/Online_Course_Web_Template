// @vitest-environment jsdom
//
// Input — shared text input. iOS Safari auto-zooms on focus when a form
// control's font-size is < 16px, so the base className must carry
// `text-base` (16px) on mobile and only drop to `text-sm` (14px) at >=sm.
// Also pins the touch-target height: 40px (`h-10`) on a mouse, raised from the
// old 36px `h-9`, and 44px on coarse pointers to meet DESIGN.md's touch floor
// without changing the desktop visual.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Input } from "./input";

describe("Input", () => {
  it("uses a 16px mobile font-size that steps down to 14px at sm and up", () => {
    render(<Input placeholder="Email" />);
    const input = screen.getByPlaceholderText("Email");
    expect(input.className).toContain("text-base");
    expect(input.className).toContain("sm:text-sm");
  });

  it("uses the 40px touch-target height", () => {
    render(<Input placeholder="Email" />);
    const input = screen.getByPlaceholderText("Email");
    expect(input.className).toContain("h-10");
  });

  it("reaches the 44px touch floor on coarse pointers", () => {
    render(<Input placeholder="Email" />);
    expect(screen.getByPlaceholderText("Email").className).toContain(
      "pointer-coarse:h-11"
    );
  });

  it("uses the thin, full-strength focus ring rather than a translucent halo", () => {
    render(<Input placeholder="Email" />);
    const className = screen.getByPlaceholderText("Email").className;
    expect(className).toContain("focus-visible:ring-1");
    expect(className).not.toContain("focus-visible:ring-ring/50");
  });

  it("keeps the page-coloured fill — the contrast fix is deferred to Forms", () => {
    // Deliberate: DESIGN.md defers the --input/--border 1.23:1 failure to the
    // Forms phase, and the kit board's fill axis was resolved as "no change"
    // (option 1ก). If a later phase gives the input a distinct fill, this
    // expectation is the one to delete — knowingly, not by accident.
    render(<Input placeholder="Email" />);
    expect(screen.getByPlaceholderText("Email").className).toContain("bg-background");
  });
});
