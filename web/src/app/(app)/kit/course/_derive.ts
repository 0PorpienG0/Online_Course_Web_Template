// The course-home view-model was promoted out of this review route to its real
// home in the course-site feature once the header/outline picks were locked; a
// production page (courses/[slug]) can't import from a `/kit` review surface.
// This shim keeps the board's existing `../_derive` / `./_derive` imports (and
// the watch-budget lane's, via `./types`) working unchanged.
export * from "@/features/course-site/course-home-view";
