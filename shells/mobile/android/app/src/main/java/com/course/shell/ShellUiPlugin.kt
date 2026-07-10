package com.course.shell

import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Bridges the web layer's fullscreen state to the native shell.
 *
 * WHY THIS EXISTS: some players -- notably the cross-origin Bunny iframe --
 * exit HTML5 video fullscreen WITHOUT firing the WebView's onHideCustomView
 * callback. This is a known Android WebView limitation for fullscreen
 * requested inside a cross-origin iframe: the exit does not propagate up to
 * the top-level WebChromeClient, so MainActivity never learns the video left
 * fullscreen and stays locked in sensor-landscape (confirmed on-device via the
 * ShellFS logcat trace -- the on-screen exit button produced no native
 * callback at all).
 *
 * The page's standard `fullscreenchange` DOM event IS reliable in that case,
 * so the injected fullscreen bridge (MainActivity.FULLSCREEN_BRIDGE_JS)
 * forwards the authoritative fullscreen state through this plugin and
 * MainActivity restores the correct orientation / system-bar state.
 *
 * Uses the same async Capacitor plugin bridge as [AttestPlugin] (exposed to JS
 * as `window.Capacitor.Plugins.ShellUi`), so it is confined to the frames the
 * bridge is available in and needs no separate, all-frames JavascriptInterface.
 *
 * Fail-safe: never rejects. A missing or non-[MainActivity] host simply
 * resolves without effect.
 */
@CapacitorPlugin(name = "ShellUi")
class ShellUiPlugin : Plugin() {

    @PluginMethod
    fun setVideoFullscreen(call: PluginCall) {
        val active = call.getBoolean("active", false) ?: false
        (activity as? MainActivity)?.let { host ->
            host.runOnUiThread { host.onWebFullscreenChange(active) }
        }
        call.resolve()
    }

    /**
     * Bridges the web layer's bottom-sheet "scrim" signal (Issue 2c) to the
     * native shell: recolors the status bar and navigation bar to gray while
     * a sheet is open, and reverts to white on close, via the injected
     * `shell:scrim` DOM listener (MainActivity.SCRIM_BRIDGE_JS). Same
     * async-plugin-bridge shape as [setVideoFullscreen]. Fail-safe: never
     * rejects. A missing or non-[MainActivity] host simply resolves without
     * effect.
     */
    @PluginMethod
    fun setStatusBarScrim(call: PluginCall) {
        val active = call.getBoolean("active", false) ?: false
        (activity as? MainActivity)?.let { host ->
            host.runOnUiThread { host.setStatusBarScrim(active) }
        }
        call.resolve()
    }
}
