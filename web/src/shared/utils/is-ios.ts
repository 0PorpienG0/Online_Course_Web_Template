// Shared iOS/iPadOS UA detection.
//
// Lifted from ios-install-hint.tsx's getSnapshot() so other iOS-specific
// gates (e.g. hiding the graduated volume slider, which iOS Safari silently
// no-ops via HTMLMediaElement.volume) can share the same detection instead of
// duplicating the UA sniff.
//
// SSR-safe: returns false when navigator/document are absent (server render).

export function isIOS(): boolean {
  if (typeof navigator === "undefined" || typeof document === "undefined") {
    return false;
  }

  const ua = navigator.userAgent;
  // iPadOS 13+ reports a desktop "Mac" UA, so also treat touch-capable Macs as iOS.
  return /iphone|ipad|ipod/i.test(ua) || (ua.includes("Mac") && "ontouchend" in document);
}
