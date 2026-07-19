// @vitest-environment jsdom
//
// AuthShell composes BrandPanel with the light-side content for every screen
// on the auth surface (/login, /must-change-password). It is presentational
// and server-safe: no "use client", no hooks. These tests cover the contract
// a future eng review will hold it to:
//
//   - children render
//   - both halves of the responsive split exist in the DOM at once (CSS,
//     not JS, decides which one shows — jsdom can't evaluate media queries,
//     so these tests assert the *classes* that carry that intent instead)
//   - the `motif` prop forwards through to BrandPanel
//   - the sanctioned entrance idiom wraps the content only — the panel
//     stays STATIC, matching BrandPanel's own no-animation contract
//   - the brand wordmark appears in both the desktop panel and the mobile
//     header strip, using the same treatment
//   - the light content column (`main`) always stays on bg-background
//   - auth relight (decision 3, "no color-block seam"): the root carries
//     bg-background itself (not left to `body`'s default) so the desktop
//     BrandPanel wrapper and `main` provably share one continuous light
//     background instead of two flatly-colored siblings; neither the
//     desktop panel nor the mobile header carry the old dark `bg-stage` /
//     `text-stage-foreground` classes any more

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { AuthShell } from "./auth-shell";
import { brand } from "@/shared/brand";

afterEach(() => {
  cleanup();
});

describe("AuthShell", () => {
  it("renders its children", () => {
    render(
      <AuthShell>
        <p>form content</p>
      </AuthShell>,
    );
    expect(screen.getByText("form content")).toBeInTheDocument();
  });

  it("renders the desktop BrandPanel and hides it below lg via hidden/lg:block", () => {
    const { container } = render(<AuthShell>{null}</AuthShell>);

    // BrandPanel's own root carries "stage-glow" (asserted in
    // brand-panel.test.tsx); its tagline confirms the real component
    // rendered, not a stand-in.
    expect(screen.getByText(brand.tagline)).toBeInTheDocument();

    const panelRoot = container.querySelector(".stage-glow");
    expect(panelRoot).not.toBeNull();

    const desktopWrapper = panelRoot?.parentElement;
    expect(desktopWrapper?.className).toMatch(/\bhidden\b/);
    expect(desktopWrapper?.className).toMatch(/lg:block/);
  });

  it("renders the slim mobile header and hides it at lg via lg:hidden", () => {
    render(<AuthShell>{null}</AuthShell>);

    const wordmarks = screen.getAllByText(brand.name);
    // One wordmark lives inside BrandPanel, the other in the mobile strip.
    expect(wordmarks.length).toBeGreaterThanOrEqual(2);

    const mobileWordmark = wordmarks.find((el) => !el.closest(".stage-glow"));
    expect(mobileWordmark).toBeDefined();

    const mobileHeaderWrapper = mobileWordmark!.parentElement;
    expect(mobileHeaderWrapper?.className).toMatch(/lg:hidden/);
    // Relit alongside the desktop panel (auth relight decision 1/3): no more
    // bg-stage. A hairline bottom border stands in for the (absent-on-mobile)
    // panel as the only separation from the form below.
    expect(mobileHeaderWrapper?.className).not.toMatch(/\bbg-stage\b/);
    expect(mobileHeaderWrapper?.className).toMatch(/\bborder-b\b/);
    expect(mobileHeaderWrapper?.className).toMatch(/\bborder-border\b/);
  });

  it("brand.name appears in both the desktop panel and the mobile header, same wordmark treatment", () => {
    render(<AuthShell>{null}</AuthShell>);

    const wordmarks = screen.getAllByText(brand.name);
    expect(wordmarks.length).toBe(2);

    for (const el of wordmarks) {
      expect(el.className).toMatch(/font-display/);
      expect(el.className).toMatch(/tracking-\[0\.2em\]/);
      expect(el.className).toMatch(/uppercase/);
    }
  });

  it("forwards the motif prop to BrandPanel via data-motif", () => {
    const { container: rings } = render(<AuthShell motif="rings">{null}</AuthShell>);
    expect(rings.querySelector('[data-motif="rings"]')).not.toBeNull();
    cleanup();

    const { container: rail } = render(<AuthShell motif="rail">{null}</AuthShell>);
    expect(rail.querySelector('[data-motif="rail"]')).not.toBeNull();
  });

  it("applies the motion-safe entrance idiom to the content wrapper only", () => {
    render(
      <AuthShell>
        <p data-testid="content-marker">form content</p>
      </AuthShell>,
    );

    const marker = screen.getByTestId("content-marker");
    const entranceWrapper = marker.parentElement;
    expect(entranceWrapper?.className).toMatch(/motion-safe:animate-in/);
    expect(entranceWrapper?.className).toMatch(/motion-safe:fade-in/);
    expect(entranceWrapper?.className).toMatch(/motion-safe:slide-in-from-bottom-1/);

    // Every animation-related class on the wrapper is motion-safe-scoped —
    // no bare `animate-*`/`fade-in`/`slide-in-*` that would run regardless
    // of prefers-reduced-motion.
    const classes = (entranceWrapper?.className ?? "").split(/\s+/);
    for (const cls of classes) {
      if (/^(animate-|fade-in|slide-in)/.test(cls)) {
        throw new Error(`Found unscoped animation class "${cls}" — must be motion-safe:-prefixed`);
      }
    }
  });

  it("never animates the brand panel — it stays STATIC (BrandPanel's own contract)", () => {
    const { container } = render(<AuthShell>{null}</AuthShell>);
    const panelRoot = container.querySelector(".stage-glow");
    expect(panelRoot).not.toBeNull();
    expect(panelRoot!.className).not.toMatch(/\banimate-[\w-]+/);
    expect(panelRoot!.innerHTML).not.toMatch(/\banimate-[\w-]+/);
  });

  it("keeps main on the light bg-background, with no dark/on-stage scope", () => {
    const { container } = render(<AuthShell>{null}</AuthShell>);
    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    expect(main).toHaveClass("bg-background");
    expect(main).not.toHaveClass("bg-stage");
    expect(main).not.toHaveClass("on-stage");
  });

  it("relight decision 3 — root itself carries bg-background so the desktop panel and main provably share one continuous background, no color-block seam", () => {
    const { container } = render(<AuthShell>{null}</AuthShell>);
    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root).toHaveClass("bg-background");

    // Neither the desktop wrapper nor the panel it holds paints its own
    // competing background color — the shared root bg-background is the
    // only fill either zone shows.
    const panelRoot = container.querySelector(".stage-glow");
    expect(panelRoot).not.toBeNull();
    expect(panelRoot!.className).not.toMatch(/\bbg-stage\b/);
    expect(panelRoot!.className).not.toMatch(/text-stage-foreground/);
  });
});
