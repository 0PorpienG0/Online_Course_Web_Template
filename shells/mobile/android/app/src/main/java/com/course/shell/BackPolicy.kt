package com.course.shell

/**
 * Pure decision for the hardware/gesture Back button. Framework-free so it
 * can be unit-tested on the JVM without Android. MainActivity maps the
 * result onto the real WebView / activity.
 */
object BackPolicy {
    enum class Action { ExitFullscreen, GoBack, ExitApp }

    /**
     * @param isVideoFullscreen whether HTML5 video fullscreen is active
     * @param canGoBack whether the WebView has back history
     */
    fun decide(isVideoFullscreen: Boolean, canGoBack: Boolean): Action = when {
        isVideoFullscreen -> Action.ExitFullscreen
        canGoBack -> Action.GoBack
        else -> Action.ExitApp
    }
}
