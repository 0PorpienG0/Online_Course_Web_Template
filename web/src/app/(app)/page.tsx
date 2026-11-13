import { courseStore } from "@/features/admin/stores";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { buildHomeModel } from "@/features/dashboard/home-model";
import { HomePage } from "@/features/dashboard/home/home-page";
import { getMyCoursesCached } from "@/features/dashboard/my-courses-cached";

// The gated `/` route: the learner's home dashboard (N00). A greeting over a
// slanted colour band, a bento (Continue card + watched time, lessons
// completed and up-next tiles), then "Continue where you left off" and
// "Watch history" rows. Every number comes from real lesson progress — see
// home-model.ts. Zero enrollments render the closed-app empty state instead
// (no browse/marketing link — access here is admin-assigned, not self-serve).
//
// The layout already gates this route group behind a session; this call is
// belt-and-suspenders (cache()-deduped, so it's free) and gives us a typed
// `user` for the data loaders below. getMyCoursesCached is shared with the
// layout's search palette, so the enrolled-courses query runs once.
export default async function Home() {
  const { user } = await requireSession();

  const courses = await getMyCoursesCached(user.id);

  const role = await getViewerRole(user.id);
  const isStaff = role === "admin" || role === "teacher";
  const taught = isStaff ? await courseStore.listOwnedBy(user.id) : [];

  const now = new Date();

  return (
    <HomePage
      model={buildHomeModel(courses, now)}
      name={user.name || user.email}
      now={now}
      isStaff={isStaff}
      taught={taught}
    />
  );
}
