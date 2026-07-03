import { redirect } from "next/navigation";

import { sessionGuard } from "@/features/auth/session-guard.server";

// T2 — authoritative auth gate for the shell pages (dashboard home, "My
// Courses" index, and future sidebar-owning routes). Bare /login (no
// returnTo): a server layout can't read the child pathname, and these are
// home-ish landing spots, not deep content links. Content pages that need a
// returnTo (courses/[slug], watch/[lessonId]) keep their own page-level
// guards and stay OUTSIDE this group — do not move them here.
//
// No sidebar yet; that's a separate later task (T3).

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const guard = await sessionGuard();
  if (!guard.ok) redirect("/login");

  return <div className="flex min-h-full flex-1 flex-col">{children}</div>;
}
