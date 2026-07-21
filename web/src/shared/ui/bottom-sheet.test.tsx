// @vitest-environment jsdom
//
// shared/ui BottomSheet — the machinery promoted out of
// features/player/bottom-sheet.tsx (portal, mount-vs-visible slide dance,
// scroll lock, focus trap, Escape) with the player's dark chrome stripped out.
// The player keeps its own hex-styled wrapper around this component; the
// account-footer (sidebar) consumer opts into the 8a history behaviour this
// file also covers.
//
// Test plan:
//   Machinery (ported 1:1 from the player test's contract):
//     SB1  — renders nothing when open=false.
//   SB2  — portal renders into document.body, not the RTL container.
//   SB3  — role="dialog", aria-modal="true", named via `title`.
//   SB3b — named via `labelledBy` instead, and the built-in heading is skipped.
//   SB4  — scrim click calls onClose; click inside the card does not.
//   SB5  — Escape calls onClose while open, not while closed.
//   SB7  — body scroll lock while open, restored on close and on unmount.
//   SB8  — focus returns to the trigger element on close.
//   SB9  — exit animation: stays mounted after open=false, unmounts on
//          transitionend.
//   SB11 — Tab / Shift+Tab focus trap.
//
//   Skin parameterization:
//     SK1 — a passed `className` reaches the card.
//     SK2 — the default skin carries no player hex (no literal color, no
//           forced font-family) — tokens or nothing.
//     SK3 — a passed `scrimClassName` reaches the scrim.
//
//   Promoted machinery — the "shell:scrim" CustomEvent:
//     SC1 — dispatches active:true on open, active:false on close/unmount,
//           and nothing truthy when initially rendered closed. This was the
//           player's own signal (BS12 in the old suite); it moved here
//           because a native shell dimming its status bar to match a scrim
//           is a fact about sheets-with-scrims, not about the player.
//
//   SSR safety:
//     SSR1 — does not throw when rendered where `document` is unavailable,
//            open or closed (the early-return guard the render body leads
//            with).
//
//   8a — opt-in synthetic history entry:
//     H1 — pushHistoryOnOpen=false (default): opening pushes nothing.
//     H2 — pushHistoryOnOpen=true: opening pushes exactly one history entry.
//     H3 — a popstate closes the sheet (onClose) and does NOT call
//          history.back() again — the no-loop guarantee.
//     H4 — an in-place dismiss (Escape) pops the pushed entry exactly once.
//     H5 — an in-place dismiss (scrim click) pops the pushed entry exactly once.
//     H6 — unmounting while still open (no popstate seen) pops the entry once.
//     H7 — a new `onClose` identity on re-render (the common inline-arrow-fn
//          call site) does not re-push the entry while the sheet stays open.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { BottomSheet } from "./bottom-sheet";

beforeEach(() => {
  document.body.style.overflow = "";
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.style.overflow = "";
});

// ===========================================================================
// Machinery
// ===========================================================================

describe("BottomSheet — closed state (SB1)", () => {
  it("renders nothing when open is false", () => {
    render(
      <BottomSheet open={false} onClose={vi.fn()}>
        <p>Hidden content</p>
      </BottomSheet>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Hidden content")).toBeNull();
  });
});

describe("BottomSheet — portal (SB2)", () => {
  it("when open, dialog is in document.body but NOT in the RTL render container", () => {
    const { container } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Test Sheet">
        <p>Sheet content</p>
      </BottomSheet>,
    );
    const dialog = screen.getByRole("dialog");
    expect(document.body.contains(dialog)).toBe(true);
    expect(container.contains(dialog)).toBe(false);
    expect(screen.getByText("Sheet content")).toBeInTheDocument();
  });
});

describe("BottomSheet — ARIA attributes (SB3)", () => {
  it("has role='dialog' and aria-modal='true'", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="My Sheet">
        <span>content</span>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
  });

  it("dialog has an accessible name from the title prop", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Speed Settings">
        <span>content</span>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog", { name: /Speed Settings/i })).toBeInTheDocument();
  });

  it("labelledBy names the dialog directly and skips the built-in heading (SB3b)", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} labelledBy="external-heading">
        <h2 id="external-heading">Account</h2>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog", { name: "Account" })).toBeInTheDocument();
    // No second, built-in heading was rendered alongside the caller's own.
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });
});

