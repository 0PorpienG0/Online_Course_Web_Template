package com.course.shell

import android.content.pm.ActivityInfo
import android.view.WindowManager.LayoutParams
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Anti-drift pin for FullscreenPolicy's plain-Int orientation constants
 * against the real android.content.pm.ActivityInfo constants, plus the
 * enter/exit fullscreen behavior contract.
 *
 * FullscreenPolicy is intentionally framework-free (no android.* imports)
 * so it can be exercised by a plain JVM unit test. ActivityInfo is only a
 * compile-time int-constant holder, so referencing its constants here
 * resolves fine on the unit-test classpath without Robolectric. If
 * FullscreenPolicy's literal orientation ints ever drift from the real
 * ActivityInfo values, the pin test below fails first.
 */
class FullscreenPolicyTest {

    @Test
    fun `onShowCustomView returns sensor-landscape with bars hidden`() {
        val state = FullscreenPolicy.onShowCustomView()
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE, state.orientation)
        assertTrue(state.barsHidden)
    }

    @Test
    fun `onHideCustomView returns locked portrait with bars shown`() {
        val state = FullscreenPolicy.onHideCustomView()
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, state.orientation)
        assertFalse(state.barsHidden)
    }

    @Test
    fun `default state is locked portrait with bars shown`() {
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, FullscreenPolicy.default.orientation)
        assertFalse(FullscreenPolicy.default.barsHidden)
    }

    @Test
    fun `onHideCustomView equals default state`() {
        assertEquals(FullscreenPolicy.default, FullscreenPolicy.onHideCustomView())
    }

    @Test
    fun `orientation constants match the real ActivityInfo values`() {
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE, FullscreenPolicy.ORIENTATION_SENSOR_LANDSCAPE)
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, FullscreenPolicy.ORIENTATION_PORTRAIT)
    }

    @Test
    fun `show then hide restores the default state`() {
        val shown = FullscreenPolicy.onShowCustomView()
        assertTrue(shown != FullscreenPolicy.default)

        val hidden = FullscreenPolicy.onHideCustomView()
        assertEquals(FullscreenPolicy.default, hidden)
    }

    @Test
    fun `drawIntoCutout tracks barsHidden on show`() {
        val state = FullscreenPolicy.onShowCustomView()
        assertTrue(state.barsHidden)
        assertTrue(state.drawIntoCutout)
    }

    @Test
    fun `drawIntoCutout tracks barsHidden on hide and default`() {
        assertFalse(FullscreenPolicy.default.barsHidden)
        assertFalse(FullscreenPolicy.default.drawIntoCutout)

        val hidden = FullscreenPolicy.onHideCustomView()
        assertFalse(hidden.barsHidden)
        assertFalse(hidden.drawIntoCutout)
    }

    @Test
    fun `cutout mode constants match the real LayoutParams values`() {
        assertEquals(
            LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES,
            FullscreenPolicy.CUTOUT_MODE_SHORT_EDGES
        )
        assertEquals(
            LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT,
            FullscreenPolicy.CUTOUT_MODE_DEFAULT
        )
    }

    @Test
    fun `shouldReassertPortrait is true when not fullscreen and landscape`() {
        assertTrue(FullscreenPolicy.shouldReassertPortrait(isVideoFullscreen = false, isLandscape = true))
    }

    @Test
    fun `shouldReassertPortrait is false when not fullscreen and portrait`() {
        assertFalse(FullscreenPolicy.shouldReassertPortrait(isVideoFullscreen = false, isLandscape = false))
    }

    @Test
    fun `shouldReassertPortrait is false when fullscreen and landscape`() {
        assertFalse(FullscreenPolicy.shouldReassertPortrait(isVideoFullscreen = true, isLandscape = true))
    }

    @Test
    fun `shouldReassertPortrait is false when fullscreen and portrait`() {
        assertFalse(FullscreenPolicy.shouldReassertPortrait(isVideoFullscreen = true, isLandscape = false))
    }
}
