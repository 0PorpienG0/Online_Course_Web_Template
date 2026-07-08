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
});
