import { describe, expect, it } from "vitest";

import { signTusUpload } from "./bunny-stream-signature";

describe("signTusUpload", () => {
  // Golden vector — fixed inputs, hash computed once via `node -e` and
  // hard-coded here so this test pins the exact wire format Bunny expects.
  // message = libraryId + apiKey + String(expiration) + videoId
  //         = "12345" + "test-api-key" + "1700000000" + "abc-guid"
  //         = "12345test-api-key1700000000abc-guid"
  // sha256(message) hex digest computed via:
  //   node -e "console.log(require('node:crypto').createHash('sha256').update('12345test-api-key1700000000abc-guid').digest('hex'))"
  const GOLDEN_LIBRARY_ID = "12345";
  const GOLDEN_API_KEY = "test-api-key";
  const GOLDEN_EXPIRATION = 1700000000;
  const GOLDEN_VIDEO_ID = "abc-guid";
  const GOLDEN_SIGNATURE =
    "9f8a1568af3e61a933307a6a596b494d9dfaef750b6a975a4b8cc673672a6fb7";

  it("matches the pinned golden vector", () => {
    expect(
      signTusUpload(
        GOLDEN_LIBRARY_ID,
        GOLDEN_API_KEY,
        GOLDEN_EXPIRATION,
        GOLDEN_VIDEO_ID,
      ),
    ).toBe(GOLDEN_SIGNATURE);
  });

  it("is deterministic — same inputs always produce the same signature", () => {
    const first = signTusUpload(
      GOLDEN_LIBRARY_ID,
      GOLDEN_API_KEY,
      GOLDEN_EXPIRATION,
      GOLDEN_VIDEO_ID,
    );
    const second = signTusUpload(
      GOLDEN_LIBRARY_ID,
      GOLDEN_API_KEY,
      GOLDEN_EXPIRATION,
      GOLDEN_VIDEO_ID,
    );

    expect(first).toBe(second);
  });

  it("produces a different signature when videoId differs", () => {
    const original = signTusUpload(
      GOLDEN_LIBRARY_ID,
      GOLDEN_API_KEY,
      GOLDEN_EXPIRATION,
      GOLDEN_VIDEO_ID,
    );
    const differentVideoId = signTusUpload(
      GOLDEN_LIBRARY_ID,
      GOLDEN_API_KEY,
      GOLDEN_EXPIRATION,
      "different-video-id",
    );

    expect(differentVideoId).not.toBe(original);
  });

  it("returns a 64-character lowercase hex string", () => {
    const signature = signTusUpload(
      GOLDEN_LIBRARY_ID,
      GOLDEN_API_KEY,
      GOLDEN_EXPIRATION,
      GOLDEN_VIDEO_ID,
    );

    expect(signature).toMatch(/^[0-9a-f]{64}$/);
  });
});
