"use server";

// T9 — staff-gated student search for the admin enroll UI. The enroll page is
// already hidden from non-staff by app/admin/layout.tsx (T8), but this action is
// independently callable, so it re-checks: no session or a non-staff role yields
// an empty list (defence in depth — never leak the user directory to a student).
// The authoritative role is read fresh from Prisma per call (Arch-1), never from
// the session. An empty query short-circuits without touching the store.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, userStore } from "./stores";
import type { UserOption } from "./types";

export async function searchStudentsAction(query: string): Promise<UserOption[]> {
  const trimmed = query.trim();
  if (trimmed === "") return [];

  const guard = await sessionGuard();
  if (!guard.ok) return [];

  const role = await roleStore.getUserRole(guard.user.id);
  if (role !== "admin" && role !== "teacher") return [];

  return userStore.search(trimmed);
}
