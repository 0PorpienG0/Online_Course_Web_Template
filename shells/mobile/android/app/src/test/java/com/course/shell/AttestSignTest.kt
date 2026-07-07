package com.course.shell

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.assertNotNull
import org.junit.Test

/**
 * Golden-vector JUnit test for the Kotlin HMAC attestation signer.
 *
 * This is a DELIBERATE third independent implementation of the signing
 * scheme (see shells/desktop/src/attest-sign.ts + attest-sign.test.ts for
 * the TypeScript sibling). The golden vector below is the cross-side
 * anti-drift pin: if this file's output ever disagrees with the desktop
 * or server signature for the same inputs, THIS code (not the expected
 * value) is wrong. Do not "simplify" the message format without updating
 * the server and desktop shell in lockstep.
 *
 * NOTE: the signature differs from the desktop golden vector
 * (89d95469b69715977f6ed1ec435463991e33ea581b0aa6cf07210c2cc520c115)
 * ONLY because platform is "android" instead of "electron".
 */
class AttestSignTest {

    companion object {
        const val SECRET = "shell-attest-golden-vector-secret"
        const val METHOD = "POST"
        const val PATH = "/api/video-protect/mint"
        const val TIMESTAMP = 1751400000L
        const val PLATFORM = "android"
        const val VERSION = "1.0.0"
        const val MESSAGE = "POST\n/api/video-protect/mint\n1751400000\nandroid\n1.0.0"
        const val SIGNATURE = "2ea8d703e5b160d60bddeda9c0cf3a77591a79bafb7ad88862c7d8cc6ba1a897"
    }

    @Test
    fun `golden vector - buildAttestMessage produces the exact pinned message string`() {
        val message = AttestSign.buildAttestMessage(
            method = METHOD,
            path = PATH,
            timestamp = TIMESTAMP,
            platform = PLATFORM,
            version = VERSION
        )
        assertEquals(MESSAGE, message)
    }

    @Test
    fun `method case-insensitivity - lowercase method yields the same message as uppercase`() {
        val lower = AttestSign.buildAttestMessage(
            method = "post",
            path = PATH,
            timestamp = TIMESTAMP,
            platform = PLATFORM,
            version = VERSION
        )
        assertEquals(MESSAGE, lower)
    }

    @Test
    fun `golden vector - signAttestMessage produces the exact pinned lowercase-hex signature`() {
        val sig = AttestSign.signAttestMessage(MESSAGE, SECRET)
        assertEquals(SIGNATURE, sig)
    }

    @Test
    fun `method case-insensitivity - signing the lowercase-method message matches the golden signature`() {
        val message = AttestSign.buildAttestMessage(
            method = "post",
            path = PATH,
            timestamp = TIMESTAMP,
            platform = PLATFORM,
            version = VERSION
        )
        val sig = AttestSign.signAttestMessage(message, SECRET)
        assertEquals(SIGNATURE, sig)
    }

    @Test
    fun `buildAttestHeaders returns all 4 x-shell headers with correct shapes`() {
        val headers = AttestSign.buildAttestHeaders(
            method = METHOD,
            path = PATH,
            secret = SECRET,
            platform = PLATFORM,
            version = VERSION,
            timestamp = TIMESTAMP
        )

        assertEquals(PLATFORM, headers["x-shell-platform"])
        assertEquals(VERSION, headers["x-shell-version"])
        assertEquals(TIMESTAMP.toString(), headers["x-shell-ts"])
        assertNotNull(headers["x-shell-sig"])
        assertTrue(headers["x-shell-sig"]!!.matches(Regex("^[0-9a-f]{64}$")))
    }

    @Test
    fun `buildAttestHeaders with the fixed golden timestamp produces the golden signature`() {
        val headers = AttestSign.buildAttestHeaders(
            method = METHOD,
            path = PATH,
            secret = SECRET,
            platform = PLATFORM,
            version = VERSION,
            timestamp = TIMESTAMP
        )
        assertEquals(SIGNATURE, headers["x-shell-sig"])

        val independentMessage = AttestSign.buildAttestMessage(
            method = METHOD,
            path = PATH,
            timestamp = TIMESTAMP,
            platform = PLATFORM,
            version = VERSION
        )
        val independentSig = AttestSign.signAttestMessage(independentMessage, SECRET)
        assertEquals(headers["x-shell-sig"], independentSig)

        assertTrue(
            AttestSign.verifyAttestSignature(independentMessage, headers["x-shell-sig"]!!, SECRET)
        )
    }

    @Test
    fun `verify round-trips a freshly signed message`() {
        val msg = "GET\n/api/video-protect/heartbeat\n1751400123\nandroid\n1.0.0"
        val secret = "some-other-secret"
        val sig = AttestSign.signAttestMessage(msg, secret)
        assertTrue(AttestSign.verifyAttestSignature(msg, sig, secret))
    }

    @Test
    fun `verify rejects a tampered signature`() {
        val msg = "GET\n/api/video-protect/heartbeat\n1751400123\nandroid\n1.0.0"
        val secret = "some-other-secret"
        val sig = AttestSign.signAttestMessage(msg, secret)
        val tampered = sig.dropLast(1) + (if (sig.endsWith("0")) "1" else "0")
        assertFalse(AttestSign.verifyAttestSignature(msg, tampered, secret))
    }

    @Test
    fun `verify rejects a signature produced with the wrong secret`() {
        val msg = "GET\n/api/video-protect/heartbeat\n1751400123\nandroid\n1.0.0"
        val sig = AttestSign.signAttestMessage(msg, "secret-a")
        assertFalse(AttestSign.verifyAttestSignature(msg, sig, "secret-b"))
    }

    @Test
    fun `verify rejects a wrong-length garbage signature without throwing`() {
        val msg = "GET\n/api/video-protect/heartbeat\n1751400123\nandroid\n1.0.0"
        val result = AttestSign.verifyAttestSignature(msg, "deadbeef", "some-other-secret")
        assertFalse(result)
    }

    @Test
    fun `verify rejects a non-hex garbage signature without throwing`() {
        val msg = "GET\n/api/video-protect/heartbeat\n1751400123\nandroid\n1.0.0"
        val result = AttestSign.verifyAttestSignature(msg, "not-hex-zzzz", "some-other-secret")
        assertFalse(result)
    }
}
