package com.course.shell

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * AM1 / ER2 — async native signing bridge.
 *
 * Exposes a single async `sign(method, path)` call to the webview's JS via
 * Capacitor's plugin message-passing (NOT a synchronous JS interface). Async
 * is required so a future iOS/WKWebView re-host (which is async-only) can
 * implement the identical `Attest.sign()` contract with zero JS-shim rewrite.
 *
 * Only the four freshly-computed `x-shell-*` headers ever cross into JS — the
 * HMAC secret (ShellConfig.shellSecret) never leaves this process's native
 * code and must never be logged or included in any resolved/rejected payload.
 *
 * Fail-safe contract: signing must never reject the call. Any failure
 * (missing/blank args, unexpected throwable) resolves an EMPTY JSObject so
 * the JS shim can proceed and send the request unsigned. The server fails
 * open by default (ATTEST_ENFORCE off), so an unsigned request still
 * succeeds — a hard rejection here would needlessly break playback.
 */
@CapacitorPlugin(name = "Attest")
class AttestPlugin : Plugin() {

    @PluginMethod
    fun sign(call: PluginCall) {
        try {
            val method = call.getString("method")
            val path = call.getString("path")

            if (method.isNullOrBlank() || path.isNullOrBlank()) {
                // Fail-safe: missing/invalid input -> resolve empty, never reject.
                call.resolve(JSObject())
                return
            }

            val headers = AttestSign.buildAttestHeaders(
                method = method,
                path = path,
                secret = ShellConfig.shellSecret,
                platform = ShellConfig.platform,
                version = ShellConfig.version
            )

            val result = JSObject()
            for ((key, value) in headers) {
                result.put(key, value)
            }
            call.resolve(result)
        } catch (t: Throwable) {
            // Fail-safe: never reject, never log the secret or the throwable's
            // message (it could theoretically embed sensitive state). Resolve
            // empty so the shim proceeds unsigned.
            call.resolve(JSObject())
        }
    }
}
