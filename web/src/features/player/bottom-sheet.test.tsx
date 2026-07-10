// @vitest-environment jsdom
//
// BottomSheet component tests.
//
// The BottomSheet portals to document.body to escape the @container/player
// overflow-hidden clip. It renders a scrim and an inset, four-corner-rounded
// card (styled to match the desktop popover) that slides up from the viewport
// bottom over the scrim.
//
// Test plan:
//   BS1 — renders nothing when open=false.
//   BS2 — when open=true, content renders into document.body portal (not RTL container).
//   BS3 — dialog has aria-modal="true" and role="dialog".
//   BS4 — renders a scrim; clicking it calls onClose; clicking inside sheet does NOT.
//   BS5 — Escape key calls onClose while open; not while closed.
//   BS7 — body scroll lock: overflow hidden while open, restored on close.
//   BS8 — focus returns to trigger element on close.
//   BS9 — exit animation: card stays mounted after open=false, unmounts on transitionend.
//   BS12 — shell scrim signal: dispatches "shell:scrim" CustomEvent on window
//          (active:true on open, active:false on close/unmount).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { BottomSheet } from "./bottom-sheet";

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Reset body overflow before each test so scroll-lock assertions are clean.
  document.body.style.overflow = "";
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // Always restore body overflow to avoid leaking between tests.
  document.body.style.overflow = "";
});

// ===========================================================================
// BS1 — renders nothing when open=false
// ===========================================================================

describe("BottomSheet — closed state (BS1)", () => {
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

// ===========================================================================
// BS2 — portal renders into document.body, not RTL container
// ===========================================================================

describe("BottomSheet — portal (BS2)", () => {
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

// ===========================================================================
// BS3 — dialog ARIA attributes
// ===========================================================================

describe("BottomSheet — ARIA attributes (BS3)", () => {
  it("has role='dialog' and aria-modal='true'", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="My Sheet">
        <span>content</span>
      </BottomSheet>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("dialog has an accessible name from the title prop", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Speed Settings">
        <span>content</span>
      </BottomSheet>,
    );
    // The dialog must have an accessible name — either via aria-label or
    // aria-labelledby pointing to the rendered title heading.
    const dialog = screen.getByRole("dialog", { name: /Speed Settings/i });
    expect(dialog).toBeInTheDocument();
  });
});

// ===========================================================================
// BS4 — scrim click calls onClose; click inside sheet does NOT
// ===========================================================================

describe("BottomSheet — scrim dismissal (BS4)", () => {
  it("clicking the scrim calls onClose once", () => {
    const onClose = vi.fn();
    render(
      <BottomSheet open={true} onClose={onClose} title="Sheet">
        <p>inner</p>
      </BottomSheet>,
    );
    const scrim = screen.getByTestId("sheet-scrim");
    fireEvent.click(scrim);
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

// ===========================================================================
// BS5 — Escape key calls onClose
// ===========================================================================

describe("BottomSheet — Escape key (BS5)", () => {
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

// ===========================================================================
// BS7 — body scroll lock while open, restored on close
// ===========================================================================

describe("BottomSheet — body scroll lock (BS7)", () => {
  it("sets document.body overflow to 'hidden' while open", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("restores body overflow to '' after rerendering with open=false", () => {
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

// ===========================================================================
// BS8 — focus returns to trigger on close
// ===========================================================================

describe("BottomSheet — focus return (BS8)", () => {
  it("returns focus to the element that was focused when the sheet opened", () => {
    // Create a trigger button in the document and focus it.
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

    // While open, focus moves into the sheet.
    // Close the sheet by rerendering with open=false.
    rerender(
      <BottomSheet open={false} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );

    // Focus should return to the trigger.
    expect(document.activeElement).toBe(trigger);

    // Cleanup.
    document.body.removeChild(trigger);
  });
});

// ===========================================================================
// BS9 — exit animation: card stays mounted until the slide-out finishes
// ===========================================================================

describe("BottomSheet — exit animation (BS9)", () => {
  it("keeps the dialog mounted after open=false, then unmounts on transitionend", () => {
    const { rerender } = render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    const dialog = screen.getByRole("dialog");

    // Close: the dialog must remain in the DOM so the slide-out can play.
    rerender(
      <BottomSheet open={false} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Once the slide-out transition ends, the dialog unmounts.
    fireEvent.transitionEnd(dialog);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ===========================================================================
// BS10 — card disables text selection (bug 2)
//
// The sheet portals to document.body, escaping the player frame's select-none,
// so iOS long-press could still select label text / pop the callout on it. The
// card must stamp its own select-none.
// ===========================================================================

describe("BottomSheet — disables text selection on the card (BS10)", () => {
  it("the dialog card carries select-none", () => {
    render(
      <BottomSheet open={true} onClose={vi.fn()} title="Sheet">
        <p>content</p>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog").className).toContain("select-none");
  });
});

// ===========================================================================
// BS11 — Tab-key focus trap (L3)
//
// Without a trap, Tab past the last focusable descendant (or Shift+Tab past
// the first) escapes the dialog into the page behind the scrim.
// ===========================================================================

describe("BottomSheet — Tab focus trap (BS11)", () => {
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
    expect(document.activeElement).toBe(last);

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
    expect(document.activeElement).toBe(first);

    await user.tab({ shift: true });

    expect(document.activeElement).toBe(last);
  });
});

// ===========================================================================
// BS12 — shell scrim signal: "shell:scrim" CustomEvent on window
//
// The native Android shell recolors the status/nav bars to match the sheet's
// gray scrim by listening for this event on window. The web app stays
// Capacitor-free — it just dispatches a plain DOM CustomEvent.
// ===========================================================================

describe("BottomSheet — shell scrim signal (BS12)", () => {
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

    // Start listening only after the initial open, so we isolate the close signal.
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
