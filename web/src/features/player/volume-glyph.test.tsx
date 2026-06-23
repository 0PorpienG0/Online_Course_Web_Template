// @vitest-environment jsdom
//
// Lane D — VolumeGlyph component tests.
//
// The shared three-state speaker glyph (decision D-UI). The body path is always
// drawn; the arcs/X swap on even halves. Imported by both the control-bar mute
// button and the VolumeFlash HUD, so its bucket logic is the single source of
// truth and is tested here directly (the glyph is aria-hidden, so callers can't
// reach these states by role).
//   VG1 — muted renders the mute X, no wave arcs.
//   VG2 — volume 0 renders the mute X even when not muted.
//   VG3 — 0 < v ≤ ½ renders one (inner) arc.
//   VG4 — v > ½ renders both arcs.
//   VG5 — the sizing className passes through.

import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

import { VolumeGlyph } from "./volume-glyph";

afterEach(() => cleanup());

// The path constants the component draws. Kept in sync with volume-glyph.tsx.
const WAVE_INNER = "M15 9a4.5 4.5 0 0 1 0 6";
const WAVE_OUTER = "M18 6.5a8.5 8.5 0 0 1 0 11";
const MUTE_X = "M16.5 9.5l5 5M21.5 9.5l-5 5";

function paths(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("path")).map(
    (p) => p.getAttribute("d") ?? "",
  );
}

// ===========================================================================
// VG1 — muted → X, no arcs
// ===========================================================================
describe("VolumeGlyph — muted (VG1)", () => {
  it("draws the mute X and no wave arcs", () => {
    const { container } = render(<VolumeGlyph muted volume={0.8} />);
    const d = paths(container);
    expect(d).toContain(MUTE_X);
    expect(d).not.toContain(WAVE_INNER);
    expect(d).not.toContain(WAVE_OUTER);
  });
});

// ===========================================================================
// VG2 — volume 0 reads as silent even when not muted
// ===========================================================================
describe("VolumeGlyph — zero volume (VG2)", () => {
  it("draws the mute X when volume is 0 and not muted", () => {
    const { container } = render(<VolumeGlyph muted={false} volume={0} />);
    const d = paths(container);
    expect(d).toContain(MUTE_X);
    expect(d).not.toContain(WAVE_INNER);
  });
});

// ===========================================================================
// VG3 — lower half → one arc
// ===========================================================================
describe("VolumeGlyph — level 1 (VG3)", () => {
  it("draws only the inner arc for 0 < v ≤ ½", () => {
    const { container } = render(<VolumeGlyph muted={false} volume={0.5} />);
    const d = paths(container);
    expect(d).toContain(WAVE_INNER);
    expect(d).not.toContain(WAVE_OUTER);
    expect(d).not.toContain(MUTE_X);
  });
});

// ===========================================================================
// VG4 — upper half → both arcs
// ===========================================================================
describe("VolumeGlyph — level 2 (VG4)", () => {
  it("draws both arcs for v > ½", () => {
    const { container } = render(<VolumeGlyph muted={false} volume={0.51} />);
    const d = paths(container);
    expect(d).toContain(WAVE_INNER);
    expect(d).toContain(WAVE_OUTER);
    expect(d).not.toContain(MUTE_X);
  });
});

// ===========================================================================
// VG5 — sizing className passthrough
// ===========================================================================
describe("VolumeGlyph — className (VG5)", () => {
  it("applies the provided sizing class to the svg", () => {
    const { container } = render(
      <VolumeGlyph muted={false} volume={0.7} className="size-6" />,
    );
    expect(container.querySelector("svg")?.getAttribute("class")).toBe("size-6");
  });
});
