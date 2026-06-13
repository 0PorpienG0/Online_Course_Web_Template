import type { CSSProperties } from "react";

// Small presentational helpers shared by the catalog cards and the course detail
// header. No data access — pure formatting so they stay trivially correct.

// Deterministic gradient for a course that has no thumbnailUrl. Seeding off the
// slug means each course keeps the same colours across renders and pages, so the
// catalog looks intentional rather than randomly coloured on every load.
export function gradientFor(seed: string): CSSProperties {
  let hue = 0;
  for (let i = 0; i < seed.length; i++) {
    hue = (hue * 31 + seed.charCodeAt(i)) % 360;
  }
  const hue2 = (hue + 48) % 360;
  return {
    backgroundImage: `linear-gradient(135deg, oklch(0.72 0.13 ${hue}), oklch(0.55 0.15 ${hue2}))`,
  };
}

// Background style for a course image area: the real thumbnail when present,
// otherwise the gradient placeholder. Keeping it a background image (not an
// <img>) handles both cases uniformly and avoids a layout-shift on load.
export function courseImageStyle(
  slug: string,
  thumbnailUrl: string | null,
): CSSProperties {
  if (thumbnailUrl && /^https:\/\//.test(thumbnailUrl)) {
    return {
      backgroundImage: `url("${thumbnailUrl.replace(/"/g, "%22")}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  }
  return gradientFor(slug);
}

// Display-only price tag (priceTHB is inert until Phase 4). null -> no tag, so
// callers render nothing rather than "฿0".
export function formatTHB(priceTHB: number | null): string | null {
  if (priceTHB == null) return null;
  return `฿${new Intl.NumberFormat("en-US").format(priceTHB)}`;
}
