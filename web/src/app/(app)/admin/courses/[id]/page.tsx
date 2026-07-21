import Link from "next/link";
import { notFound } from "next/navigation";

import { getViewerRole } from "@/features/admin/viewer-role.server";
import { courseStore } from "@/features/admin/stores";
import { isBunnyStorageConfigured } from "@/features/admin/bunny-storage";
import { getAdminCourseTree } from "@/features/admin/course-tree";
import { listCourseRosterAction } from "@/features/admin/course-roster";
import { requireSession } from "@/features/auth/session-guard.server";
import { Badge } from "@/shared/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { CourseEditorForm } from "@/features/admin/ui/course-editor-form";
import { CourseDangerZone } from "@/features/admin/ui/course-danger-zone";
import { CourseTreeEditor } from "@/features/admin/ui/course-tree-editor";
import { CourseRoster } from "@/features/admin/ui/course-roster";
import { PreviewAsStudent } from "@/features/admin/ui/preview-as-student";

// Continuous-underline tab composition, picked from the editor-composition-
// variants board (v1, "เส้นใต้ต่อเนื่อง"): PreviewAsStudent is a persistent
// header action (always visible, any tab), not scoped to a single panel.
const TAB_LABEL = {
  content: "เนื้อหา",
  details: "รายละเอียด",
  students: "นักเรียน",
  danger: "โซนอันตราย",
} as const;

function StatusBadge({ published }: { published: boolean }) {
  return (
    <Badge intent={published ? "accent" : "neutral"}>
      {published ? "เผยแพร่แล้ว" : "ฉบับร่าง"}
    </Badge>
  );
}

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
    <section className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <div className="mb-8">
        <Link
          href="/admin/courses"
          className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <span aria-hidden>←</span>
          <span className="truncate">คอร์สทั้งหมด</span>
        </Link>
      </div>

      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-xl font-semibold tracking-tight break-words">
              {course.title}
            </h1>
            <StatusBadge published={course.published} />
          </div>
          <p className="text-sm text-muted-foreground">/{course.slug}</p>
        </div>
        <PreviewAsStudent courseId={course.id} />
      </header>

      <Tabs defaultValue="content">
        <TabsList>
          <TabsTrigger value="content">{TAB_LABEL.content}</TabsTrigger>
          <TabsTrigger value="details">{TAB_LABEL.details}</TabsTrigger>
          <TabsTrigger value="students">{TAB_LABEL.students}</TabsTrigger>
          <TabsTrigger value="danger">{TAB_LABEL.danger}</TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="pt-6">
          <CourseTreeEditor
            courseId={course.id}
            tree={tree}
            isAdmin={role === "admin"}
            coursePublished={course.published}
          />
        </TabsContent>
        <TabsContent value="details" className="pt-6">
          <CourseEditorForm course={course} thumbnailUploadEnabled={isBunnyStorageConfigured()} />
        </TabsContent>
        <TabsContent value="students" className="pt-6">
          {rosterResult.ok && (
            <CourseRoster courseId={course.id} students={rosterResult.students} />
          )}
        </TabsContent>
        <TabsContent value="danger" className="pt-6">
          <CourseDangerZone
            courseId={course.id}
            title={course.title}
            enrollmentCount={enrollmentCount}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}
