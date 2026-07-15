// @vitest-environment jsdom
//
// H6 — Button size ladder touch-target bump. Every `size` variant's
// height/size token must clear (or move toward) a 44px comfortable touch
// target: default 32->40, xs 24->28, sm 28->32, lg 36->44, icon 32->40,
// icon-xs 24->28, icon-sm 28->32, icon-lg 36->44. This test pins the NEW
// tokens on each variant so a future regression can't silently shrink them
// back down.

import { describe, it, expect } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { Button } from "./button";

afterEach(() => {
  cleanup();
});

describe("Button size variants — touch-target tokens", () => {
  it.each([
    ["default", "h-10"],
    ["xs", "h-7"],
    ["sm", "h-8"],
    ["lg", "h-11"],
    ["icon", "size-10"],
    ["icon-xs", "size-7"],
    ["icon-sm", "size-8"],
    ["icon-lg", "size-11"],
  ] as const)("size=%s has token %s", (size, token) => {
    render(<Button size={size}>x</Button>);
    expect(screen.getByRole("button")).toHaveClass(token);
  });

  // The 40px-vs-44px conflict was settled by splitting on input device rather
  // than by picking one number: the mouse keeps the 40px visual, and a finger
  // gets DESIGN.md's 44px floor. jsdom can't evaluate the `pointer: coarse`
  // media query, so this pins the class — the rule's presence in the emitted
  // CSS is what actually makes it work.
  it.each([
    ["default", "pointer-coarse:h-11"],
    ["icon", "pointer-coarse:size-11"],
  ] as const)("size=%s reaches the 44px touch floor on coarse pointers", (size, token) => {
    render(<Button size={size}>x</Button>);
    expect(screen.getByRole("button")).toHaveClass(token);
  });

  it("leaves the compact sizes alone — bumping them would flatten the ladder", () => {
    for (const size of ["xs", "sm"] as const) {
      cleanup();
      render(<Button size={size}>x</Button>);
      expect(screen.getByRole("button").className).not.toContain("pointer-coarse:");
    }
  });
});

describe("Button focus ring", () => {
  // Focus option ง: a 1px full-strength ember ring, no halo. The previous
  // 3px/50%-opacity ring read as a muddy wash rather than a deliberate line.
  it("uses a thin, full-strength ring rather than a translucent halo", () => {
    render(<Button>x</Button>);
    const className = screen.getByRole("button").className;
    expect(className).toContain("focus-visible:ring-1");
    expect(className).toContain("focus-visible:ring-ring");
    expect(className).not.toContain("focus-visible:ring-3");
    expect(className).not.toContain("focus-visible:ring-ring/50");
  });

  it("still shows a focus ring at all — never removed without a replacement", () => {
    render(<Button>x</Button>);
    expect(screen.getByRole("button").className).toContain("focus-visible:ring");
  });
});
