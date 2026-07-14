// @vitest-environment jsdom
//
// F4: CopyButton must never fail silently. Covers the happy clipboard path,
// the clipboard-throws fallback to document.execCommand, and the
// clipboard-undefined fallback (older/non-secure-context webviews). Mirrors
// the render/fireEvent idiom of register-form.test.tsx.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { CopyButton } from "./copy-button";

const originalClipboard = navigator.clipboard;
const originalExecCommand = document.execCommand;

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, "clipboard", {
    value: originalClipboard,
    configurable: true,
    writable: true,
  });
  document.execCommand = originalExecCommand;
});

describe("CopyButton", () => {
  it("copies via navigator.clipboard.writeText and shows the copied label", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
      writable: true,
    });

    render(<CopyButton value="hello-world" />);
    fireEvent.click(screen.getByRole("button", { name: /copy/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("hello-world"));
    await waitFor(() => expect(screen.getByText("Copied!")).toBeInTheDocument());
  });

  it("falls back to document.execCommand when clipboard.writeText throws", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
      writable: true,
    });
    const execCommand = vi.fn().mockReturnValue(true);
    document.execCommand = execCommand;

    render(<CopyButton value="hello-world" />);
    fireEvent.click(screen.getByRole("button", { name: /copy/i }));

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith("copy"));
    await waitFor(() => expect(screen.getByText("Copied!")).toBeInTheDocument());
  });

  it("falls back to document.execCommand when navigator.clipboard is undefined", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const execCommand = vi.fn().mockReturnValue(true);
    document.execCommand = execCommand;

    render(<CopyButton value="hello-world" />);
    fireEvent.click(screen.getByRole("button", { name: /copy/i }));

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith("copy"));
    await waitFor(() => expect(screen.getByText("Copied!")).toBeInTheDocument());
  });

  it("shows a visible hint (never silent) when both clipboard and execCommand fail", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    document.execCommand = vi.fn().mockReturnValue(false);

    render(<CopyButton value="hello-world" />);
    fireEvent.click(screen.getByRole("button", { name: /copy/i }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/ctrl|cmd/i)
    );
  });

  it("uses custom label/copiedLabel/aria-label props", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
      writable: true,
    });

    render(
      <CopyButton
        value="x"
        label="Copy password"
        copiedLabel="Password copied!"
        aria-label="Copy password to clipboard"
      />
    );

    const button = screen.getByRole("button", { name: "Copy password to clipboard" });
    expect(button).toHaveTextContent("Copy password");

    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText("Password copied!")).toBeInTheDocument());
  });
});
