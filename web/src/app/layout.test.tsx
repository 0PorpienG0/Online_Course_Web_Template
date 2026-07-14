// RootLayout renders <html>/<body>, which @testing-library/react cannot mount
// cleanly (it appends into the existing jsdom document, producing nested
// html/body tags). Instead we call RootLayout as a plain function and inspect
// the returned React element's props directly — no DOM involved, so this
// works under the default `node` test environment (see vitest.config.ts).
//
// next/font/google only produces real font data via Next's build-time SWC/
// webpack transform; under vitest it must be mocked, mirroring this repo's
// existing convention of module-level vi.mock for next/navigation,
// next/headers, server-only, etc. (see e.g. session-guard.server.test.ts).
//
// globals.css is a Tailwind v4 entry point meant to be processed by Next's/
// Tailwind's build pipeline, not vitest's plain Vite CSS handling — stub it
// out since this test asserts on layout structure, not styling.
import { describe, it, expect, vi } from "vitest";
import type { ReactElement } from "react";

vi.mock("next/font/google", () => {
  const makeFont = (variable: string) => () => ({ variable });
  return {
    Geist: makeFont("--font-geist-sans"),
    Geist_Mono: makeFont("--font-geist-mono"),
    Roboto: makeFont("--font-roboto"),
    Bai_Jamjuree: makeFont("--font-bai-jamjuree"),
    Anuphan: makeFont("--font-anuphan"),
  };
});

vi.mock("./globals.css", () => ({}));

import RootLayout, { viewport } from "./layout";

describe("RootLayout", () => {
  it('renders <html lang="th"> with every font variable (both Thai faces included)', () => {
    const element = RootLayout({ children: "child" }) as ReactElement<{
      lang?: string;
      className?: string;
    }>;

    expect(element.props.lang).toBe("th");
    expect(element.props.className).toContain("--font-geist-sans");
    expect(element.props.className).toContain("--font-geist-mono");
    expect(element.props.className).toContain("--font-roboto");
    expect(element.props.className).toContain("--font-bai-jamjuree");
    expect(element.props.className).toContain("--font-anuphan");
  });

  it("sets the light page-background (#FBFAF8) as the mobile theme-color", () => {
    expect(viewport.themeColor).toBe("#FBFAF8");
  });
});
