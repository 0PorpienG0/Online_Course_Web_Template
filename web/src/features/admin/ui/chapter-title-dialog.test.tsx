// @vitest-environment jsdom
//
// ChapterTitleDialog — thin title-entry form dialog for capturing a chapter
// at the current playhead position. Wraps the shared Dialog + Input + Button
// primitives; owns only the title text-field state and confirm/cancel wiring.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChapterTitleDialog } from "./chapter-title-dialog";

afterEach(() => cleanup());

describe("ChapterTitleDialog", () => {
  it("renders nothing when open is false", () => {
    render(
      <ChapterTitleDialog
        open={false}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the dialog with the formatted start time", () => {
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(
      screen.getByRole("dialog", { name: /New chapter at 2:34/ })
    ).toBeInTheDocument();
  });

  it("renders an empty input that receives focus on open", async () => {
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    const input = screen.getByPlaceholderText("Chapter title") as HTMLInputElement;
    expect(input.value).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("caps the input at 100 characters", () => {
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    const input = screen.getByPlaceholderText("Chapter title") as HTMLInputElement;
    expect(input.maxLength).toBe(100);
  });

  it("disables Confirm when the input is empty or whitespace-only, enables after real text", async () => {
    const user = userEvent.setup();
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    const input = screen.getByPlaceholderText("Chapter title");
    const confirmButton = screen.getByRole("button", { name: /confirm/i });

    expect(confirmButton).toBeDisabled();

    await user.type(input, "   ");
    expect(confirmButton).toBeDisabled();

    await user.type(input, "Intro");
    expect(confirmButton).not.toBeDisabled();
  });

  it("calls onConfirm once with the trimmed title when Confirm is clicked", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );
    const input = screen.getByPlaceholderText("Chapter title");
    await user.type(input, "  Intro  ");
    const confirmButton = screen.getByRole("button", { name: /confirm/i });
    await user.click(confirmButton);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith("Intro");
  });

  it("confirms via Enter key in the input with the trimmed title", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );
    const input = screen.getByPlaceholderText("Chapter title");
    await user.type(input, "  Intro  {Enter}");

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith("Intro");
  });

  it("calls onCancel (not onConfirm) on Escape", async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("calls onCancel when the scrim is clicked", async () => {
    const onCancel = vi.fn();
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId("dialog-scrim"));
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("calls onCancel when the Cancel button is clicked", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    await user.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("resets the input to empty when reopened", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    const input = screen.getByPlaceholderText("Chapter title") as HTMLInputElement;
    await user.type(input, "Intro");
    expect(input.value).toBe("Intro");

    rerender(
      <ChapterTitleDialog
        open={false}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    rerender(
      <ChapterTitleDialog
        open={true}
        startSeconds={154}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    const reopenedInput = screen.getByPlaceholderText("Chapter title") as HTMLInputElement;
    expect(reopenedInput.value).toBe("");
  });
});
