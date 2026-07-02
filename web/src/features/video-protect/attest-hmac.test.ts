import { describe, it, expect } from "vitest";
import {
  buildAttestMessage,
  signAttestMessage,
  verifyAttestSignature,
  type AttestMessageInput,
} from "./attest-hmac";

// S1/D2 — Golden-vector pin for the shared shell-attestation HMAC primitive.
//
// This exact logic (~10 lines) is DUPLICATED in `shells/desktop/` (not
// shared via a package, per decision D2). The anti-drift mechanism is this
// golden vector: it must be copied VERBATIM into the future
// `shells/desktop/` golden-vector test. If either side's implementation
// drifts from this vector, that side's test fails — that's the whole
// mechanism, so treat this vector as immutable once the desktop shell exists.

const GOLDEN_VECTOR: AttestMessageInput = {
  method: "POST",
  path: "/api/video-protect/mint",
  timestamp: 1751400000,
  platform: "electron",
  version: "1.0.0",
};
const GOLDEN_SECRET = "shell-attest-golden-vector-secret";

// Canonical message format, pinned literally (not just its digest) so the
// `${method}\n${path}\n${timestamp}\n${platform}\n${version}` shape itself
// cannot silently change.
const GOLDEN_MESSAGE =
  "POST\n/api/video-protect/mint\n1751400000\nelectron\n1.0.0";

// Computed once via node:crypto locally:
//   createHmac("sha256", "shell-attest-golden-vector-secret")
//     .update(GOLDEN_MESSAGE).digest("hex")
const GOLDEN_SIGNATURE =
  "89d95469b69715977f6ed1ec435463991e33ea581b0aa6cf07210c2cc520c115";

describe("buildAttestMessage", () => {
  it("golden vector — pins the exact canonical message string", () => {
    expect(buildAttestMessage(GOLDEN_VECTOR)).toBe(GOLDEN_MESSAGE);
  });

  it("uppercases the method", () => {
    const lower = buildAttestMessage({ ...GOLDEN_VECTOR, method: "post" });
    const upper = buildAttestMessage({ ...GOLDEN_VECTOR, method: "POST" });
    expect(lower).toBe(upper);
  });
});

describe("signAttestMessage", () => {
  it("golden vector — fixed inputs produce the hard-coded expected hex (D2 cross-side pin)", () => {
    // If this test fails, the signing algorithm has changed and the
    // Electron shell's independently-implemented copy will no longer match
    // the server's verification — this is the drift detector for D2.
    const message = buildAttestMessage(GOLDEN_VECTOR);
    expect(signAttestMessage(GOLDEN_SECRET, message)).toBe(GOLDEN_SIGNATURE);
  });
});

describe("verifyAttestSignature", () => {
  it("round-trip — true for the golden vector's own signature", () => {
    expect(
      verifyAttestSignature(GOLDEN_SECRET, GOLDEN_MESSAGE, GOLDEN_SIGNATURE),
    ).toBe(true);
  });

  it("wrong secret — false", () => {
    expect(
      verifyAttestSignature("wrong-secret", GOLDEN_MESSAGE, GOLDEN_SIGNATURE),
    ).toBe(false);
  });

  it("tampered message — false", () => {
    const tampered = buildAttestMessage({
      ...GOLDEN_VECTOR,
      version: "1.0.1",
    });
    expect(
      verifyAttestSignature(GOLDEN_SECRET, tampered, GOLDEN_SIGNATURE),
    ).toBe(false);
  });

  it("signature of wrong length — false, does not throw", () => {
    expect(() =>
      verifyAttestSignature(GOLDEN_SECRET, GOLDEN_MESSAGE, "abcd"),
    ).not.toThrow();
    expect(
      verifyAttestSignature(GOLDEN_SECRET, GOLDEN_MESSAGE, "abcd"),
    ).toBe(false);
  });

  it("non-hex signature of correct length — false, does not throw", () => {
    const nonHex = "z".repeat(GOLDEN_SIGNATURE.length);
    expect(() =>
      verifyAttestSignature(GOLDEN_SECRET, GOLDEN_MESSAGE, nonHex),
    ).not.toThrow();
    expect(verifyAttestSignature(GOLDEN_SECRET, GOLDEN_MESSAGE, nonHex)).toBe(
      false,
    );
  });

  it("empty string signature — false, does not throw", () => {
    expect(() =>
      verifyAttestSignature(GOLDEN_SECRET, GOLDEN_MESSAGE, ""),
    ).not.toThrow();
    expect(verifyAttestSignature(GOLDEN_SECRET, GOLDEN_MESSAGE, "")).toBe(
      false,
    );
  });

  it("uppercased hex of a valid signature — true (case-insensitive)", () => {
    expect(
      verifyAttestSignature(
        GOLDEN_SECRET,
        GOLDEN_MESSAGE,
        GOLDEN_SIGNATURE.toUpperCase(),
      ),
    ).toBe(true);
  });
});
