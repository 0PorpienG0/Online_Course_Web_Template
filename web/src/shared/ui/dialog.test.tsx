// @vitest-environment jsdom
//
// Dialog — generic accessible modal. Reuses the a11y scaffolding proven out in
// features/player/bottom-sheet.tsx (portal to document.body, role="dialog",
// aria-modal, Escape-to-close, Tab focus-trap, save/restore focus, scroll
// lock) but renders as a simple centered modal with shadcn tokens instead of
// the player's bottom-sheet chrome.

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { Dialog } from "./dialog";

afterEach(() => {
  cleanup();
  // Restore fullscreenElement back to a configurable null so tests don't leak
  // fullscreen state into each other.
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    value: null,
  });
});

describe("Dialog", () => {
  it("renders nothing when open is false", () => {
    render(
      <Dialog open={false} onClose={() => {}}>
        <p>Hello</p>
      </Dialog>
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders children and role=dialog with aria-modal=true when open", () => {
    render(
      <Dialog open={true} onClose={() => {}}>
        <p>Hello world</p>
      </Dialog>
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("Hello world")).toBeInTheDocument();
  });

  it("labels the dialog with the title prop", () => {
    render(
      <Dialog open={true} onClose={() => {}} title="Edit Chapter">
        <p>Body</p>
      </Dialog>
    );
    expect(screen.getByRole("dialog", { name: "Edit Chapter" })).toBeInTheDocument();
  });

  it("calls onClose on Escape key press", () => {
    const onClose = vi.fn();
    render(
      <Dialog open={true} onClose={onClose}>
        <p>Body</p>
      </Dialog>
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when the scrim is clicked", () => {
    const onClose = vi.fn();
    render(
      <Dialog open={true} onClose={onClose}>
        <p>Body</p>
      </Dialog>
    );
    fireEvent.click(screen.getByTestId("dialog-scrim"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not call onClose when clicking inside the dialog panel", () => {
    const onClose = vi.fn();
    render(
      <Dialog open={true} onClose={onClose}>
        <p>Body content</p>
      </Dialog>
    );
    fireEvent.click(screen.getByText("Body content"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("moves focus into the dialog when opened", async () => {
    render(
      <Dialog open={true} onClose={() => {}} title="Focus test">
        <p>Body</p>
      </Dialog>
    );
    const dialog = screen.getByRole("dialog");
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });
  });

  it("restores focus to the previously-focused trigger element after closing", async () => {
    function Wrapper({ open }: { open: boolean }) {
      return (
        <div>
          <button>Trigger</button>
          <Dialog open={open} onClose={() => {}} title="Restore test">
            <p>Body</p>
          </Dialog>
        </div>
      );
    }

    const { rerender } = render(<Wrapper open={false} />);
    const trigger = screen.getByText("Trigger");
    act(() => {
      trigger.focus();
    });
    expect(document.activeElement).toBe(trigger);

    rerender(<Wrapper open={true} />);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    rerender(<Wrapper open={false} />);
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("portals to document.body when not fullscreen", () => {
    const fsEl = document.createElement("div");
    document.body.appendChild(fsEl);

    render(
      <Dialog open={true} onClose={() => {}}>
        <p>Body</p>
      </Dialog>
    );

    const dialog = screen.getByRole("dialog");
    expect(fsEl.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);

    fsEl.remove();
  });

  it("portals into document.fullscreenElement when it is set at open time", () => {
    const fsEl = document.createElement("div");
    document.body.appendChild(fsEl);
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: fsEl,
    });

    render(
      <Dialog open={true} onClose={() => {}}>
        <p>Body</p>
      </Dialog>
    );

    const dialog = screen.getByRole("dialog");
    expect(fsEl.contains(dialog)).toBe(true);

    fsEl.remove();
  });

  it("re-targets body -> fsEl -> body on fullscreenchange while open", () => {
    const fsEl = document.createElement("div");
    document.body.appendChild(fsEl);

    render(
      <Dialog open={true} onClose={() => {}}>
        <p>Body</p>
      </Dialog>
    );

    let dialog = screen.getByRole("dialog");
    expect(document.body.contains(dialog)).toBe(true);
    expect(fsEl.contains(dialog)).toBe(false);

    act(() => {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        value: fsEl,
      });
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    dialog = screen.getByRole("dialog");
    expect(fsEl.contains(dialog)).toBe(true);

    act(() => {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        value: null,
      });
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    dialog = screen.getByRole("dialog");
    expect(document.body.contains(dialog)).toBe(true);
    expect(fsEl.contains(dialog)).toBe(false);

    fsEl.remove();
  });
});
