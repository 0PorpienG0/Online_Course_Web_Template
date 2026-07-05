// T2 — pure slug generation for admin-direct course creation. No imports of
// anything runtime (no Prisma, no "server-only"): plain string transforms
// only, so this is trivially unit-testable and has zero I/O surface.
//
// slugify is best-effort/readable only — it does NOT guarantee uniqueness.
// Uniqueness is enforced at the DB (`Course.slug @unique`) and handled by
// create-course-core's insert-then-catch-P2002 retry loop, which calls
// nextSlug to compute the bumped candidate for each attempt. There is
// deliberately no pre-check query here (that would race).

const MAX_SLUG_LEN = 60;
const FALLBACK_SLUG = "course";

/**
 * Kebab-case a title into a URL-safe slug: lowercase, collapse any run of
 * non-alphanumeric characters (including non-ASCII/unicode, e.g. Thai) into
 * a single dash, strip leading/trailing dashes, and cap the length at 60
 * chars. A title that strips to nothing (empty, punctuation-only, or
 * unicode-only under this ASCII-alnum rule) falls back to a stable
 * non-empty default rather than an empty string.
 */
export function slugify(title: string): string {
  const collapsed = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (collapsed.length === 0) {
    return FALLBACK_SLUG;
  }

  const truncated = collapsed.slice(0, MAX_SLUG_LEN).replace(/-+$/, "");
  return truncated.length === 0 ? FALLBACK_SLUG : truncated;
}

/**
 * Compute the slug candidate for a given collision-retry attempt.
 * attempt 0 -> `base` unchanged; attempt N>=1 -> `base-{N+1}` (attempt 1 ->
 * `-2`, attempt 2 -> `-3`, ...). The base is truncated as needed so the
 * whole result never exceeds the 60-char cap.
 */
export function nextSlug(base: string, attempt: number): string {
  if (attempt === 0) {
    return base;
  }
  const suffix = `-${attempt + 1}`;
  const maxBaseLen = MAX_SLUG_LEN - suffix.length;
  const truncatedBase = base.length > maxBaseLen ? base.slice(0, maxBaseLen) : base;
  return truncatedBase + suffix;
}