describe("BottomSheet — scrim dismissal (SB4)", () => {
  it("clicking the scrim calls onClose once", () => {
    const onClose = vi.fn();
    render(
      <BottomSheet open={true} onClose={onClose} title="Sheet">
        <p>inner</p>
      </BottomSheet>,
    );
    fireEvent.click(screen.getByTestId("sheet-scrim"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("clicking inside the sheet content does NOT call onClose", () => {
    const onClose = vi.fn();
    render(
      <BottomSheet open={true} onClose={onClose} title="Sheet">
        <button>Inner button</button>
      </BottomSheet>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Inner button" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("BottomSheet — Escape key (SB5)", () => {
  it("Escape key calls onClose once while open", () => {
    const onClose = vi.fn();
    render(
      <BottomSheet open={true} onClose={onClose} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape key does NOT call onClose while closed", () => {
    const onClose = vi.fn();
    render(
      <BottomSheet open={false} onClose={onClose}>
        <p>content</p>
      </BottomSheet>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("BottomSheet — body scroll lock (SB7)", () => {
  it("sets document.body overflow to 'hidden' while open, restores on close", () => {
    const { rerender } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(document.body.style.overflow).toBe("hidden");

    rerender(
      <BottomSheet open={false} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(document.body.style.overflow).toBe("");
  });

  it("restores body overflow to '' on unmount", () => {
    const { unmount } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("");
  });
});

describe("BottomSheet — focus return (SB8)", () => {
  it("returns focus to the element that was focused when the sheet opened", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Open Sheet";
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { rerender } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    rerender(
      <BottomSheet open={false} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(document.activeElement).toBe(trigger);
    document.body.removeChild(trigger);
  });
});

describe("BottomSheet — exit animation (SB9)", () => {
  it("keeps the dialog mounted after open=false, then unmounts on transitionend", () => {
    const { rerender } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    const dialog = screen.getByRole("dialog");

    rerender(
      <BottomSheet open={false} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.transitionEnd(dialog);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("BottomSheet — Tab focus trap (SB11)", () => {
  it("wraps Tab from the last focusable element to the first", async () => {
    const user = userEvent.setup();
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <button>First</button>
        <button>Last</button>
      </BottomSheet>,
    );
    const first = screen.getByRole("button", { name: "First" });
    const last = screen.getByRole("button", { name: "Last" });
    last.focus();
    await user.tab();
    expect(document.activeElement).toBe(first);
  });

  it("wraps Shift+Tab from the first focusable element to the last", async () => {
    const user = userEvent.setup();
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <button>First</button>
        <button>Last</button>
      </BottomSheet>,
    );
    const first = screen.getByRole("button", { name: "First" });
    const last = screen.getByRole("button", { name: "Last" });
    first.focus();
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(last);
  });
});

// ===========================================================================
// Skin parameterization
// ===========================================================================

describe("BottomSheet — skin (SK1, SK2)", () => {
  it("a passed className reaches the card", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet" className="account-footer-skin">
        <p>content</p>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog").className).toContain("account-footer-skin");
  });

  it("the default skin carries no player hex — no literal hex color, no forced font-family", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(dialog.className.toLowerCase()).not.toContain("roboto");
    // The player skin pins a font stack via inline style to survive the
    // portal escaping its ancestor's font scope. The shared default must not
    // do this — it inherits whatever font the consumer's tree provides.
    expect(dialog.style.fontFamily).toBe("");
  });

  it("a passed scrimClassName reaches the scrim (SK3)", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet" scrimClassName="scrim-skin">
        <p>content</p>
      </BottomSheet>,
    );
    expect(screen.getByTestId("sheet-scrim").className).toContain("scrim-skin");
  });

  it("the default scrim carries no player hex — bg-black/30 is a default value, not a fixed one", () => {
    // The scrim's own dim tone is skin, same as the card: a dark chrome and a
    // light design-system sheet don't have to agree on it. This only proves
    // the class list is genuinely a mergeable default (via `cn`/twMerge), not
    // that the tone is literally colorless — `bg-black/30` is a reasonable
    // out-of-the-box default, same as the player's own value.
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet" scrimClassName="bg-red-500">
        <p>content</p>
      </BottomSheet>,
    );
    const scrim = screen.getByTestId("sheet-scrim");
    expect(scrim.className).toContain("bg-red-500");
    expect(scrim.className).not.toContain("bg-black/30");
  });
});

// ===========================================================================
// Promoted machinery — the "shell:scrim" CustomEvent
// ===========================================================================

describe("BottomSheet — shell scrim signal (SC1)", () => {
  it("dispatches shell:scrim with active:true when rendered open", () => {
    const events: boolean[] = [];
    const handler = (e: Event) => events.push((e as CustomEvent).detail.active);
    window.addEventListener("shell:scrim", handler);

    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );

    expect(events).toContain(true);
    window.removeEventListener("shell:scrim", handler);
  });

  it("dispatches shell:scrim with active:false when rerendered to closed", () => {
    const events: boolean[] = [];
    const handler = (e: Event) => events.push((e as CustomEvent).detail.active);

    const { rerender } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );

    window.addEventListener("shell:scrim", handler);

    rerender(
      <BottomSheet open={false} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );

    expect(events).toContain(false);
    window.removeEventListener("shell:scrim", handler);
  });

  it("dispatches shell:scrim with active:false when unmounted while open", () => {
    const events: boolean[] = [];
    const handler = (e: Event) => events.push((e as CustomEvent).detail.active);

    const { unmount } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );

    window.addEventListener("shell:scrim", handler);
    unmount();

    expect(events).toContain(false);
    window.removeEventListener("shell:scrim", handler);
  });

  it("does NOT dispatch a truthy shell:scrim event when initially rendered closed", () => {
    const events: boolean[] = [];
    const handler = (e: Event) => events.push((e as CustomEvent).detail.active);
    window.addEventListener("shell:scrim", handler);

    render(
      <BottomSheet open={false} onClose={vi.fn()}>
        <p>Hidden content</p>
      </BottomSheet>,
    );

    expect(events).not.toContain(true);
    window.removeEventListener("shell:scrim", handler);
  });
});

// ===========================================================================
// SSR safety
// ===========================================================================

describe("BottomSheet — SSR safety (SSR1)", () => {
  it("does not throw via the server renderer when document is unavailable, open or closed", async () => {
    // Vitest's jsdom environment defines a global `document` for the whole
    // file, so the render-body guard (`typeof document === "undefined"`)
    // never trips under a normal RTL render. Delete the global for the
    // duration of this one assertion to actually exercise that branch, and
    // use react-dom/server's string renderer — the real-world caller of this
    // path — since it needs no DOM at all.
    const { renderToStaticMarkup } = await import("react-dom/server");
    const originalDocument = globalThis.document;
    // @ts-expect-error — simulate a true server environment.
    delete globalThis.document;
    try {
      expect(() =>
        renderToStaticMarkup(
          <BottomSheet open={false} onClose={() => {}}>
            <p>content</p>
          </BottomSheet>,
        ),
      ).not.toThrow();
      expect(() =>
        renderToStaticMarkup(
          <BottomSheet open={true} onClose={() => {}} title="Sheet">
            <p>content</p>
          </BottomSheet>,
        ),
      ).not.toThrow();
    } finally {
      globalThis.document = originalDocument;
    }
  });
});

// ===========================================================================
// 8a — opt-in synthetic history entry
// ===========================================================================

describe("BottomSheet — history opt-in defaults OFF (H1)", () => {
  it("does not touch history when pushHistoryOnOpen is not passed", () => {
    const pushSpy = vi.spyOn(window.history, "pushState");
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(pushSpy).not.toHaveBeenCalled();
  });
});

describe("BottomSheet — history push on open (H2)", () => {
  it("pushes exactly one synthetic entry when pushHistoryOnOpen is true", () => {
    const pushSpy = vi.spyOn(window.history, "pushState");
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );
    expect(pushSpy).toHaveBeenCalledTimes(1);
  });
});

describe("BottomSheet — popstate closes without looping (H3)", () => {
  it("a popstate calls onClose exactly once and does not call history.back()", () => {
    const onClose = vi.fn();
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(
      <BottomSheet open={true} onClose={onClose} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );

    window.dispatchEvent(new PopStateEvent("popstate"));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(backSpy).not.toHaveBeenCalled();
  });
});

describe("BottomSheet — in-place dismiss pops the entry exactly once (H4, H5)", () => {
  it("Escape pops the pushed entry exactly once", () => {
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onClose = vi.fn();
    const { rerender } = render(
      <BottomSheet open={true} onClose={onClose} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    // The caller reacts to onClose by flipping `open` to false — same as any
    // controlled-component dismissal.
    rerender(
      <BottomSheet open={false} onClose={onClose} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );

    expect(backSpy).toHaveBeenCalledTimes(1);
  });

  it("a scrim click pops the pushed entry exactly once", () => {
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onClose = vi.fn();
    const { rerender } = render(
      <BottomSheet open={true} onClose={onClose} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );

    fireEvent.click(screen.getByTestId("sheet-scrim"));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <BottomSheet open={false} onClose={onClose} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );

    expect(backSpy).toHaveBeenCalledTimes(1);
  });
});

describe("BottomSheet — unmount-while-open pops the entry once (H6)", () => {
  it("unmounting without a prior popstate calls history.back() exactly once", () => {
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { unmount } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );
    unmount();
    expect(backSpy).toHaveBeenCalledTimes(1);
  });
});

describe("BottomSheet — stable across onClose identity churn (H7)", () => {
  it("a new onClose function on re-render while still open does not re-push", () => {
    const pushSpy = vi.spyOn(window.history, "pushState");
    const { rerender } = render(
      <BottomSheet open={true} onClose={() => {}} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );
    expect(pushSpy).toHaveBeenCalledTimes(1);

    // Re-render with a brand-new inline onClose — the common real-world call
    // site shape (`onClose={() => setOpen(false)}`) — while `open` is
    // unchanged. Must not push a second entry.
    rerender(
      <BottomSheet open={true} onClose={() => {}} title="Sheet" pushHistoryOnOpen>
        <p>content</p>
      </BottomSheet>,
    );
    expect(pushSpy).toHaveBeenCalledTimes(1);
  });
});
