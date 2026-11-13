// @vitest-environment jsdom
//
// Behavioral contract for `SectionCollapse` — the per-section collapse/expand
// control V4 needs (grid-rows height animation, not max-height/JS-measured).
// jsdom doesn't compute real CSS grid sizing, so this asserts state
// (aria-expanded, content presence) and the presence of the expected
// transition/rotation classes — not actual pixel collapse. Same approach as
// app-sidebar.test.tsx's CSS-only visual-state assertions.
//
// LOCKED click contract: the whole header band (not just the chevron) is the
// click/keyboard target. The chevron is now purely visual. Callers passing
// interactive controls via `header` must call e.stopPropagation() on those
// controls' own onClick, or a click on them also toggles the band.

import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { SectionCollapse } from "./section-collapse";

const TRIGGER_LABEL = 'ย่อ/ขยายบท "บทที่ 1: เริ่มต้น"';

function renderCollapse(props?: Partial<React.ComponentProps<typeof SectionCollapse>>) {
  return render(
    <SectionCollapse triggerLabel={TRIGGER_LABEL} header={<span>หัวข้อบท</span>} {...props}>
      <p>เนื้อหาที่ย่อ/ขยายได้</p>
    </SectionCollapse>,
  );
}

describe("SectionCollapse", () => {
  it("renders the header and children content", () => {
    renderCollapse();
    expect(screen.getByText("หัวข้อบท")).toBeInTheDocument();
    expect(screen.getByText("เนื้อหาที่ย่อ/ขยายได้")).toBeInTheDocument();
  });

  it("defaults to open: children are present and the band reports aria-expanded=true, with zero interaction", () => {
    renderCollapse();
    expect(screen.getByText("เนื้อหาที่ย่อ/ขยายได้")).toBeInTheDocument();
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    expect(band).toHaveAttribute("aria-expanded", "true");
  });

  it("clicking the band flips aria-expanded to false", () => {
    renderCollapse();
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    fireEvent.click(band);
    expect(band).toHaveAttribute("aria-expanded", "false");
  });

  it("clicking the band again flips aria-expanded back to true", () => {
    renderCollapse();
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    fireEvent.click(band);
    fireEvent.click(band);
    expect(band).toHaveAttribute("aria-expanded", "true");
  });

  it("exposes the given triggerLabel as the band's accessible name", () => {
    renderCollapse();
    expect(screen.getByLabelText(TRIGGER_LABEL)).toBeInTheDocument();
  });

  it("the animated wrapper carries the grid-rows transition classes, including the motion-reduce guard", () => {
    const { container } = renderCollapse();
    const wrapper = container.querySelector('[data-testid="section-collapse-wrapper"]');
    expect(wrapper).not.toBeNull();
    expect(wrapper!.className).toMatch(/\bgrid\b/);
    expect(wrapper!.className).toContain("duration-[250ms]");
    expect(wrapper!.className).toMatch(/\bease-in-out\b/);
    expect(wrapper!.className).toMatch(/\bmotion-reduce:transition-none\b/);
  });

  it("the animated wrapper is grid-rows-[1fr] when open and grid-rows-[0fr] when closed", () => {
    const { container } = renderCollapse();
    const wrapper = () => container.querySelector('[data-testid="section-collapse-wrapper"]')!;
    expect(wrapper().className).toContain("grid-rows-[1fr]");

    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    fireEvent.click(band);
    expect(wrapper().className).toContain("grid-rows-[0fr]");
  });

  it("rotates the chevron 180deg when open and removes the rotation when closed", () => {
    // The chevron is an <svg>: className there is an SVGAnimatedString, not a
    // plain string — read the class list via getAttribute instead.
    const { container } = renderCollapse();
    const chevron = container.querySelector('[data-testid="section-collapse-chevron"]');
    expect(chevron).not.toBeNull();
    expect(chevron!.getAttribute("class")).toMatch(/\brotate-180\b/);

    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    fireEvent.click(band);
    expect(chevron!.getAttribute("class")).not.toMatch(/\brotate-180\b/);
  });

  it("the chevron is purely decorative — aria-hidden, not its own separately-operable control", () => {
    const { container } = renderCollapse();
    const chevron = container.querySelector('[data-testid="section-collapse-chevron"]');
    expect(chevron).not.toBeNull();
    expect(chevron!.getAttribute("aria-hidden")).toBe("true");
    // The old implementation wrapped the chevron in its own interactive
    // <button>; it must not have one anymore.
    expect(chevron!.closest("button")).toBeNull();
  });

  it("clicking plain header content (not just the band's own padding) still toggles", () => {
    renderCollapse({ header: <span>ตัวอย่างหัวข้อ</span> });
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    expect(band).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByText("ตัวอย่างหัวข้อ"));
    expect(band).toHaveAttribute("aria-expanded", "false");
  });

  it("a header control that calls e.stopPropagation() in its own onClick does not toggle the band", () => {
    renderCollapse({
      header: (
        <button onClick={(e) => e.stopPropagation()}>ปุ่มทดสอบ</button>
      ),
    });
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    expect(band).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByText("ปุ่มทดสอบ"));
    expect(band).toHaveAttribute("aria-expanded", "true");
  });

  it("pressing Enter while the band is focused toggles aria-expanded", () => {
    renderCollapse();
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    expect(band).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(band, { key: "Enter" });
    expect(band).toHaveAttribute("aria-expanded", "false");
  });

  it("pressing Space while the band is focused toggles aria-expanded and does not error", () => {
    renderCollapse();
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    expect(band).toHaveAttribute("aria-expanded", "true");

    expect(() => fireEvent.keyDown(band, { key: " " })).not.toThrow();
    expect(band).toHaveAttribute("aria-expanded", "false");
  });

  it("the band carries the focus-visible ring idiom", () => {
    renderCollapse();
    const band = screen.getByRole("button", { name: TRIGGER_LABEL });
    expect(band.className).toContain("focus-visible:ring-1");
    expect(band.className).toContain("focus-visible:ring-ring");
  });
});
