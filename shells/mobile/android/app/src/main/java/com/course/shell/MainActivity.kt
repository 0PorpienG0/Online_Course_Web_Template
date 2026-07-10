package com.course.shell

import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient
import com.getcapacitor.BridgeWebViewClient

/**
 * AM4 — FLAG_SECURE is set unconditionally, app-wide, once, for the whole
 * app (catalog + admin + player). This blocks screenshots, screen recording,
 * and the app-switcher thumbnail everywhere. There is NO per-screen toggle
 * and NO user-facing message.
 *
 * Accepted, silent tradeoff: this also blacks out casting / external
 * displays. This is preventive (S2) only — no capture-detection lives here;
 * that is iOS's job later.
 *
 * T6 / AM8 — nav-lock + origin-gated shim injection.
 *
 * The `@JavascriptInterface`/plugin bridge (AttestPlugin) and the injected
 * fetch-shim (assets/shim.js) are ambient to the whole WebView, so both must
 * be confined to the baked S8 origin (`ShellConfig.remoteOrigin`):
 *
 *  1. `shouldOverrideUrlLoading` pins top-level navigation to the baked
 *     origin. Any main-frame request that resolves to a different origin is
 *     sent to the system browser via ACTION_VIEW and never loads in this
 *     FLAG_SECURE/bridge-bearing WebView. Non-main-frame requests (XHR/
 *     fetch, HLS segments, iframes, images, etc.) are always left to
 *     Capacitor's own `BridgeWebViewClient` handling — they are never
 *     redirected to the browser.
 *  2. `onPageStarted` re-injects `assets/shim.js` via `evaluateJavascript`
 *     as early as possible on every page load, but only when the loaded
 *     page's origin equals the baked origin. The shim is idempotent
 *     (`window.__shellShim` guard), so re-injecting it on SPA client-side
 *     navigations inside the same origin is harmless.
 *
 * Fullscreen orientation + immersive — the `webChromeClient` override rotates
 * HTML5 `<video>` fullscreen to sensor-landscape and goes immersive (system
 * bars hidden), then restores locked-portrait with bars shown again on exit.
 * The WHAT of that decision is sourced from the unit-tested
 * [FullscreenPolicy] object, not decided here; this class only carries out
 * the framework calls (`setRequestedOrientation`,
 * `WindowInsetsControllerCompat` show/hide). `super.onShowCustomView` /
 * `super.onHideCustomView` are always called first so Capacitor's own
 * custom-view attach/detach runs before our orientation/immersive change,
 * keeping the FLAG_SECURE window and the watermark overlay intact.
 */
class MainActivity : BridgeActivity() {

    companion object {
        /**
         * Injected into the baked-origin top frame (origin-gated, alongside the
         * attest shim). Listens for the standard `fullscreenchange` DOM event --
         * which fires reliably even when a cross-origin iframe's fullscreen exit
         * fails to propagate onHideCustomView natively -- and forwards the
         * authoritative fullscreen state to [ShellUiPlugin]. Idempotent via the
         * `__shellFullscreenBridge` guard (SPA re-injection is harmless).
         * Fail-safe: any error is swallowed so it can never break the page.
         */
        private const val FULLSCREEN_BRIDGE_JS = """
(function () {
  var w = window;
  if (w.__shellFullscreenBridge) return;
  w.__shellFullscreenBridge = true;
  function notify() {
    var active = !!(document.fullscreenElement || document.webkitFullscreenElement);
    try {
      var p = w.Capacitor && w.Capacitor.Plugins && w.Capacitor.Plugins.ShellUi;
      if (p && typeof p.setVideoFullscreen === 'function') {
        p.setVideoFullscreen({ active: active });
      }
    } catch (e) {}
  }
  document.addEventListener('fullscreenchange', notify, true);
  document.addEventListener('webkitfullscreenchange', notify, true);
})();
"""

        /**
         * Issue 2c — injected into the baked-origin top frame (same
         * origin gate as [FULLSCREEN_BRIDGE_JS]). Listens for the web app's
         * `shell:scrim` CustomEvent -- dispatched on `window` when a bottom
         * sheet opens/closes -- and forwards `detail.active` to
         * [ShellUiPlugin.setStatusBarScrim], which recolors the status/nav
         * bars via [setStatusBarScrim]. Idempotent via the
         * `__shellScrimBridge` guard (SPA re-injection is harmless).
         * Fail-safe: any error is swallowed so it can never break the page.
         */
        private const val SCRIM_BRIDGE_JS = """
(function () {
  var w = window;
  if (w.__shellScrimBridge) return;
  w.__shellScrimBridge = true;
  w.addEventListener('shell:scrim', function (e) {
    try {
      var active = e && e.detail && e.detail.active;
      var p = w.Capacitor && w.Capacitor.Plugins && w.Capacitor.Plugins.ShellUi;
      if (p && typeof p.setStatusBarScrim === 'function') {
        p.setStatusBarScrim({ active: !!active });
      }
    } catch (e2) {}
  });
})();
"""
    }

