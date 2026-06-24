import type { MetadataRoute } from "next";

// Web App Manifest — makes the app installable (home-screen, standalone window).
//
// Deliberately an INSTALLABLE SHELL ONLY, not an offline app:
//   • No service worker anywhere in the project. There is no interception layer,
//     so nothing can ever serve a stale Bunny video token or skip a watch-time
//     heartbeat. Offline would bypass the token-mint + heartbeat + watch-cap
//     model that is the product, so it is intentionally absent.
//   • SVG icons (see /public/icon*.svg) cover Chrome/Edge install + the browser
//     tab. iOS ignores these and uses the PNG from app/apple-icon.tsx instead.
//
// Native Next metadata convention: this file is served at /manifest.webmanifest
// and the <link rel="manifest"> is wired automatically. No PWA library.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Online Course Platform",
    short_name: "Courses",
    description:
      "On-demand video courses with a traceable, watermarked player.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // Black splash + black status-bar backdrop to match the player aesthetic.
    background_color: "#000000",
    theme_color: "#000000",
    // orientation intentionally omitted: the player needs landscape for
    // fullscreen video while the rest of the app is portrait — let the OS rotate.
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      {
        src: "/icon-maskable.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
