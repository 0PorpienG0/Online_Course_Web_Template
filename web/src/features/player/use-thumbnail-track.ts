"use client";

// use-thumbnail-track — Pure local sprite-sheet thumbnail resolver.
//
// Role in the player:
//   The Scrubber receives the resolver from this hook (via CoursePlayer →
//   ControlBar). While the user hovers or drags the scrubber, it calls the
//   resolver with the hovered playback time and renders the matching storyboard
//   crop above the timeline.
//
// Design (pure-local, zero network):
//   There is no fetch, no AbortController, no state, and no effect. The hook
//   wraps thumbnailFrameFor() — a closed-form arithmetic function — in a
//   useCallback. The result is a stable resolver that maps any playback time
//   to the exact sprite-sheet crop rectangle, provided the video element has
//   already loaded its metadata.
//
// Lazy reads (house style):
//   The resolver reads videoRef.current, video.duration, video.videoWidth, and
//   video.videoHeight LAZILY at call time — not at hook-render time. This matches
//   the pattern used elsewhere in the player (e.g. savePosition reads
//   video.currentTime inside a callback). A separate effect or state variable
//   for "metadata loaded" is therefore unnecessary: the resolver simply returns
//   null when metadata is absent, which is the correct progressive-enhancement
//   behaviour.
//
// Token rotation:
//   appendToken reads tokenRef.current fresh on every call, so CDN token
//   rotations performed by the protection controller are always picked up
//   without a re-render or an effect re-run.
//
// Resolver stability guarantee:
//   useCallback is keyed on [hlsUrl, videoRef, tokenRef] — all stable: hlsUrl
//   is a primitive (string | null), videoRef and tokenRef are stable React ref
//   objects. The resolver identity changes only when the HLS source URL changes.

import { useCallback } from "react";
import type { RefObject } from "react";
import { appendToken } from "@/features/video-protect/token-ref";
import type { TokenRef } from "@/features/video-protect/token-ref";
import { thumbnailFrameFor, neighborSheetUrls } from "./thumbnail-frame";
import type { ThumbnailFrame } from "./thumbnail-frame";

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Return a stable resolver function that maps a playback time in seconds to
 * the matching sprite-sheet crop rectangle.
 *
 * @param hlsUrl   - The HLS source URL (`…/{videoId}/playlist.m3u8`). When
 *                   null or empty the resolver always returns null and no
 *                   computation is performed.
 * @param videoRef - Ref to the `<video>` element. The resolver reads
 *                   `.current.duration`, `.videoWidth`, `.videoHeight` lazily
 *                   at call time so no metadata-loaded listener is needed here.
 * @param tokenRef - Mutable ref cell (`{ current: TokenValue | null }`) for
 *                   the current CDN token. appendToken reads this fresh on
 *                   every call, so a token rotation is always picked up.
 *                   Pass `{ current: null }` when unauthenticated — appendToken
 *                   returns the URL unchanged in that case.
 * @returns `(time: number) => ThumbnailFrame | null` — resolves a playback
 *          position in seconds to a sprite-sheet crop (url + x/y/w/h), or
 *          `null` when metadata is not yet loaded, hlsUrl is null, or the
 *          duration is too short for any sprite sheet.
 */
export function useThumbnailTrack(
  hlsUrl: string | null,
  videoRef: RefObject<HTMLVideoElement | null>,
  tokenRef: TokenRef,
): (time: number) => ThumbnailFrame | null {
  const resolver = useCallback(
    (time: number): ThumbnailFrame | null => {
      // Guard 1: no source URL → nothing to compute.
      if (!hlsUrl) return null;

      // Guard 2: video element not mounted, or metadata not yet loaded.
      //   videoRef.current  — null until the element mounts.
      //   video.duration    — NaN / Infinity before loadedmetadata; 0 → falsy.
      //   video.videoWidth  — 0 until the first frame is decoded.
      //   video.videoHeight — likewise.
      const video = videoRef.current;
      if (
        !video ||
        !video.duration ||
        !video.videoWidth ||
        !video.videoHeight
      ) {
        return null;
      }

      // Derive the directory base URL by stripping the filename.
      // "https://cdn.net/vid/playlist.m3u8" → "https://cdn.net/vid/".
      const base = new URL(".", hlsUrl).toString();

      // Closed-form arithmetic: map time to sprite-sheet crop rectangle.
      // Returns null when derived metadata is unusable (e.g. very short video).
      const frame = thumbnailFrameFor({
        time,
        duration: video.duration,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        baseUrl: base,
      });

      if (!frame) return null;

      // Append the CDN token to the fragment-less URL. appendToken reads
      // tokenRef.current fresh on every call so token rotations are always
      // reflected without a re-render. The url is fragment-less, so the
      // appended ?token=&expires= is always the last segment — no #xywh
      // ordering issue.
      return { ...frame, url: appendToken(frame.url, tokenRef) };
    },
    // All three deps are stable across re-renders (primitive / ref objects).
    [hlsUrl, videoRef, tokenRef],
  );

  return resolver;
}

// ---------------------------------------------------------------------------
// useThumbnailPrefetch
// ---------------------------------------------------------------------------

/**
 * Return a stable function that maps a playback time in seconds to the
 * fragment-less, token-signed sheet URLs of the **neighbor** sprite sheets
 * (sheet − 1 and sheet + 1) to prefetch, or `[]` when they cannot be derived.
 *
 * This is a sibling of {@link useThumbnailTrack}. It mirrors the same guards,
 * base-URL derivation, and token-appending logic, but delegates to
 * `neighborSheetUrls` instead of `thumbnailFrameFor`.
 *
 * @param hlsUrl   - The HLS source URL. When null or empty the returned
 *                   function always returns `[]`.
 * @param videoRef - Ref to the `<video>` element. Read lazily at call time.
 * @param tokenRef - Mutable ref cell for the current CDN token. Read fresh on
 *                   every call; pass `{ current: null }` when unauthenticated.
 * @returns `(time: number) => string[]` — 0, 1, or 2 token-signed sheet URLs
 *          to prefetch. Returns `[]` when metadata is absent or no valid
 *          neighbors exist (e.g. single-sheet video).
 */
export function useThumbnailPrefetch(
  hlsUrl: string | null,
  videoRef: RefObject<HTMLVideoElement | null>,
  tokenRef: TokenRef,
): (time: number) => string[] {
  const prefetch = useCallback(
    (time: number): string[] => {
      // Guard 1: no source URL → nothing to compute.
      if (!hlsUrl) return [];

      // Guard 2: video element not mounted, or metadata not yet loaded.
      //   Mirrors useThumbnailTrack exactly — lazy read at call time.
      const video = videoRef.current;
      if (
        !video ||
        !video.duration ||
        !video.videoWidth ||
        !video.videoHeight
      ) {
        return [];
      }

      // Derive the directory base URL by stripping the filename.
      const base = new URL(".", hlsUrl).toString();

      // Closed-form arithmetic: map time to neighbor sheet URLs.
      const urls = neighborSheetUrls({
        time,
        duration: video.duration,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        baseUrl: base,
      });

      // Append the CDN token to each neighbor URL. appendToken reads
      // tokenRef.current fresh on every call so token rotations are always
      // reflected without a re-render. Each URL is fragment-less so the
      // ?token=&expires= suffix is always the last segment.
      return urls.map((url) => appendToken(url, tokenRef));
    },
    // All three deps are stable across re-renders (primitive / ref objects).
    [hlsUrl, videoRef, tokenRef],
  );

  return prefetch;
}
