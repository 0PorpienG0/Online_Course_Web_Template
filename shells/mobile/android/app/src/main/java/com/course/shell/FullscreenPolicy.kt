package com.course.shell

/**
 * Fullscreen orientation/immersive-mode DECISION logic for HTML5 video
 * fullscreen enter/exit, Android/Kotlin.
 *
 * This object encodes only the WHAT-to-do decision (which orientation lock
 * and bars-visibility state should be active). The untestable Android
 * framework calls that carry out that decision — setRequestedOrientation,
 * WindowInsetsController show/hide — live in MainActivity, which consumes
 * this object's output. Keeping this file free of android.* imports means
 * it can be exercised by a plain JVM unit test (no Robolectric, no
 * instrumentation, no emulator).
 *
 * The orientation ints below are the literal values of the corresponding
 * android.content.pm.ActivityInfo constants, kept as plain Int constants so
 * this object stays framework-free. FullscreenPolicyTest pins those
 * literals against the real ActivityInfo constants — if they ever drift,
 * that test fails first.
 */
object FullscreenPolicy {

    /** == android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE */
    const val ORIENTATION_SENSOR_LANDSCAPE = 6

    /** == android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT */
    const val ORIENTATION_PORTRAIT = 1

    /** The desired orientation lock and system-bars visibility at a point in time. */
    data class WindowState(val orientation: Int, val barsHidden: Boolean)

    /**
     * The app's baseline window state outside of video fullscreen: locked
     * portrait, system bars visible.
     */
    val default: WindowState = WindowState(ORIENTATION_PORTRAIT, barsHidden = false)

    /**
     * Decision for entering HTML5 video fullscreen (onShowCustomView):
     * rotate to sensor-landscape and go immersive (hide bars).
     */
    fun onShowCustomView(): WindowState = WindowState(ORIENTATION_SENSOR_LANDSCAPE, barsHidden = true)

    /**
     * Decision for exiting HTML5 video fullscreen (onHideCustomView):
     * restore the locked-portrait default with bars shown again.
     */
    fun onHideCustomView(): WindowState = default
}
