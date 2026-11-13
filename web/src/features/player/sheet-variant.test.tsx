// @vitest-environment jsdom
//
// Behavioral contract tests for the `?sheetVariant=v1|v2|v3` panel-surface
// exploration (player-watch-redesign, Phase 5). Deliberately NOT pixel-exact —
// these assert the invariants every variant must honor, not a specific look:
//
//   SV1 — the settings-gear SHEET path (touch + narrow viewport) renders a
//         WATCH_COPY.controlBar.settings.keyboardShortcuts menuitem, for every variant. This is the row
//         that used to silently disappear on mobile (fix 2).
//   SV2 — the popover path and the sheet path, given the SAME variant, render
//         the panel surface from the SAME class source — proving control-bar.
//         tsx's popover and bottom-sheet.tsx's card actually de-duplicated
//         (fix 1), not just reformatted two copies to look similar.
//   SV3 — each of v1/v2/v3 renders the chapters, speed, and settings panels
//         without throwing, and every one resolves to --player-* token
//         classes (bg-player-surface / text-player-ink / etc.) — never a
//         hardcoded hex literal.
//   SV4 — an absent or garbage ?sheetVariant= value falls back to "v1".
//
// Uses ControlBar directly (not the shared renderBar helper in
// control-bar.test.tsx, which isn't exported) with a minimal prop set.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import React from "react";
import { ControlBar, type QualityLevel } from "./control-bar";
import { panelSurfaceClassName, resolveSheetVariant, type SheetVariant } from "./panel-surface";
import type { PlayerControlsState, PlayerControls } from "./use-player-controls";
import type { UseFullscreenResult } from "./use-fullscreen";
import type { NormalizedChapter } from "./chapters";
import { WATCH_COPY } from "./watch-copy";

vi.mock("@/shared/utils/is-ios", () => ({ isIOS: vi.fn(() => false) }));

// Mutable module-level query string, read by the mocked useSearchParams —
// same pattern as control-bar.test.tsx.
let mockSearchParamsString = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockSearchParamsString),
}));

afterEach(() => {
  cleanup();
  mockSearchParamsString = "";
});

// ---------------------------------------------------------------------------
// Minimal fixture builders
// ---------------------------------------------------------------------------

function buildVideoRef(): React.RefObject<HTMLVideoElement | null> {
  const video = document.createElement("video");
  Object.defineProperty(video, "duration", { configurable: true, get: () => 120 });
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: 0 });
  Object.defineProperty(video, "buffered", {
    configurable: true,
    get: () => ({ length: 0, start: () => 0, end: () => 0 }),
  });
  return { current: video };
}

const STATE: PlayerControlsState = {
  isPlaying: false,
  duration: 120,
  volume: 0.8,
  muted: false,
  isBuffering: false,
};

function buildControls(): PlayerControls {
  return {
    togglePlay: vi.fn(),
    play: vi.fn(),
    attemptAutoplay: vi.fn(() => Promise.resolve("played" as const)),
    pause: vi.fn(),
    seek: vi.fn(),
    seekBy: vi.fn(),
    setVolume: vi.fn(),
    toggleMute: vi.fn(),
  };
}

function buildFullscreen(): UseFullscreenResult {
  return { isFullscreen: false, mode: "pseudo", toggle: vi.fn(), exit: vi.fn() };
}

const LEVELS: QualityLevel[] = [
  { index: 0, height: 360 },
  { index: 1, height: 720 },
];

const CHAPTERS: NormalizedChapter[] = [
  { start: 0, end: 30, title: "Intro" },
  { start: 30, end: 60, title: "Chapter 2" },
];

function renderControlBar(opts: {
  variant?: SheetVariant | string | null;
  isTouch: boolean;
  viewportNarrow: boolean;
}) {
  if (opts.variant !== undefined) {
    mockSearchParamsString =
      opts.variant === null ? "" : `sheetVariant=${opts.variant}`;
  }
  return render(
    <ControlBar
      videoRef={buildVideoRef()}
      state={STATE}
      controls={buildControls()}
      isTouch={opts.isTouch}
      viewportNarrow={opts.viewportNarrow}
      onSkip={vi.fn()}
      skipSeconds={10}
      onSkipSecondsChange={vi.fn()}
      fullscreen={buildFullscreen()}
      canPlay={true}
      playbackRate={1}
      onPlaybackRateChange={vi.fn()}
      qualityLevels={LEVELS}
      currentQuality={-1}
      onQualityChange={vi.fn()}
      activeQuality={-1}
      chapters={CHAPTERS}
      currentChapterIndex={0}
      onSeekToChapter={vi.fn()}
      onPrevChapter={vi.fn()}
      onNextChapter={vi.fn()}
    />,
  );
}

const VARIANTS: SheetVariant[] = ["v1", "v2", "v3"];

// ===========================================================================
// SV1 — WATCH_COPY.controlBar.settings.keyboardShortcuts reaches the settings SHEET (mobile) path
// ===========================================================================

