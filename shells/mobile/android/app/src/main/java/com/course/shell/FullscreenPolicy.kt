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

    /** == android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES */
    const val CUTOUT_MODE_SHORT_EDGES = 1

    /** == android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT */
    const val CUTOUT_MODE_DEFAULT = 0

    /**
     * The desired orientation lock, system-bars visibility, and
     * display-cutout drawing behavior at a point in time. [drawIntoCutout]
     * tracks [barsHidden]: when the bars are hidden for immersive video
     * fullscreen, content should also draw into the notch/cutout area
     * (letterboxing it otherwise reads as a black bar next to the video).
     */
    data class WindowState(val orientation: Int, val barsHidden: Boolean, val drawIntoCutout: Boolean)

    /**
     * The app's baseline window state outside of video fullscreen: locked
     * portrait, system bars visible, cutout letterboxed (default).
     */
    val default: WindowState = WindowState(ORIENTATION_PORTRAIT, barsHidden = false, drawIntoCutout = false)

    /**
     * Decision for entering HTML5 video fullscreen (onShowCustomView):
     * rotate to sensor-landscape, go immersive (hide bars), and draw into
     * the display cutout.
     */
    fun onShowCustomView(): WindowState =
        WindowState(ORIENTATION_SENSOR_LANDSCAPE, barsHidden = true, drawIntoCutout = true)

    /**
     * Decision for exiting HTML5 video fullscreen (onHideCustomView):
     * restore the locked-portrait default with bars shown again.
     */
    fun onHideCustomView(): WindowState = default

    /**
     * True when the activity must force itself back to portrait: we are NOT in
     * video fullscreen yet the device/app is currently landscape (e.g. the
     * WebView's onHideCustomView left a stale sensor-landscape lock, or a config
     * change slipped through). Used by MainActivity.onConfigurationChanged.
     */
    fun shouldReassertPortrait(isVideoFullscreen: Boolean, isLandscape: Boolean): Boolean =
        !isVideoFullscreen && isLandscape
}
