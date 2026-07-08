// @vitest-environment jsdom
//
// isIOS — shared iOS/iPadOS detection util (lifted from ios-install-hint.tsx
// so control-bar.tsx and course-player.tsx can gate the no-op graduated
// volume UI on iOS Safari without duplicating the UA sniff).
//
// Mirrors use-fullscreen.test.ts's Object.defineProperty idiom for faking
// navigator.userAgent, plus the "ontouchend" in document toggle for the
// iPadOS-reports-as-Mac case.

import { describe, it, expect, afterEach } from "vitest";
import { isIOS } from "./is-ios";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPADOS_DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Safari/605.1.15";
const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, "userAgent", {
    value: ua,
    configurable: true,
  });
}

function setTouchCapable(touch: boolean) {
  if (touch) {
    Object.defineProperty(document, "ontouchend", {
      value: null,
      configurable: true,
    });
  } else {
    delete (document as unknown as Record<string, unknown>).ontouchend;
  }
}

afterEach(() => {
  setTouchCapable(false);
});

describe("isIOS", () => {
  it("returns true for an iPhone Safari UA", () => {
    setUserAgent(IPHONE_SAFARI);
    expect(isIOS()).toBe(true);
  });

  it("returns true for a touch-capable Mac UA (iPadOS 13+ masquerading as desktop Mac)", () => {
    setUserAgent(IPADOS_DESKTOP_UA);
    setTouchCapable(true);
    expect(isIOS()).toBe(true);
  });

  it("returns false for a plain desktop UA", () => {
    setUserAgent(DESKTOP_CHROME);
    expect(isIOS()).toBe(false);
  });
});
