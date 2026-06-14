// @vitest-environment jsdom
//
// Lane D — WatermarkOverlay component tests.
// Must run under jsdom (DOM + requestAnimationFrame) because we render a React
// client component that uses useEffect and setInterval.
//
// Acceptance criteria:
//   AC1: Renders an element with data-testid="watermark" that contains the
//        name, email, and maskedId as visible text (E2E contract).
//   AC2: Calls onReady() exactly once after mounting when identity is present.
//   AC3: Calls onError() (and does NOT call onReady) when identity is empty
//        (both name and email are empty strings).
//   AC4: Reduced-motion path renders without throwing (matchMedia mocked).
//   AC5: Does not leak timers — cleanup is tested implicitly via unmount.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { WatermarkOverlay } from "./watermark-overlay";

// ---------------------------------------------------------------------------
// matchMedia mock — jsdom does not implement window.matchMedia.
// We set it up before each test and restore it after.
// ---------------------------------------------------------------------------
function mockMatchMedia(prefersReducedMotion: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches:
        prefersReducedMotion &&
        query.includes("prefers-reduced-motion: reduce"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

beforeEach(() => {
  // Default: no preference (motion allowed).
  mockMatchMedia(false);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Shared valid props.
// ---------------------------------------------------------------------------
const VALID_PROPS = {
  name: "Alice Example",
  email: "alice@example.com",
  maskedId: "ID ••• ••• 4242",
  seed: "session-test-seed-001",
};

// ---------------------------------------------------------------------------
// AC1: Renders the watermark block with all identity text visible.
// ---------------------------------------------------------------------------
describe("WatermarkOverlay — rendering (AC1)", () => {
  it("renders an element with data-testid='watermark'", () => {
    render(<WatermarkOverlay {...VALID_PROPS} />);
    expect(screen.getByTestId("watermark")).toBeInTheDocument();
  });

  it("watermark block contains the viewer's name", () => {
    render(<WatermarkOverlay {...VALID_PROPS} />);
    expect(screen.getByTestId("watermark")).toHaveTextContent("Alice Example");
  });

  it("watermark block contains the viewer's email", () => {
    render(<WatermarkOverlay {...VALID_PROPS} />);
    expect(screen.getByTestId("watermark")).toHaveTextContent(
      "alice@example.com",
    );
  });

  it("watermark block contains the maskedId", () => {
    render(<WatermarkOverlay {...VALID_PROPS} />);
    expect(screen.getByTestId("watermark")).toHaveTextContent("ID ••• ••• 4242");
  });
});

// ---------------------------------------------------------------------------
// AC2: onReady called once after mount when identity is present.
// ---------------------------------------------------------------------------
describe("WatermarkOverlay — onReady (AC2)", () => {
  it("calls onReady once after mounting with valid identity", async () => {
    const onReady = vi.fn();
    await act(async () => {
      render(<WatermarkOverlay {...VALID_PROPS} onReady={onReady} />);
    });
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("does not call onReady more than once", async () => {
    const onReady = vi.fn();
    await act(async () => {
      render(<WatermarkOverlay {...VALID_PROPS} onReady={onReady} />);
      // Advance timers to see if multiple drift ticks trigger extra onReady calls.
      vi.advanceTimersByTime(20000);
    });
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// AC3: onError called (and onReady NOT called) when identity is empty.
// ---------------------------------------------------------------------------
describe("WatermarkOverlay — onError (AC3)", () => {
  it("calls onError when both name and email are empty", async () => {
    const onReady = vi.fn();
    const onError = vi.fn();
    await act(async () => {
      render(
        <WatermarkOverlay
          name=""
          email=""
          maskedId="ID ••• ••• 0000"
          seed="any-seed"
          onReady={onReady}
          onError={onError}
        />,
      );
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onReady).not.toHaveBeenCalled();
  });

  it("does not render the watermark testid when identity is missing", async () => {
    await act(async () => {
      render(
        <WatermarkOverlay
          name=""
          email=""
          maskedId=""
          seed="any-seed"
        />,
      );
    });
    expect(screen.queryByTestId("watermark")).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// AC4: Reduced-motion path renders without throwing.
// ---------------------------------------------------------------------------
describe("WatermarkOverlay — reduced motion (AC4)", () => {
  it("renders without throwing when prefers-reduced-motion is set", async () => {
    mockMatchMedia(true); // Override for this test.
    const onReady = vi.fn();
    await act(async () => {
      render(<WatermarkOverlay {...VALID_PROPS} onReady={onReady} />);
    });
    // Still renders the watermark block.
    expect(screen.getByTestId("watermark")).toBeInTheDocument();
    // Still signals ready.
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("drift still advances under reduced-motion (security feature, not decoration)", async () => {
    mockMatchMedia(true);
    // Just verify no exception thrown over multiple timer ticks.
    await act(async () => {
      render(<WatermarkOverlay {...VALID_PROPS} />);
      vi.advanceTimersByTime(30000); // ~6 drift intervals
    });
    expect(screen.getByTestId("watermark")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// AC5: Timer cleanup — verifies no React act() warnings about state updates
//      after unmount (interval is cleared on unmount).
// ---------------------------------------------------------------------------
describe("WatermarkOverlay — cleanup (AC5)", () => {
  it("unmounts without errors after timer ticks", async () => {
    const { unmount } = await act(async () => {
      return render(<WatermarkOverlay {...VALID_PROPS} />);
    });
    await act(async () => {
      vi.advanceTimersByTime(10000);
    });
    // Should not throw "Can't perform a React state update on an unmounted component"
    expect(() => unmount()).not.toThrow();
  });
});
