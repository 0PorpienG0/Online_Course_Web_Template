// @vitest-environment jsdom
//
// Lane D — VolumeFlash component tests.
//
// The top-centre volume HUD. Driven by a signal owned by CoursePlayer's volume
// choke point; here we test the presentational contract.
//   VF1 — null signal renders nothing.
//   VF2 — a level renders the pill with the rounded percentage.
//   VF3 — muted (or 0 volume) renders the "Muted" label + muted data attr.
//   VF4 — the pill is centred at the top.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { VolumeFlash } from "./volume-flash";

afterEach(() => cleanup());

// ===========================================================================
// VF1 — null gate
// ===========================================================================
describe("VolumeFlash — null gate (VF1)", () => {
  it("renders nothing when flash is null", () => {
    render(<VolumeFlash flash={null} />);
    expect(screen.queryByTestId("player-volume-flash")).toBeNull();
  });
});

// ===========================================================================
// VF2 — level → rounded percentage
// ===========================================================================
describe("VolumeFlash — percentage (VF2)", () => {
  it("0.7 renders '70%' and data-volume='70'", () => {
    render(<VolumeFlash flash={{ volume: 0.7, muted: false }} />);
    const pill = screen.getByTestId("player-volume-flash");
    expect(pill).toHaveAttribute("data-volume", "70");
    expect(pill).toHaveTextContent("70%");
  });

  it("rounds fractional levels (0.55 → 55%)", () => {
    render(<VolumeFlash flash={{ volume: 0.55, muted: false }} />);
    expect(screen.getByTestId("player-volume-flash")).toHaveTextContent("55%");
  });
});

// ===========================================================================
// VF3 — muted state
// ===========================================================================
describe("VolumeFlash — muted (VF3)", () => {
  it("muted renders 'Muted' and data-volume='muted'", () => {
    render(<VolumeFlash flash={{ volume: 0.5, muted: true }} />);
    const pill = screen.getByTestId("player-volume-flash");
    expect(pill).toHaveAttribute("data-volume", "muted");
    expect(pill).toHaveTextContent("Muted");
  });

  it("volume 0 reads as muted even when not muted", () => {
    render(<VolumeFlash flash={{ volume: 0, muted: false }} />);
    const pill = screen.getByTestId("player-volume-flash");
    expect(pill).toHaveAttribute("data-volume", "muted");
    expect(pill).toHaveTextContent("Muted");
  });
});

// ===========================================================================
// VF4 — top-centre placement
// ===========================================================================
describe("VolumeFlash — placement (VF4)", () => {
  it("the pill's wrapper centres it at the top", () => {
    render(<VolumeFlash flash={{ volume: 0.7, muted: false }} />);
    const wrapper = screen.getByTestId("player-volume-flash").parentElement;
    expect(wrapper?.className).toContain("justify-center");
    expect(wrapper?.className).toContain("top-0");
  });
});
