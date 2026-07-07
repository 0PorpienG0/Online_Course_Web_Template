/**
 * T4 — injectable entry point.
 *
 * This file is bundled (via `npm run build:shim`) into a standalone IIFE and
 * evaluated at document-start inside the WebView, BEFORE the remote web
 * app's own scripts run. It has no bundler-level dependency on
 * `@capacitor/core` — the injected context is the third-party web app, not
 * our own shell bundle — so the native bridge is reached only through the
 * ambient `window.Capacitor` global that Capacitor's own runtime installs.
 *
 * T6 owns actually wiring this asset into the WebViewClient's
 * `evaluateJavascript` call at document-start on the baked origin.
 */
import { createFetchShim, GATED_PATHS } from "./shim-core";

/** Minimal ambient shape of the Capacitor global as seen from injected JS. */
interface CapacitorGlobal {
  Plugins?: {
    Attest?: {
      sign?: (options: { method: string; path: string }) => Promise<Record<string, string>>;
    };
  };
}

(function installShellFetchShim() {
  const win = window as typeof window & {
    __shellShim?: boolean;
    Capacitor?: CapacitorGlobal;
  };

  // Idempotent: SPA client-navigation or repeated document-start injection
  // must not double-wrap window.fetch.
  if (win.__shellShim) return;
  win.__shellShim = true;

  const sign = async (method: string, path: string): Promise<Record<string, string>> => {
    // Resolved fresh on every call: the Capacitor plugin proxy may not be
    // ready yet at document-start injection time, so capturing this once at
    // install time can permanently bind `undefined` even after the bridge
    // becomes available.
    const nativeSign = win.Capacitor?.Plugins?.Attest?.sign;
    if (typeof nativeSign !== "function") {
      // Bridge unavailable (e.g. plugin not registered) — fail safe, unsigned.
      return {};
    }
    return nativeSign({ method, path });
  };

  const originalFetch = win.fetch.bind(win);

  win.fetch = createFetchShim({
    originalFetch,
    sign,
    selfOrigin: location.origin,
    gatedPaths: GATED_PATHS,
  });
})();
