// @vitest-environment jsdom
//
// T10 — LeaseList force-release UI. The server action is mocked; these tests pin
// the surface behaviour: one row per lease, release calls the action with the
// row's userId, a success drops the row, a failure surfaces an error and keeps it.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/features/admin/force-release", () => ({
  forceReleaseAction: vi.fn(),
}));

import { forceReleaseAction } from "@/features/admin/force-release";
import { LeaseList } from "./lease-list";
import type { LeaseRow } from "@/features/admin/types";

const mockRelease = vi.mocked(forceReleaseAction);

const LEASES: LeaseRow[] = [
  {
    userId: "u1",
    name: "Alice Ng",
    email: "alice@example.com",
    lastSeenAt: new Date("2026-07-01T10:00:00Z"),
  },
  {
    userId: "u2",
    name: "Bob Lee",
    email: "bob@example.com",
    lastSeenAt: new Date("2026-07-01T11:00:00Z"),
  },
];

beforeEach(() => {
  mockRelease.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("LeaseList", () => {
  it("renders one row per lease with name and email", () => {
    render(<LeaseList leases={LEASES} />);
    expect(screen.getByText("Alice Ng")).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    expect(screen.getByText("Bob Lee")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /release/i }),
    ).toHaveLength(2);
  });

  it("releases the lease and removes the row on success", async () => {
    mockRelease.mockResolvedValue({ ok: true });
    render(<LeaseList leases={LEASES} />);

    fireEvent.click(screen.getAllByRole("button", { name: /release/i })[0]);
    expect(mockRelease).toHaveBeenCalledWith({ targetUserId: "u1" });

    await waitFor(() =>
      expect(screen.queryByText("Alice Ng")).not.toBeInTheDocument(),
    );
    // The other lease is untouched.
    expect(screen.getByText("Bob Lee")).toBeInTheDocument();
  });

  it("shows an error and keeps the row when release fails", async () => {
    mockRelease.mockResolvedValue({ ok: false, reason: "admin_only" });
    render(<LeaseList leases={LEASES} />);

    fireEvent.click(screen.getAllByRole("button", { name: /release/i })[0]);

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByText("Alice Ng")).toBeInTheDocument();
  });

  it("shows an empty state when there are no leases", () => {
    render(<LeaseList leases={[]} />);
    expect(
      screen.getByText(/no active playback leases/i),
    ).toBeInTheDocument();
  });
});
