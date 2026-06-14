// TC3 / CC-3 — hls.js token-appending loader factory.
//
// Design (Decision 2, CC-3, CC-4):
//   The client holds the current {token, expires} in a mutable TokenRef. An
//   hls.js custom `loader` class appends `?token=&expires=` to EVERY playlist
//   and segment request by reading `ref.current` fresh on each call — no
//   closure captures the token value, so a ref overwrite from the heartbeat is
//   immediately visible to the next request. This is the ref-swap mechanism
//   (TC4 / CC-4) that gives gap-free re-mint.
//
// Server-import-safety (CC-3 / Next 16 RSC):
//   hls.js is a browser-only library. This module NEVER does a top-level
//   `import Hls from 'hls.js'` — the import lives inside the async factory so
//   it is never evaluated during SSR/RSC. Importing this file in a Node context
//   is safe.
//
// Usage:
//   const ref = createTokenRef(initialToken);
//   const { loader } = await createTokenLoaderConfig(ref);
//   const hls = new Hls({ loader });

import type { HlsConfig, Loader, LoaderCallbacks, LoaderConfiguration, LoaderContext, LoaderStats } from "hls.js";
import { appendToken, type TokenRef } from "./token-ref";

// ---------------------------------------------------------------------------
// Internal loader class builder (kept inside function so it can close over
// the DefaultLoader constructor after the dynamic import resolves).
// ---------------------------------------------------------------------------

function buildTokenLoaderClass(
  DefaultLoader: new (config: HlsConfig) => Loader<LoaderContext>,
  ref: TokenRef,
): new (config: HlsConfig) => Loader<LoaderContext> {
  return class TokenLoader implements Loader<LoaderContext> {
    private inner: Loader<LoaderContext>;

    // hls.js calls the loader constructor with its resolved HlsConfig.
    constructor(config: HlsConfig) {
      this.inner = new DefaultLoader(config);
    }

    // Expose inner stats and context as required by the Loader interface.
    get stats(): LoaderStats {
      return this.inner.stats;
    }

    get context(): LoaderContext | null {
      return this.inner.context;
    }

    /**
     * Called by hls.js for every playlist/segment/key fetch.
     * We rewrite `context.url` before delegating — reading `ref.current` fresh
     * here (not captured at construction time) so a token rotation is
     * transparent.
     *
     * CRITICAL (key loads): the tokenized URL must be on the wire, but
     * `context.url` must be restored to the ORIGINAL value before hls.js's own
     * callbacks run. hls.js's KeyLoader success handler looks the loaded key up
     * by `context.url` (`this.keyUriToKeyInfo[context.url]`); if it still sees
     * the `?token=…&expires=…` suffix the lookup misses and hls.js throws
     * "after key load, decryptdata unset or changed", leaving every AES-128
     * segment undecryptable (black frame). Restoring the URL in the terminal
     * callbacks keeps hls.js's bookkeeping keyed on the canonical URI while the
     * actual fetch still carries the token. Playlist/segment loads don't do this
     * lookup, but restoring for them too is harmless and keeps the loader honest.
     */
    load(
      context: LoaderContext,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<LoaderContext>,
    ): void {
      const originalUrl = context.url;
      const tokenizedUrl = appendToken(originalUrl, ref);

      // No token yet (ref empty) → nothing to rewrite/restore; pass through.
      if (tokenizedUrl === originalUrl) {
        this.inner.load(context, config, callbacks);
        return;
      }

      // Put the tokenized URL on the wire (shallow write — hls.js owns the
      // object). Restore it to the original before any terminal callback so
      // hls.js never sees the token suffix in its post-load bookkeeping.
      context.url = tokenizedUrl;
      let restored = false;
      const restore = (): void => {
        if (!restored) {
          context.url = originalUrl;
          restored = true;
        }
      };

      const wrapped: LoaderCallbacks<LoaderContext> = {
        ...callbacks,
        onSuccess: (response, stats, ctx, networkDetails) => {
          restore();
          callbacks.onSuccess(response, stats, ctx, networkDetails);
        },
        onError: (error, ctx, networkDetails, stats) => {
          restore();
          callbacks.onError(error, ctx, networkDetails, stats);
        },
        onTimeout: (stats, ctx, networkDetails) => {
          restore();
          callbacks.onTimeout(stats, ctx, networkDetails);
        },
      };
      if (callbacks.onAbort) {
        wrapped.onAbort = (stats, ctx, networkDetails) => {
          restore();
          callbacks.onAbort?.(stats, ctx, networkDetails);
        };
      }

      this.inner.load(context, config, wrapped);
    }

    abort(): void {
      this.inner.abort();
    }

    destroy(): void {
      this.inner.destroy();
    }

    // Optional extensions — delegate if the inner loader implements them.
    getCacheAge?: () => number | null;
    getResponseHeader?: (name: string) => string | null;
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Return an hls.js partial config that wires a token-appending loader.
 *
 * The returned object is meant to be spread into the `new Hls(userConfig)`
 * call:
 *
 *   const { loader } = await createTokenLoaderConfig(ref);
 *   const hls = new Hls({ loader, ...otherConfig });
 *
 * Async because importing hls.js must be deferred to avoid SSR evaluation.
 * This function is safe to import at the module level on the server — the
 * runtime import only fires when the function is called (browser only).
 */
export async function createTokenLoaderConfig(
  ref: TokenRef,
): Promise<Pick<HlsConfig, "loader">> {
  // Dynamic import — browser-only; never runs during SSR/RSC (CC-3).
  const Hls = (await import("hls.js")).default;
  const DefaultLoader = Hls.DefaultConfig.loader as new (
    config: HlsConfig,
  ) => Loader<LoaderContext>;

  return {
    loader: buildTokenLoaderClass(DefaultLoader, ref),
  };
}
