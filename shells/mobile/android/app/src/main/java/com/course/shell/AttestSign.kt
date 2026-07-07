package com.course.shell

import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.math.floor

/**
 * Shell-side HMAC attestation signing (S1 / D2), Android/Kotlin port.
 *
 * This object intentionally DUPLICATES the desktop shell's attest-sign.ts
 * (and the server's attest-hmac.ts) logic rather than sharing code across
 * platforms/build pipelines. The golden vector in AttestSignTest.kt is the
 * cross-side anti-drift pin: if this file's output ever disagrees with the
 * desktop or server signature for the same inputs, that test fails first.
 * Do not "simplify" the message format without updating the other two
 * implementations in lockstep.
 */
object AttestSign {

    private const val HMAC_ALGORITHM = "HmacSHA256"
    private val HEX_CHARS = "0123456789abcdef".toCharArray()

    /**
     * Builds the exact signed message string:
     *   `METHOD\npath\nts\nplatform\nversion`
     * Method is uppercased; timestamp is truncated to an integer string.
     */
    fun buildAttestMessage(
        method: String,
        path: String,
        timestamp: Any,
        platform: String,
        version: String
    ): String {
        val upperMethod = method.uppercase()
        val ts = truncateTimestamp(timestamp)
        return listOf(upperMethod, path, ts, platform, version).joinToString("\n")
    }

    /** HMAC-SHA256 of `message` with `secret`, as lowercase hex. */
    fun signAttestMessage(message: String, secret: String): String {
        val mac = Mac.getInstance(HMAC_ALGORITHM)
        val keySpec = SecretKeySpec(secret.toByteArray(Charsets.UTF_8), HMAC_ALGORITHM)
        mac.init(keySpec)
        val digest = mac.doFinal(message.toByteArray(Charsets.UTF_8))
        return toLowerHex(digest)
    }

    /**
     * Recomputes the HMAC for `message` and compares it to `signature`.
     * Never throws on malformed/wrong-length/non-hex input — any such
     * input is simply treated as "not equal".
     */
    fun verifyAttestSignature(message: String, signature: String, secret: String): Boolean {
        val expected = signAttestMessage(message, secret)
        val expectedBytes = hexToBytesOrNull(expected) ?: return false
        val actualBytes = hexToBytesOrNull(signature) ?: return false
        if (expectedBytes.size != actualBytes.size) return false
        return MessageDigest.isEqual(expectedBytes, actualBytes)
    }

    /**
     * Convenience for the Android request interceptor: builds the message,
     * signs it, and returns the four `x-shell-*` headers to inject.
     * `timestamp` defaults to the current unix time (seconds) when omitted.
     */
    fun buildAttestHeaders(
        method: String,
        path: String,
        secret: String,
        platform: String,
        version: String,
        timestamp: Long? = null
    ): Map<String, String> {
        val ts = timestamp ?: (System.currentTimeMillis() / 1000)
        val message = buildAttestMessage(
            method = method,
            path = path,
            timestamp = ts,
            platform = platform,
            version = version
        )
        val signature = signAttestMessage(message, secret)
        return mapOf(
            "x-shell-platform" to platform,
            "x-shell-version" to version,
            "x-shell-ts" to truncateTimestamp(ts),
            "x-shell-sig" to signature
        )
    }

    private fun truncateTimestamp(timestamp: Any): String {
        val asDouble = when (timestamp) {
            is Long -> timestamp.toDouble()
            is Int -> timestamp.toDouble()
            is Double -> timestamp
            is Float -> timestamp.toDouble()
            is String -> timestamp.toDoubleOrNull()
                ?: throw IllegalArgumentException("timestamp string is not numeric: $timestamp")
            else -> throw IllegalArgumentException("unsupported timestamp type: ${timestamp::class}")
        }
        val truncated = if (asDouble < 0) kotlin.math.ceil(asDouble) else floor(asDouble)
        return truncated.toLong().toString()
    }

    private fun toLowerHex(bytes: ByteArray): String {
        val out = CharArray(bytes.size * 2)
        for (i in bytes.indices) {
            val v = bytes[i].toInt() and 0xFF
            out[i * 2] = HEX_CHARS[v ushr 4]
            out[i * 2 + 1] = HEX_CHARS[v and 0x0F]
        }
        return String(out)
    }

    private fun hexToBytesOrNull(hex: String): ByteArray? {
        if (hex.length % 2 != 0) return null
        val out = ByteArray(hex.length / 2)
        for (i in out.indices) {
            val hi = Character.digit(hex[i * 2], 16)
            val lo = Character.digit(hex[i * 2 + 1], 16)
            if (hi == -1 || lo == -1) return null
            out[i] = ((hi shl 4) or lo).toByte()
        }
        return out
    }
}
