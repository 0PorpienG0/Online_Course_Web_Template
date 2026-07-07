package com.course.shell

/**
 * S8 "baked config" — native-side mirror of `shells/mobile/src/config.ts`.
 *
 * This is the AUTHORITATIVE holder of the HMAC secret. The TS `config.ts`
 * module also defines a `shellSecret`, but that copy is a JS-visible dev
 * placeholder only — real signing happens natively (AttestPlugin -> AttestSign)
 * so the secret is never exposed to the webview's JS context. The secret is
 * still "soft v1" (build-time-baked, extractable by a determined reverse
 * engineer of the APK) — see SB3 — but keeping it native at least means it
 * never crosses the JS bridge or shows up in a JS heap dump / web inspector.
 *
 * Values are injected at build time via `BuildConfig` fields declared in
 * `android/app/build.gradle` (see `buildConfigField` for
 * ATTEST_SHELL_SECRET / SHELL_REMOTE_URL), which in turn read from Gradle
 * project properties or environment variables with dev-safe defaults.
 */
object ShellConfig {

    /** Platform identifier sent in the signed header payload. */
    const val platform: String = "android"

    /** Shell version sent in the signed header payload. Mirrors package.json. */
    const val version: String = "1.0.0"

    /** The only two endpoints that get signed headers injected (SB4). */
    val gatedPaths: List<String> = listOf(
        "/api/video-protect/mint",
        "/api/video-protect/heartbeat"
    )

    /**
     * HMAC secret used to sign injected headers on gated API requests.
     * Baked at build time via BuildConfig; never sent to JS.
     */
    val shellSecret: String
        get() = BuildConfig.ATTEST_SHELL_SECRET

    /** The web app URL this shell loads via Capacitor's remote `server.url`. */
    val remoteUrl: String
        get() = BuildConfig.SHELL_REMOTE_URL

    /**
     * Derives just the origin (scheme://host[:port]) of [remoteUrl], for
     * callers that need to compare/gate against the baked origin (e.g. nav
     * lock in T6) without pulling in a full URL-parsing dependency.
     */
    val remoteOrigin: String
        get() {
            val url = remoteUrl
            val schemeEnd = url.indexOf("://")
            if (schemeEnd == -1) return url
            val afterScheme = schemeEnd + 3
            val pathStart = url.indexOf('/', afterScheme)
            return if (pathStart == -1) url else url.substring(0, pathStart)
        }
}
