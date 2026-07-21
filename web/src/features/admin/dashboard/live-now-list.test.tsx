// @vitest-environment jsdom
//
// LiveNowList — the "watching now" lane (decision 3b: THE ONLY POLLED PANEL).
// Initialised from a server snapshot, then polls refreshLiveNowAction every
// LIVE_NOW_POLL_MS and replaces the rows in place. Per-tick errors are
// swallowed — the panel keeps showing the last good data rather than
// flashing empty/error.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { LiveNowList } from "./live-now-list";
import { ADMIN_COPY } from "./admin-copy";
import { LIVE_NOW_POLL_MS, LIVE_NOW_ROW_LIMIT } from "./constants";
import type { LiveNowEntry } from "./types";

const refreshLiveNowAction = vi.fn();

vi.mock("./live-now-action", () => ({
  refreshLiveNowAction: (...args: unknown[]) => refreshLiveNowAction(...args),
}));

function entry(userId: string, name: string, secondsAgo: number, base: Date): LiveNowEntry {
  return { userId, name, lastSeenAt: new Date(base.getTime() - secondsAgo * 1000) };
}

describe("LiveNowList", () => {
  const base = new Date("2026-07-17T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(base);
    refreshLiveNowAction.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders initial entry names and the count badge", () => {
    const initial = [
      entry("u1", "สมชาย ใจดี", 10, base),
      entry("u2", "สมหญิง รักเรียน", 30, base),
    ];
    render(<LiveNowList initial={initial} />);

    expect(screen.getByText("สมชาย ใจดี")).toBeInTheDocument();
    expect(screen.getByText("สมหญิง รักเรียน")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("shows EmptyState copy and no rows when initial is empty", () => {
    render(<LiveNowList initial={[]} />);

    expect(screen.getByText(ADMIN_COPY.empty.liveNow.title)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("polls on interval and replaces rows with the new payload", async () => {
    const initial = [entry("u1", "สมชาย ใจดี", 10, base)];
    const next = [entry("u2", "คนใหม่", 5, base)];
    refreshLiveNowAction.mockResolvedValue(next);

    render(<LiveNowList initial={initial} />);
    expect(screen.getByText("สมชาย ใจดี")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_NOW_POLL_MS);
    });

    expect(refreshLiveNowAction).toHaveBeenCalledTimes(1);
    expect(screen.getByText("คนใหม่")).toBeInTheDocument();
    expect(screen.queryByText("สมชาย ใจดี")).not.toBeInTheDocument();
  });

  it("keeps previous rows when a poll tick rejects", async () => {
    const initial = [entry("u1", "สมชาย ใจดี", 10, base)];
    refreshLiveNowAction.mockRejectedValue(new Error("network"));

    render(<LiveNowList initial={initial} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_NOW_POLL_MS);
    });

    expect(refreshLiveNowAction).toHaveBeenCalledTimes(1);
    expect(screen.getByText("สมชาย ใจดี")).toBeInTheDocument();
  });

  it("caps rows at LIVE_NOW_ROW_LIMIT and shows ดูทั้งหมด only with viewAllHref + overflow", () => {
    const many = Array.from({ length: LIVE_NOW_ROW_LIMIT + 2 }, (_, i) =>
      entry(`u${i}`, `ผู้ใช้ ${i}`, i * 5, base),
    );

    const { unmount } = render(<LiveNowList initial={many} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(LIVE_NOW_ROW_LIMIT);
    expect(screen.queryByText(ADMIN_COPY.viewAll)).not.toBeInTheDocument();
    unmount();

    render(<LiveNowList initial={many} viewAllHref="/admin/leases" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(LIVE_NOW_ROW_LIMIT);
    const link = screen.getByRole("link", { name: ADMIN_COPY.viewAll });
    expect(link).toHaveAttribute("href", "/admin/leases");
  });

  it("does not show ดูทั้งหมด when viewAllHref is set but entries do not exceed the limit", () => {
    const few = [entry("u1", "สมชาย", 10, base)];
    render(<LiveNowList initial={few} viewAllHref="/admin/leases" />);

    expect(screen.queryByText(ADMIN_COPY.viewAll)).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("clears the interval on unmount and does not call the action after", async () => {
    const initial = [entry("u1", "สมชาย ใจดี", 10, base)];
    refreshLiveNowAction.mockResolvedValue(initial);

    const { unmount } = render(<LiveNowList initial={initial} />);
    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_NOW_POLL_MS * 3);
    });

    expect(refreshLiveNowAction).not.toHaveBeenCalled();
  });
});