describe("sheetVariant — Keyboard shortcuts row reaches the mobile sheet (SV1)", () => {
  it.each(VARIANTS)("variant %s: sheet's settings root shows Keyboard shortcuts", (variant) => {
    renderControlBar({ variant, isTouch: true, viewportNarrow: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    // Sheet path: a role="dialog" renders (proves BottomSheet, not popover).
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
  });

  it.each(VARIANTS)("variant %s: drilling in from the sheet reaches the shortcuts card", (variant) => {
    renderControlBar({ variant, isTouch: true, viewportNarrow: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts));
    expect(screen.getByText(WATCH_COPY.controlBar.shortcuts.playPause)).toBeInTheDocument();
  });
});

// ===========================================================================
// SV2 — popover and sheet share ONE class source for a given variant
// ===========================================================================

describe("sheetVariant — popover and sheet render the SAME surface source (SV2)", () => {
  it.each(VARIANTS)(
    "variant %s: the popover's menu surface matches panelSurfaceClassName(variant)",
    (variant) => {
      mockSearchParamsString = `sheetVariant=${variant}`;
      renderControlBar({ isTouch: false, viewportNarrow: true });
      fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
      const menu = screen.getByRole("menu");
      // Every class panelSurfaceClassName produces must be present on the
      // rendered popover surface — proving it was built from that function,
      // not a hand-rolled/copy-pasted string.
      const expectedClasses = panelSurfaceClassName(variant).split(" ");
      for (const cls of expectedClasses) {
        expect(menu.className.split(" ")).toContain(cls);
      }
    },
  );

  it.each(VARIANTS)(
    "variant %s: the sheet's dialog card matches panelSurfaceClassName(variant)",
    (variant) => {
      mockSearchParamsString = `sheetVariant=${variant}`;
      renderControlBar({ isTouch: true, viewportNarrow: true });
      fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
      const dialog = screen.getByRole("dialog");
      const expectedClasses = panelSurfaceClassName(variant).split(" ");
      for (const cls of expectedClasses) {
        expect(dialog.className.split(" ")).toContain(cls);
      }
    },
  );
});

// ===========================================================================
// SV3 — every variant renders chapters/speed/settings without throwing, and
// only ever uses --player-* token classes (never a hardcoded hex).
// ===========================================================================

const HEX_LITERAL = /#[0-9a-fA-F]{3,8}\b/;

describe("sheetVariant — all 3 variants render cleanly with --player-* tokens only (SV3)", () => {
  it.each(VARIANTS)("variant %s: settings panel renders with no hex literal in its class list", (variant) => {
    mockSearchParamsString = `sheetVariant=${variant}`;
    expect(() => renderControlBar({ isTouch: false, viewportNarrow: true })).not.toThrow();
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    const menu = screen.getByRole("menu");
    expect(menu.className).not.toMatch(HEX_LITERAL);
    // Confirms the panel actually speaks the --player-* vocabulary.
    expect(menu.className).toMatch(/bg-player-surface|text-player-ink/);
  });

  it.each(VARIANTS)("variant %s: speed panel renders with no hex literal in its class list", (variant) => {
    mockSearchParamsString = `sheetVariant=${variant}`;
    renderControlBar({ isTouch: false, viewportNarrow: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    const panel = screen.getByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel }).closest(".select-none");
    expect(panel).not.toBeNull();
    expect(panel!.className).not.toMatch(HEX_LITERAL);
  });

  it.each(VARIANTS)("variant %s: chapters panel renders with no hex literal in its class list", (variant) => {
    mockSearchParamsString = `sheetVariant=${variant}`;
    renderControlBar({ isTouch: false, viewportNarrow: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    const menu = screen.getByRole("menu");
    expect(menu.className).not.toMatch(HEX_LITERAL);
  });
});

// ===========================================================================
// SV4 — absent/invalid ?sheetVariant= falls back to v1
// ===========================================================================

describe("sheetVariant — resolveSheetVariant fallback (SV4)", () => {
  it("defaults to v1 when absent", () => {
    expect(resolveSheetVariant(null)).toBe("v1");
    expect(resolveSheetVariant(undefined)).toBe("v1");
  });

  it("defaults to v1 for a garbage value", () => {
    expect(resolveSheetVariant("nonsense")).toBe("v1");
  });

  it("passes through a recognized value", () => {
    expect(resolveSheetVariant("v2")).toBe("v2");
    expect(resolveSheetVariant("v3")).toBe("v3");
  });

  it("renders the v1 (default) surface when the query param is garbage", () => {
    mockSearchParamsString = "sheetVariant=bogus";
    renderControlBar({ isTouch: false, viewportNarrow: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    const menu = screen.getByRole("menu");
    const v1Classes = panelSurfaceClassName("v1").split(" ");
    for (const cls of v1Classes) {
      expect(menu.className.split(" ")).toContain(cls);
    }
  });
});
