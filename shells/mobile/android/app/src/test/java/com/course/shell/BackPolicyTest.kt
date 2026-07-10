package com.course.shell

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * BackPolicy is intentionally framework-free (no android.* imports) so it
 * can be exercised by a plain JVM unit test, matching FullscreenPolicyTest's
 * style.
 */
class BackPolicyTest {

    @Test
    fun `fullscreen with canGoBack true still exits fullscreen`() {
        assertEquals(
            BackPolicy.Action.ExitFullscreen,
            BackPolicy.decide(isVideoFullscreen = true, canGoBack = true)
        )
    }

    @Test
    fun `fullscreen with canGoBack false still exits fullscreen`() {
        assertEquals(
            BackPolicy.Action.ExitFullscreen,
            BackPolicy.decide(isVideoFullscreen = true, canGoBack = false)
        )
    }

    @Test
    fun `not fullscreen and canGoBack true goes back`() {
        assertEquals(
            BackPolicy.Action.GoBack,
            BackPolicy.decide(isVideoFullscreen = false, canGoBack = true)
        )
    }

    @Test
    fun `not fullscreen and canGoBack false exits app`() {
        assertEquals(
            BackPolicy.Action.ExitApp,
            BackPolicy.decide(isVideoFullscreen = false, canGoBack = false)
        )
    }
}
