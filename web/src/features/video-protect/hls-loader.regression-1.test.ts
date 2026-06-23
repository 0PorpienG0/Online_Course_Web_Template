// Regression: keyLoadError — "after key load, decryptdata unset or changed"
// Found by /qa on 2026-06-14
// Report: in-conversation /qa session (Lane D playback)
//
// Bug: the TokenLoader appended `?token=&expires=` by OVERWRITING context.url
// in place and never restoring it. hls.js's KeyLoader success handler looks the
// loaded key up by `context.url` (`this.keyUriToKeyInfo[context.url]`); with the
// token suffix still attached the lookup missed and hls.js threw
// "after key load, decryptdata unset or changed", leaving every AES-128 segment
// undecryptable (black frame, play button enabled but no video).
//
// Contract this test pins:
//   1. The tokenized URL is what goes ON THE WIRE (inner loader sees it).
//   2. hls.js's own callbacks see the ORIGINAL, canonical URL (restored).
//   3. context.url is left restored to the original after the load resolves.
//
// We fully mock hls.js so the inner DefaultLoader is a fake we control — no
// network, no jsdom needed.

import { describe, it, expect, vi, beforeEach } from "vitest";

import { createTokenLoaderConfig } from "./hls-loader";
import { createTokenRef } from "./token-ref";

// Records the URL the inner (default) loader was asked to fetch — i.e. what
// would hit the network.
let urlOnWire = "";

// A stand-in for hls.js's DefaultConfig.loader. Records the request URL, then
// synchronously fires onSuccess the way a 200 response would.
class FakeDefaultLoader {
  // hls.js calls the loader ctor with its resolved config.
  constructor(_config: unknown) {}

  load(
    context: { url: string },
    _config: unknown,
    callbacks: {
      onSuccess: (
        response: unknown,
        stats: unknown,
        context: unknown,
        networkDetails: unknown,
      ) => void;
    },
  ): void {
    urlOnWire = context.url;
    callbacks.onSuccess(
      { url: context.url, data: new ArrayBuffer(16) },
      {},
      context,
      {},
    );
  }

  abort(): void {}
  destroy(): void {}
}

vi.mock("hls.js", () => ({
  default: { DefaultConfig: { loader: FakeDefaultLoader } },
}));

describe("TokenLoader — key-load URL restore (keyLoadError regression)", () => {
  beforeEach(() => {
    urlOnWire = "";
  });

  it("puts the tokenized URL on the wire but restores the original for hls.js's callback", async () => {
    const ref = createTokenRef({ token: "TKN", expires: 123 });
    const { loader: LoaderClass } = await createTokenLoaderConfig(ref);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = new (LoaderClass as any)({});
    const keyUrl = "https://cdn.example.com/vid/key/abc";
    const context = { url: keyUrl };

    let urlSeenByHlsCallback = "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    instance.load(context as any, {} as any, {
      onSuccess: (_r: unknown, _s: unknown, ctx: { url: string }) => {
        urlSeenByHlsCallback = ctx.url;
      },
      onError: () => {},
      onTimeout: () => {},
    });

    // 1. The token reached the network.
    expect(urlOnWire).toBe(`${keyUrl}?token=TKN&expires=123`);
    // 2. hls.js's KeyLoader bookkeeping sees the canonical URL (the fix).
    expect(urlSeenByHlsCallback).toBe(keyUrl);
    // 3. The shared context object is left restored.
    expect(context.url).toBe(keyUrl);
  });

  it("passes through untouched when the ref carries no token", async () => {
    const ref = createTokenRef(null);
    const { loader: LoaderClass } = await createTokenLoaderConfig(ref);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = new (LoaderClass as any)({});
    const url = "https://cdn.example.com/vid/playlist.m3u8";
    const context = { url };

    let urlSeenByHlsCallback = "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    instance.load(context as any, {} as any, {
      onSuccess: (_r: unknown, _s: unknown, ctx: { url: string }) => {
        urlSeenByHlsCallback = ctx.url;
      },
      onError: () => {},
      onTimeout: () => {},
    });

    expect(urlOnWire).toBe(url);
    expect(urlSeenByHlsCallback).toBe(url);
    expect(context.url).toBe(url);
  });
});
