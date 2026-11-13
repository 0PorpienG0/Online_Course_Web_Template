// @vitest-environment jsdom
//
// Phase 5 — PlayerChip primitive tests (player-watch-redesign grill Q6,
// LOCKED). This is the shared "quiet chip" shell that three real call sites
// (WatchBudgetChip, the F21 save-failure chip, the Fix-2 "tap to unmute"
// chip — all in features/player|video-protect) now render through.
//
// Behavioral contract under test, not pixel-exact:
//   - passive (default) renders a non-interactive `role="status"`
//     `aria-live="polite"` element, pointer-events-none.
//   - interactive renders a real `<button>`, still role="status"/aria-live,
//     but pointer-events-auto with a working onClick.
//   - all 3 variants (v1/v2/v3) render without throwing and stay inside the
//     --player-* token tier — never a hardcoded hex or a bare black/white
//     fill (the very thing this promotion tokenizes away).

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PlayerChip, resolvePlayerChipVariant, type PlayerChipVariant } from "./player-chip";

afterEach(cleanup);

const VARIANTS: PlayerChipVariant[] = ["v1", "v2", "v3"];

describe("PlayerChip — passive mode", () => {
  it("renders a non-interactive status element by default", () => {
    render(<PlayerChip data-testid="chip">Hello</PlayerChip>);
    const node = screen.getByTestId("chip");
    expect(node.tagName).not.toBe("BUTTON");
    expect(node).toHaveAttribute("role", "status");
    expect(node).toHaveAttribute("aria-live", "polite");
    expect(node.className).toContain("pointer-events-none");
  });

  it("renders the given children", () => {
    render(<PlayerChip data-testid="chip">Trouble saving your progress</PlayerChip>);
    expect(screen.getByTestId("chip")).toHaveTextContent(
      "Trouble saving your progress",
    );
  });
});

describe("PlayerChip — interactive mode", () => {
  it("renders a real <button> with role=status/aria-live still intact", () => {
    render(
      <PlayerChip interactive data-testid="chip" onClick={() => {}}>
        Tap to unmute
      </PlayerChip>,
    );
    const node = screen.getByTestId("chip");
    expect(node.tagName).toBe("BUTTON");
    expect(node).toHaveAttribute("type", "button");
    expect(node).toHaveAttribute("role", "status");
    expect(node).toHaveAttribute("aria-live", "polite");
    expect(node.className).toContain("pointer-events-auto");
  });

  it("fires the provided onClick when clicked", () => {
    const onClick = vi.fn();
    render(
      <PlayerChip interactive data-testid="chip" onClick={onClick}>
        Tap to unmute
      </PlayerChip>,
    );
    fireEvent.click(screen.getByTestId("chip"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("PlayerChip — variants", () => {
  it.each(VARIANTS)("renders variant %s without throwing", (variant) => {
    expect(() =>
      render(
        <PlayerChip variant={variant} data-testid={`chip-${variant}`}>
          Some text
        </PlayerChip>,
      ),
    ).not.toThrow();
    expect(screen.getByTestId(`chip-${variant}`)).toBeInTheDocument();
  });

  it.each(VARIANTS)(
    "variant %s stays inside --player-* tokens (no hex, no bare black/white fill)",
    (variant) => {
      render(
        <PlayerChip variant={variant} data-testid={`chip-${variant}`}>
          Some text
        </PlayerChip>,
      );
      const className = screen.getByTestId(`chip-${variant}`).className;
      expect(className).not.toMatch(/#[0-9a-fA-F]{3,8}/);
      expect(className).not.toMatch(/\bbg-black\b/);
      expect(className).not.toMatch(/\bbg-white\b/);
      expect(className).not.toMatch(/\btext-white\b/);
      expect(className).toMatch(/player-/);
    },
  );

  it("defaults to v1 when no variant prop is given", () => {
    render(<PlayerChip data-testid="chip">text</PlayerChip>);
    const withDefault = screen.getByTestId("chip").className;
    cleanup();
    render(
      <PlayerChip variant="v1" data-testid="chip">
        text
      </PlayerChip>,
    );
    const withExplicitV1 = screen.getByTestId("chip").className;
    expect(withDefault).toBe(withExplicitV1);
  });

  it("only shows the icon slot on the variant(s) that turn it on (v3)", () => {
    render(
      <PlayerChip variant="v3" data-testid="chip" icon={<span data-testid="icon" />}>
        text
      </PlayerChip>,
    );
    expect(screen.getByTestId("icon")).toBeInTheDocument();
  });
});

describe("resolvePlayerChipVariant", () => {
  it("defaults to v1 for null/undefined/garbage input", () => {
    expect(resolvePlayerChipVariant(null)).toBe("v1");
    expect(resolvePlayerChipVariant(undefined)).toBe("v1");
    expect(resolvePlayerChipVariant("bogus")).toBe("v1");
    expect(resolvePlayerChipVariant("")).toBe("v1");
  });

  it("passes through recognized values", () => {
    expect(resolvePlayerChipVariant("v1")).toBe("v1");
    expect(resolvePlayerChipVariant("v2")).toBe("v2");
    expect(resolvePlayerChipVariant("v3")).toBe("v3");
  });
});
