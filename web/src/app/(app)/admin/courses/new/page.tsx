import { getViewerRole } from "@/features/admin/viewer-role.server";
import { userStore } from "@/features/admin/stores";
import { requireSession } from "@/features/auth/session-guard.server";
import { CreateCourseForm } from "@/features/admin/ui/create-course-form";

// T3 — admin new-course surface. The /admin layout already bounces non-staff;
// the per-mutation gate inside createCourseAction (T2/T3) is the real
// boundary (createCourse authorizes teacher+admin unconditionally, D2 forces
// a teacher actor's courses onto themself). Only an admin actor gets the
// teacher picker — a teacher actor has no choice to make.
export default async function AdminNewCoursePage() {
  const { user } = await requireSession();
  const role = await getViewerRole(user.id);
  const isAdmin = role === "admin";
  const teachers = isAdmin ? await userStore.listTeachers() : undefined;

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">New course</h1>
        <p className="text-muted-foreground">
          Set the title and access policy — you can edit everything else afterward.
        </p>
      </div>
      <CreateCourseForm isAdmin={isAdmin} selfId={user.id} teachers={teachers} />
    </section>
  );
}
