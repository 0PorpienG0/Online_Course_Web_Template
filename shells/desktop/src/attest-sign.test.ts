import { describe, it, expect } from "vitest";
import {
  buildAttestMessage,
  signAttestMessage,
  verifyAttestSignature,
  buildAttestHeaders,
} from "./attest-sign";

// Golden vector — cross-side anti-drift pin. Mirrors the server's
// attest-hmac.ts test fixture byte-for-byte. If this ever fails, the
// signing code (not this expected value) is wrong.
const GOLDEN = {
  secret: "shell-attest-golden-vector-secret",
  method: "POST",
  path: "/api/video-protect/mint",
  timestamp: 1751400000,
  platform: "electron",
  version: "1.0.0",
  message: "POST\n/api/video-protect/mint\n1751400000\nelectron\n1.0.0",
  signature:
    "89d95469b69715977f6ed1ec435463991e33ea581b0aa6cf07210c2cc520c115",
};

describe("buildAttestMessage", () => {
  it("golden vector: produces the exact pinned message string", () => {
    const message = buildAttestMessage({
      method: GOLDEN.method,
      path: GOLDEN.path,
      timestamp: GOLDEN.timestamp,
      platform: GOLDEN.platform,
      version: GOLDEN.version,
    });
    expect(message).toBe(GOLDEN.message);
  });

  it("method case-insensitivity: lowercase method yields the same message as uppercase", () => {
    const lower = buildAttestMessage({
      method: "post",
      path: GOLDEN.path,
      timestamp: GOLDEN.timestamp,
      platform: GOLDEN.platform,
      version: GOLDEN.version,
    });
    expect(lower).toBe(GOLDEN.message);
  });
});

describe("signAttestMessage", () => {
  it("golden vector: produces the exact pinned lowercase-hex signature", () => {
    const sig = signAttestMessage(GOLDEN.message, GOLDEN.secret);
    expect(sig).toBe(GOLDEN.signature);
  });

  it("method case-insensitivity: signing the lowercase-method message matches the golden signature", () => {
    const message = buildAttestMessage({
      method: "post",
      path: GOLDEN.path,
      timestamp: GOLDEN.timestamp,
      platform: GOLDEN.platform,
      version: GOLDEN.version,
    });
    const sig = signAttestMessage(message, GOLDEN.secret);
    expect(sig).toBe(GOLDEN.signature);
  });
});

describe("verifyAttestSignature", () => {
  it("round-trips: verifies a freshly signed message", () => {
    const msg = "GET\n/api/video-protect/heartbeat\n1751400123\nelectron\n1.0.0";
    const secret = "some-other-secret";
    const sig = signAttestMessage(msg, secret);
    expect(verifyAttestSignature(msg, sig, secret)).toBe(true);
  });

  it("rejects a tampered signature", () => {
    const msg = "GET\n/api/video-protect/heartbeat\n1751400123\nelectron\n1.0.0";
    const secret = "some-other-secret";
    const sig = signAttestMessage(msg, secret);
    const tampered = sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0");
    expect(verifyAttestSignature(msg, tampered, secret)).toBe(false);
  });

  it("rejects a signature produced with the wrong secret", () => {
    const msg = "GET\n/api/video-protect/heartbeat\n1751400123\nelectron\n1.0.0";
    const sig = signAttestMessage(msg, "secret-a");
    expect(verifyAttestSignature(msg, sig, "secret-b")).toBe(false);
  });

  it("rejects a wrong-length signature without throwing", () => {
    const msg = "GET\n/api/video-protect/heartbeat\n1751400123\nelectron\n1.0.0";
    expect(() =>
      verifyAttestSignature(msg, "deadbeef", "some-other-secret")
    ).not.toThrow();
    expect(verifyAttestSignature(msg, "deadbeef", "some-other-secret")).toBe(
      false
    );
  });
});

describe("buildAttestHeaders", () => {
  it("returns all 4 x-shell-* headers with correct shapes", () => {
    const headers = buildAttestHeaders({
      method: "POST",
      path: "/api/video-protect/mint",
      secret: GOLDEN.secret,
      platform: GOLDEN.platform,
      version: GOLDEN.version,
      timestamp: GOLDEN.timestamp,
    });

    expect(headers["x-shell-platform"]).toBe(GOLDEN.platform);
    expect(headers["x-shell-version"]).toBe(GOLDEN.version);
    expect(headers["x-shell-ts"]).toBe(String(GOLDEN.timestamp));
    expect(headers["x-shell-sig"]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("with a fixed timestamp, produces a signature matching an independent signAttestMessage call", () => {
    const headers = buildAttestHeaders({
      method: GOLDEN.method,
      path: GOLDEN.path,
      secret: GOLDEN.secret,
      platform: GOLDEN.platform,
      version: GOLDEN.version,
      timestamp: GOLDEN.timestamp,
    });

    expect(headers["x-shell-sig"]).toBe(GOLDEN.signature);

    const independentMessage = buildAttestMessage({
      method: GOLDEN.method,
      path: GOLDEN.path,
      timestamp: GOLDEN.timestamp,
      platform: GOLDEN.platform,
      version: GOLDEN.version,
    });
    const independentSig = signAttestMessage(independentMessage, GOLDEN.secret);
    expect(headers["x-shell-sig"]).toBe(independentSig);

    expect(
      verifyAttestSignature(
        independentMessage,
        headers["x-shell-sig"],
        GOLDEN.secret
      )
    ).toBe(true);
  });

  it("defaults timestamp to now (integer string) when omitted", () => {
    const before = Math.floor(Date.now() / 1000);
    const headers = buildAttestHeaders({
      method: "GET",
      path: "/api/video-protect/heartbeat",
      secret: "secret",
      platform: "electron",
      version: "1.0.0",
    });
    const after = Math.floor(Date.now() / 1000);
    const ts = Number(headers["x-shell-ts"]);

    expect(Number.isInteger(ts)).toBe(true);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });
});
