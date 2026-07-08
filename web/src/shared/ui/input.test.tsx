// @vitest-environment jsdom
//
// Input — shared text input. iOS Safari auto-zooms on focus when a form
// control's font-size is < 16px, so the base className must carry
// `text-base` (16px) on mobile and only drop to `text-sm` (14px) at >=sm.
// Also pins the 40px (`h-10`) touch-target height (raised from the old 36px
// `h-9`).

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
});
