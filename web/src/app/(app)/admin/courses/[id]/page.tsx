import { notFound } from "next/navigation";

import { getViewerRole } from "@/features/admin/viewer-role.server";
import { courseStore } from "@/features/admin/stores";
import { isBunnyStorageConfigured } from "@/features/admin/bunny-storage";
import { getAdminCourseTree } from "@/features/admin/course-tree";
import { listCourseRosterAction } from "@/features/admin/course-roster";
import { requireSession } from "@/features/auth/session-guard.server";
import { CourseEditorForm } from "@/features/admin/ui/course-editor-form";
import { CourseDeleteSection } from "@/features/admin/ui/course-delete-section";
import { CourseTreeEditor } from "@/features/admin/ui/course-tree-editor";
import { CourseRoster } from "@/features/admin/ui/course-roster";
import { PreviewAsStudent } from "@/features/admin/ui/preview-as-student";

// T3 — admin course-editor surface. The /admin layout already bounces
// non-staff; the per-mutation gate inside updateCourseAction (admin any
// course, teacher only owned — update-course-core.ts) is the real boundary
// for the SAVE. This page adds its own read-side ownership check (mirroring
// listOwnedBy's list-level scoping): a teacher who isn't this course's owner
// gets notFound() rather than being able to view (even read-only) another
// teacher's price/description by guessing an id. Admin bypasses (sees any
// course), mirroring courseStore.listForSelect()'s unscoped listing.
export default async function AdminCourseEditorPage({
  params,
}: PageProps<"/admin/courses/[id]">) {
  const { id } = await params;

  const { user } = await requireSession();
  const role = await getViewerRole(user.id);

  const course = await courseStore.findById(id);
  if (!course) notFound();
  if (role !== "admin" && course.teacherId !== user.id) notFound();

  const [enrollmentCount, tree, rosterResult] = await Promise.all([
    courseStore.countEnrollments(id),
    getAdminCourseTree(id),
    listCourseRosterAction({ courseId: id }),
  ]);

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight break-words">{course.title}</h1>
        <p className="text-muted-foreground">
          Edit metadata, access policy, and pricing.
        </p>
      </div>
      <div className="space-y-8">
        <CourseEditorForm course={course} thumbnailUploadEnabled={isBunnyStorageConfigured()} />
        <PreviewAsStudent courseId={course.id} />
        <CourseTreeEditor
          courseId={course.id}
          tree={tree}
          isAdmin={role === "admin"}
          coursePublished={course.published}
        />
        {rosterResult.ok && (
          <CourseRoster courseId={course.id} students={rosterResult.students} />
        )}
        <CourseDeleteSection
          courseId={course.id}
          title={course.title}
          enrollmentCount={enrollmentCount}
        />
      </div>
    </section>
  );
}
