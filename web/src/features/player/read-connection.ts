import type { ConnectionInfo } from "./should-prefetch-thumbnails";

// ---------------------------------------------------------------------------
// D5 — defensive read of navigator.connection (the call-site half of the
// connection-aware gating; the decision half lives in the PURE
// shouldPrefetchThumbnails util, which this feeds).
//
// `navigator.connection` (a.k.a. the moz/webkit-prefixed aliases) is part of
// the Network Information API, which is NOT in standard lib.dom and is absent
// on iOS/Safari (Android-family only). So read it narrowly typed (no `any`) and
// SSR-safe: return undefined when navigator is unavailable or the API is
// missing, which the pure util treats as "allow prefetch".
// ---------------------------------------------------------------------------
export function readConnection(): ConnectionInfo | undefined {
  if (typeof navigator === "undefined") return undefined;
  const nav = navigator as Navigator & {
    connection?: ConnectionInfo;
    mozConnection?: ConnectionInfo;
    webkitConnection?: ConnectionInfo;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
}
