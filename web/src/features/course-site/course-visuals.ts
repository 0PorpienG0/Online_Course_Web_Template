import type { CSSProperties } from "react";

// Small presentational helpers shared by the catalog cards and the course detail
// header. No data access — pure formatting so they stay trivially correct.

// Background style for a course image area: the real thumbnail when present,
// otherwise a flat placeholder. DESIGN "Media & Placeholders": the no-thumbnail
// case is a flat `surface-2` tile, never a gradient — gradients are banned
// system-wide. Returns `{}` for the no-thumbnail case; callers pair this with
// the `bg-secondary` (surface-2) Tailwind class on the element for the flat
// fill, and render the course initial in `muted` themselves.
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
  return {};
}
