/**
 * Shared shape for the course tree-editor row-anatomy kit board.
 *
 * The real editor (features/admin/ui/course-tree-editor.tsx) keeps upload
 * progress in a SEPARATE client map (`uploads`, keyed by lesson id) from the
 * server-persisted lesson fields (`bunnyVideoId`/`bunnyStatus`). This board
 * flattens that into one `UploadState` union per fixture lesson, since the
 * board is presentational only (no real TUS upload, no server round-trip) —
 * the union still names exactly the states the real component renders:
 * "no video yet", "creating" (session being minted), "uploading" (with a
 * percent), "processing" (Bunny transcoding), "errored", and "finished".
 */

export type UploadState =
  | { phase: "none" }
  | { phase: "creating" }
  | { phase: "uploading"; progress: number }
  | { phase: "processing" }
  | { phase: "errored"; message: string }
  | { phase: "finished" };

export interface TreeRowLessonFixture {
  id: string;
  title: string;
  /** Mirrors `AdminLessonRow.durationSeconds` — null until the video finishes. */
  durationSeconds: number | null;
  /** F11 — publish/draft. Drives the Draft badge (unpublished only). */
  published: boolean;
  upload: UploadState;
}

export interface TreeRowSectionFixture {
  id: string;
  title: string;
  lessons: TreeRowLessonFixture[];
}

export interface TreeRowCourseFixture {
  sections: TreeRowSectionFixture[];
}

/**
 * One module, >=3 genuinely different row-anatomy directions (the locked
 * component-first method). Mirrors `kit/admin-courses/_variants/types.ts`.
 */
export interface VariantDescriptor<P> {
  id: "v1" | "v2" | "v3" | "v4";
  /** Short Thai name for the direction. */
  name: string;
  /** One Thai line on what this direction argues for — the axis under review. */
  blurb: string;
  Component: React.ComponentType<P>;
}

export interface TreeRowVariantProps {
  course: TreeRowCourseFixture;
}

export type TreeRowVariant = VariantDescriptor<TreeRowVariantProps>;
