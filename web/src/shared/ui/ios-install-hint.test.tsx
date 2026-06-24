// @vitest-environment jsdom
//
// IosInstallHint — the banner only iOS Safari users should ever see.
// The interesting surface is getSnapshot()'s gauntlet of UA / standalone /
// localStorage guards. Each test pins one branch by faking the browser env,
// then asserts whether the role="status" banner renders.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { IosInstallHint } from "./ios-install-hint";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1";
const IPHONE_INAPP_FB =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS]";
const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const IPADOS_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Safari/605.1.15";

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, "userAgent", {
    value: ua,
    configurable: true,
  });
}

function setStandalone(value: boolean | undefined) {
  Object.defineProperty(window.navigator, "standalone", {
    value,
    configurable: true,
  });
}

// "ontouchend" in document is how iPadOS (which reports a Mac UA) is detected.
function setTouchCapable(touch: boolean) {
  if (touch) {
    Object.defineProperty(document, "ontouchend", {
      value: null,
      configurable: true,
    });
  } else {
    // delete returns false on non-configurable props; our defineProperty above
    // is configurable, so this reliably removes it between tests.
    delete (document as unknown as Record<string, unknown>).ontouchend;
  }
}

// display-mode: standalone is the second standalone signal (installed PWA).
function mockMatchMedia(isStandalone: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: isStandalone && query.includes("display-mode: standalone"),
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
  // Default to the one combination that SHOULD show the banner; each test
  // overrides exactly the signal it is exercising.
  setUserAgent(IPHONE_SAFARI);
  setStandalone(undefined);
  setTouchCapable(false);
  mockMatchMedia(false);
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("IosInstallHint visibility", () => {
  it("shows on iPhone Safari, not standalone, not dismissed", () => {
    render(<IosInstallHint />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText("Add to Home Screen")).toBeInTheDocument();
  });

  it("shows on iPadOS (Mac UA + touch) Safari", () => {
    setUserAgent(IPADOS_DESKTOP);
    setTouchCapable(true);
    render(<IosInstallHint />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("hides on a non-iOS desktop browser", () => {
    setUserAgent(DESKTOP_CHROME);
    render(<IosInstallHint />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides in Chrome on iOS (CriOS — cannot Add to Home Screen)", () => {
    setUserAgent(IPHONE_CHROME);
    render(<IosInstallHint />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides inside an in-app webview (Facebook FBAN token)", () => {
    setUserAgent(IPHONE_INAPP_FB);
    render(<IosInstallHint />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides when already installed via navigator.standalone", () => {
    setStandalone(true);
    render(<IosInstallHint />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides when already installed via display-mode: standalone", () => {
    mockMatchMedia(true);
    render(<IosInstallHint />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides when previously dismissed (localStorage flag set)", () => {
    window.localStorage.setItem("ios-install-hint-dismissed", "1");
    render(<IosInstallHint />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("still shows when localStorage access throws (private mode)", () => {
    vi.spyOn(window.localStorage.__proto__, "getItem").mockImplementation(
      () => {
        throw new Error("blocked");
      },
    );
    render(<IosInstallHint />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});

describe("IosInstallHint dismiss", () => {
  it("hides the banner and persists dismissal on click", () => {
    render(<IosInstallHint />);
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Dismiss install hint"));

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("ios-install-hint-dismissed")).toBe("1");
  });
});
