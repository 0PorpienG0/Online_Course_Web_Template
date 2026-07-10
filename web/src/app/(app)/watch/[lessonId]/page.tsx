import Link from "next/link";
import { notFound } from "next/navigation";

import { WatchShell } from "@/features/player/watch-shell";
import { maskedSampleId } from "@/features/player/identity";
import { loadWatchPayload } from "@/features/player/load-watch-payload";
import { requireSession } from "@/features/auth/session-guard.server";
import { NoAccessCard } from "@/features/video-protect/no-access-card";

// Lane E — gated watch route (E4). Auth runs BEFORE the lesson lookup/404
// (closed-app auth rework): a logged-out hit on ANY lessonId — real or
// bogus — bounces straight to /login (no returnTo). Checking auth first
// closes an enumeration oracle that the old lookup-then-auth order left
// open (a bad id 404'd even while logged out, letting a logged-out caller
// distinguish real ids from fake ones). Authenticated users still get a
// real 404 for a bad/orphan id. Three-way on access once authenticated:
//   logged-out         -> /login (requireSession, no returnTo)
//   bad/orphan lessonId -> notFound() (only reached once authenticated)
//   enrolled (active)   -> the real watermarked CoursePlayer, fed real identity
//   not enrolled / etc  -> a plain "no access" message (no buy flow — Phase 4)
//
// Integration has landed: this route renders the real <CoursePlayer> (Lane D
// watermark overlay + Lane C Bunny mint/heartbeat protection), no longer the
// PlayerMock stand-in. The gate is the same one Lane C's mintToken consumes:
// requireSession + the shared getActiveEnrollment (LE-1).

// Width-neutral: no max-w here. Each branch owns its own container width so
// the enrolled/success branch can go wide (two-column rail) while the
// no-access / 404 branches stay narrow, unchanged from before this refactor.
function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full flex-1 px-4 py-12 sm:px-6">
      {children}
    </main>
  );
}

export default async function WatchPage({
  params,
}: PageProps<"/watch/[lessonId]">) {
  const { lessonId } = await params;

  // Auth FIRST, before the lesson lookup below. A logged-out visitor bounces
  // to /login regardless of whether lessonId is real or made up — only once
  // authenticated do we look the id up and 404 on a bad one.
  const { user, session } = await requireSession();

  // T3 — single shared loader: lesson-lookup + enrollment + coming-soon +
  // outline derivation all live in loadWatchPayload so this render and the
  // future in-place lesson-swap server action can never drift apart on the
  // security gate. This page never touches prisma/getActiveEnrollment/
  // deriveWatchRender/getCourseOutline directly anymore.
  const payload = await loadWatchPayload(user.id, lessonId);

  if (payload.kind === "not_found") {
    notFound();
  }

  if (payload.kind === "no_access") {
    return (
      <PageShell>
        <NoAccessCard
          reason={payload.reason}
          backHref={`/courses/${payload.courseSlug}`}
          backLabel="Back to course"
        />
      </PageShell>
    );
  }

  const backLink = (
    <div className="mb-4">
      <Link
        href={`/courses/${payload.courseSlug}`}
        className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <span aria-hidden>←</span>
        <span className="truncate">{payload.courseTitle}</span>
      </Link>
    </div>
  );

  // T6 — enrolled but the lesson has no recorded video yet (PR-3 hasn't
  // uploaded to Bunny for it). Show a "coming soon" card instead of mounting
  // <CoursePlayer>, which would otherwise fire mint/heartbeat calls for a
  // video that doesn't exist. Order matters: loadWatchPayload runs this
  // check AFTER the enrollment gate, so a non-enrolled viewer still sees
  // NoAccessCard first, never this message.
  if (payload.kind === "coming_soon") {
    return (
      <PageShell>
        <div className="mx-auto max-w-md">
          {backLink}
          <div className="rounded-xl border border-border bg-background p-8 text-center shadow-sm">
            <h1 className="text-xl font-semibold tracking-tight">
              Coming soon
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This lesson isn&apos;t available yet — it hasn&apos;t been
              recorded.
            </p>
          </div>
        </div>
      </PageShell>
    );
  }

  // Enrolled and active -> the real player with the viewer's identity,
  // delegated to the client shell (T2) that switches lessons IN PLACE — a
  // rail click / Continue / back-forward never re-runs this server
  // component, so the fullscreen frame (T1) survives a lesson swap.
  return (
    <PageShell>
      <WatchShell
        initialLessonId={payload.lessonId}
        initialOutline={payload.outline}
        initialChapters={payload.chapters}
        initialTitle={payload.title}
        initialPositionSeconds={payload.initialPositionSeconds}
        courseTitle={payload.courseTitle}
        courseSlug={payload.courseSlug}
        showRail={payload.showRail}
        initialSummary={payload.summary}
        initialCourseTotal={payload.courseTotal}
        name={user.name || user.email}
        email={user.email}
        maskedId={maskedSampleId(user.email)}
        seed={session.id}
      />
    </PageShell>
  );
}