    /** Cached contents of assets/shim.js. Loaded lazily; empty on failure. */
    private var cachedShimJs: String? = null

    /**
     * True while HTML5 video fullscreen (onShowCustomView..onHideCustomView)
     * is active. Used both by the portrait-restore belt-and-suspenders in
     * onConfigurationChanged (Fix 2) and by the back-button handling (Fix 5).
     */
    private var isVideoFullscreen = false

    override fun onCreate(savedInstanceState: Bundle?) {
        // Capacitor 6 requires plugins to be registered before super.onCreate,
        // otherwise the bridge will not pick them up.
        registerPlugin(AttestPlugin::class.java)
        registerPlugin(ShellUiPlugin::class.java)

        super.onCreate(savedInstanceState)

        // AM4: unconditional, app-wide FLAG_SECURE (see class doc above).
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )

        // Kill the root-page rubber-band/edge-glow effect app-wide: this is
        // a native app shell, not a browser tab, so the overscroll bounce
        // reads as a bug rather than a platform affordance.
        bridge.webView.overScrollMode = View.OVER_SCROLL_NEVER

        // Fix 4: solid white system bars with dark icons in windowed (portrait)
        // layout. The app is light-only, so a white status/nav bar with dark
        // icons matches the UI. setDecorFitsSystemWindows(true) is the windowed
        // baseline (applyWindowState flips it to false only during fullscreen and
        // back to true on restore, so these colors persist across the toggle).
        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.WHITE
        window.navigationBarColor = Color.WHITE
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = true   // dark icons on white status bar
            isAppearanceLightNavigationBars = true // dark icons on white nav bar
        }

        // T6 / AM8: attach the nav-lock + shim-injection WebViewClient. This
        // must run after super.onCreate() so `bridge`/`bridge.webView` exist.
        // Subclassing BridgeWebViewClient (NOT a bare WebViewClient) keeps
        // all of Capacitor's own request handling (asset/plugin URL
        // interception, SSL pinning hooks, etc.) intact; we only override
        // the two callbacks AM8 requires.
        bridge.webView.webViewClient = object : BridgeWebViewClient(bridge) {

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                // Only gate top-level (main-frame) navigation. Subresource
                // loads (fetch/XHR, HLS segments, iframes, etc.) must never
                // be hijacked to the browser -- defer those to Capacitor.
                if (!request.isForMainFrame) {
                    return super.shouldOverrideUrlLoading(view, request)
                }

                val url = request.url
                return if (isSameOrigin(url)) {
                    // Same-origin top-level nav: let the WebView load it
                    // normally (Capacitor keeps handling it from here).
                    false
                } else {
                    // Off-origin top-level nav: never load in this
                    // FLAG_SECURE/bridge-bearing WebView. Hand off to the
                    // system browser instead.
                    openInSystemBrowser(url)
                    true
                }
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)

                // AM8: inject the shim as early as possible, but ONLY when
                // the loaded document's origin matches the baked origin.
                // Foreign frames/origins never get the shim.
                val pageUri = url?.let(Uri::parse)
                if (pageUri != null && isSameOrigin(pageUri)) {
                    val js = loadShimJs()
                    if (js.isNotEmpty()) {
                        view.evaluateJavascript(js, null)
                    }
                    // Fullscreen exit bridge: the reliable exit signal for
                    // players whose cross-origin iframe swallows onHideCustomView
                    // (see ShellUiPlugin). Same origin gate as the shim -- only
                    // the baked S8 origin ever gets the ShellUi bridge call.
                    view.evaluateJavascript(FULLSCREEN_BRIDGE_JS, null)
                    // Issue 2c: bottom-sheet scrim bridge -- forwards the web
                    // app's `shell:scrim` CustomEvent to setStatusBarScrim.
                    // Same origin gate as the shim and the fullscreen bridge.
                    view.evaluateJavascript(SCRIM_BRIDGE_JS, null)
                }
            }
        }

        // Locked-portrait outside of HTML5 video fullscreen (see class doc's
        // "Fullscreen orientation + immersive" note).
        requestedOrientation = FullscreenPolicy.default.orientation

        // Fullscreen orientation + immersive: attach the chrome-client
        // override that drives FullscreenPolicy's decision on HTML5 video
        // fullscreen enter/exit. Subclassing BridgeWebChromeClient (NOT a
        // bare WebChromeClient) keeps Capacitor's own custom-view handling
        // intact; we only add the orientation/immersive side effect on top
        // of it.
        bridge.webView.webChromeClient = object : BridgeWebChromeClient(bridge) {

            override fun onShowCustomView(view: View, callback: WebChromeClient.CustomViewCallback) {
                // Let Capacitor attach the fullscreen custom view first (this
                // keeps the FLAG_SECURE window + the watermark overlay intact),
                // then apply our orientation/immersive decision on top.
                //
                // CRITICAL ordering: super.onShowCustomView() synchronously
                // invokes our onHideCustomView() -- the WebView hides any prior
                // custom view before showing the new one. That nested hide sets
                // isVideoFullscreen = false and applies the windowed default.
                // We must therefore set the flag true and apply the fullscreen
                // window state AFTER super returns; otherwise the nested hide
                // leaves the flag false while we are actually in fullscreen,
                // inverting every guard (belt, suspenders, back-button) and
                // snapping the video straight back to portrait. Proven via the
                // ShellFS logcat trace.
                super.onShowCustomView(view, callback)
                isVideoFullscreen = true
                applyWindowState(FullscreenPolicy.onShowCustomView())
            }

            override fun onHideCustomView() {
                isVideoFullscreen = false
                super.onHideCustomView()
                applyWindowState(FullscreenPolicy.onHideCustomView())
                // Fix 2 belt: the WebView's own fullscreen teardown can clobber
                // the orientation AND the system-bar visibility we restored
                // above (observed as the app stuck in landscape, or the status
                // bar missing, after exiting fullscreen). Re-assert the full
                // windowed default once teardown has settled by posting to the
                // decor view.
                //
                // GUARDED by !isVideoFullscreen -- the same invariant the
                // suspenders use. super.onShowCustomView() triggers a nested
                // onHideCustomView (which posts one of these) while ENTERING
                // fullscreen; by the time that runnable executes, onShowCustomView
                // has already set isVideoFullscreen = true, so the stale belt
                // no-ops instead of dragging a legitimately-landscape fullscreen
                // back to portrait with bars shown.
                window.decorView.post {
                    if (!isVideoFullscreen) {
                        applyWindowState(FullscreenPolicy.onHideCustomView())
                    }
                }
            }
        }
    }

    /**
     * Fix 2 suspenders: manifest configChanges keeps the activity alive
     * across rotation (see class doc), so a stray landscape configuration
     * that slips through outside of video fullscreen (e.g. a race with the
     * onHideCustomView belt above) is caught here and reverted to portrait.
     * Pure decision lives in [FullscreenPolicy.shouldReassertPortrait].
     */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val isLandscape = newConfig.orientation == Configuration.ORIENTATION_LANDSCAPE
        if (FullscreenPolicy.shouldReassertPortrait(isVideoFullscreen, isLandscape)) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
    }

    /**
     * Web-authoritative fullscreen signal, forwarded from the page's
     * `fullscreenchange` event by [ShellUiPlugin]. This is the ONLY reliable
     * exit trigger for players whose cross-origin iframe exits HTML5 fullscreen
     * without ever firing the WebView's onHideCustomView (proven via the
     * ShellFS logcat trace: the on-screen exit button produced no native
     * callback at all, leaving the activity stuck in sensor-landscape).
     *
     * Idempotent: re-applies the matching window state only on an actual
     * change, so it coexists with the native onShowCustomView enter path (both
     * converge on the same [FullscreenPolicy] state; whichever fires first
     * wins and the other no-ops). Always invoked on the UI thread.
     */
    fun onWebFullscreenChange(active: Boolean) {
        if (active == isVideoFullscreen) return
        isVideoFullscreen = active
        applyWindowState(
            if (active) FullscreenPolicy.onShowCustomView()
            else FullscreenPolicy.onHideCustomView()
        )
    }

    /**
     * Issue 2c — web-authoritative bottom-sheet scrim signal, forwarded from
     * the page's `shell:scrim` CustomEvent by [ShellUiPlugin]. Recolors the
     * status bar and navigation bar to gray (`#B3B3B3`) while [active], and
     * reverts both to white on close, mirroring the Fix 4 windowed baseline
     * in `onCreate` -- colors are always set explicitly rather than assumed,
     * so this is robust regardless of prior state. Icons stay DARK in both
     * states (`isAppearanceLightStatusBars` / `isAppearanceLightNavigationBars`
     * stay `true`), since the app is light-only and gray is light enough for
     * dark icons to remain legible.
     *
     * Bottom sheets are only reachable from non-fullscreen windowed touch, so
     * this never runs concurrently with [applyWindowState]'s fullscreen
     * immersive path in practice; it only ever touches `statusBarColor` /
     * `navigationBarColor` / bar-appearance, never orientation or bar
     * visibility, so even a theoretical overlap can't fight the fullscreen
     * state machine.
     *
     * Already invoked on the UI thread by [ShellUiPlugin.setStatusBarScrim]
     * (via `host.runOnUiThread`), matching how [onWebFullscreenChange] is
     * threaded -- no double-wrap here.
     */
    fun setStatusBarScrim(active: Boolean) {
        val color = if (active) Color.parseColor("#B3B3B3") else Color.WHITE
        window.statusBarColor = color
        window.navigationBarColor = color
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
    }

    /**
     * Fix 5 — hardware/gesture Back button. Immediate, no double-tap
     * "press again to exit" toast. The WHAT is decided by the unit-tested
     * [BackPolicy] object (reusing the existing [isVideoFullscreen] flag);
     * this override only carries out the framework call:
     *  - video fullscreen active -> exit fullscreen via
     *    `document.exitFullscreen()`, routing through the same
     *    onHideCustomView path as a user tapping the native exit control
     *    (restores portrait/bars, does not tear down the custom view here).
     *  - else, WebView has back history -> `goBack()` (Next.js SPA history).
     *  - else -> fall through to the legacy activity-finish behavior.
     *
     * Deliberately keeps the classic `onBackPressed` override rather than
     * opting into the Android 13+ predictive-back `OnBackPressedDispatcher`.
     */
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun onBackPressed() {
        when (BackPolicy.decide(isVideoFullscreen, bridge.webView.canGoBack())) {
            BackPolicy.Action.ExitFullscreen ->
                bridge.webView.evaluateJavascript("document.exitFullscreen()", null)
            BackPolicy.Action.GoBack -> bridge.webView.goBack()
            BackPolicy.Action.ExitApp -> super.onBackPressed()
        }
    }

    /**
     * Compares [uri]'s origin (scheme + host + port, with scheme-default
     * ports normalized) against the baked S8 origin
     * (`ShellConfig.remoteOrigin`). Null-safe: an unparseable/opaque URI (or
     * an unparseable baked origin) is treated as NOT same-origin, which
     * routes nav to the browser and skips shim injection -- the fail-safe
     * direction for both call sites.
     */
    private fun isSameOrigin(uri: Uri): Boolean {
        val candidate = originTriple(uri) ?: return false
        val baked = originTriple(Uri.parse(ShellConfig.remoteOrigin)) ?: return false
        return candidate == baked
    }

    /** Extracts a (scheme, host, port) triple with default ports filled in. */
    private fun originTriple(uri: Uri): Triple<String, String, Int>? {
        val scheme = uri.scheme?.lowercase() ?: return null
        val host = uri.host?.lowercase() ?: return null
        val port = if (uri.port != -1) uri.port else defaultPortFor(scheme)
        return Triple(scheme, host, port)
    }

    private fun defaultPortFor(scheme: String): Int = when (scheme) {
        "http" -> 80
        "https" -> 443
        else -> -1
    }

    /** Sends an off-origin top-level nav to the system browser via ACTION_VIEW. */
    private fun openInSystemBrowser(url: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, url))
        } catch (_: Exception) {
            // No activity can handle this URL (e.g. an exotic/malformed
            // scheme) -- swallow. Returning true from
            // shouldOverrideUrlLoading already stopped it from loading in
            // this WebView, which is the security-relevant part.
        }
    }

    /**
     * Loads and caches assets/shim.js. Read failures are swallowed and
     * yield an empty string so injection is silently skipped rather than
     * crashing the app (fail-safe, matching AttestPlugin's fail-safe
     * contract).
     */
    private fun loadShimJs(): String {
        cachedShimJs?.let { return it }
        val js = try {
            assets.open("shim.js").bufferedReader().use { it.readText() }
        } catch (_: Exception) {
            ""
        }
        cachedShimJs = js
        return js
    }

    /**
     * Applies a [FullscreenPolicy.WindowState]: sets the activity's requested
     * orientation and toggles immersive mode (system bars). Used on HTML5 video
     * fullscreen enter/exit. The activity's manifest configChanges already
     * includes `orientation|screenSize`, so setRequestedOrientation does NOT
     * recreate the activity. FLAG_SECURE is a window flag and is unaffected.
     *
     * `setDecorFitsSystemWindows(false)` MUST accompany the hide() call: on
     * several OEM skins (notably Samsung One UI) `WindowInsetsControllerCompat
     * .hide(systemBars())` alone leaves the status bar visible unless the window
     * is also told to draw edge-to-edge. We flip it back to `true` on restore so
     * windowed (portrait) layout keeps insetting content below the status bar.
     *
     * Fix 3 — `state.drawIntoCutout` additionally toggles
     * `layoutInDisplayCutoutMode` so the immersive video fullscreen also
     * draws into the notch/cutout strip (top notch in portrait, the
     * landscape left-edge strip once rotated) instead of letterboxing it.
     * This API is only available from API 28 (P); older devices simply keep
     * the OS default cutout handling. Restore always flips it back to
     * `LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT` so windowed (portrait) layout
     * letterboxes the cutout again.
     */
    private fun applyWindowState(state: FullscreenPolicy.WindowState) {
        requestedOrientation = state.orientation
        WindowCompat.setDecorFitsSystemWindows(window, !state.barsHidden)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = if (state.drawIntoCutout) {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                } else {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT
                }
            }
        }
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (state.barsHidden) {
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }
}
