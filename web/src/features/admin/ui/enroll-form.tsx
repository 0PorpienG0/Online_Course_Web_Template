"use client";

// T9 — admin enroll UI. One form covers both single and bulk enrollment: the
// student picker is a multi-select, so "single" is just one checked student and
// "bulk" is several (Arch-3: the action enrolls per-row and reports buckets).
// Search runs against a staff-gated server action; enrollment runs against the
// T5 action, which is the real authorization boundary — this is only the surface.

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { searchStudentsAction } from "@/features/admin/search-students";
import { enrollStudentsAction } from "@/features/admin/enroll";
import type { EnrollResult } from "@/features/admin/enroll-core";
import type {
  CourseOption,
  UserOption,
  EnrollmentOverride,
} from "@/features/admin/types";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to enroll students.",
  not_owner: "You can only enroll students into courses you teach.",
  course_not_found: "That course no longer exists.",
  invalid_override: "Watch-time cap and duration must be zero or greater.",
};

export function EnrollForm({ courses }: { courses: CourseOption[] }) {
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<Map<string, UserOption>>(new Map());
  const [capHours, setCapHours] = useState("");
  const [durationDays, setDurationDays] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EnrollResult | null>(null);

  async function runSearch() {
    setSearching(true);
    const found = await searchStudentsAction(query);
    setResults(found);
    setSearching(false);
  }

  function toggle(user: UserOption) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(user.id)) next.delete(user.id);
      else next.set(user.id, user);
      return next;
    });
  }

  function buildOverride(): EnrollmentOverride | undefined {
    const override: EnrollmentOverride = {};
    if (capHours.trim() !== "") override.watchTimeCapHours = Number(capHours);
    if (durationDays.trim() !== "") override.durationDays = Number(durationDays);
    return Object.keys(override).length > 0 ? override : undefined;
  }

  async function handleEnroll(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const res = await enrollStudentsAction({
      courseId,
      studentUserIds: [...selected.keys()],
      override: buildOverride(),
    });
    setBusy(false);
    setResult(res);
    if (res.ok) setSelected(new Map());
  }

  return (
    <div className="space-y-8">
      <form onSubmit={handleEnroll} className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="course" className="text-sm font-medium">
            Course
          </label>
          <select
            id="course"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm shadow-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label htmlFor="student-search" className="text-sm font-medium">
            Find students
          </label>
          <div className="flex gap-2">
            <Input
              id="student-search"
              placeholder="Search by name or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void runSearch();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => void runSearch()}
              disabled={searching}
            >
              {searching ? "Searching…" : "Search"}
            </Button>
          </div>
          {results.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {results.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    id={`student-${u.id}`}
                    checked={selected.has(u.id)}
                    onChange={() => toggle(u)}
                  />
                  <label
                    htmlFor={`student-${u.id}`}
                    className="min-w-0 flex-1 text-sm"
                  >
                    <span className="block truncate font-medium">{u.name}</span>
                    <span className="block truncate text-muted-foreground">
                      {u.email}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium">
            Selected students ({selected.size})
          </p>
          {selected.size > 0 && (
            <ul className="flex flex-wrap gap-2">
              {[...selected.values()].map((u) => (
                <li key={u.id}>
                  <button
                    type="button"
                    onClick={() => toggle(u)}
                    className="rounded-full border border-border px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label={`Remove ${u.name}`}
                  >
                    {u.name} ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="cap-hours" className="text-sm font-medium">
              Watch-time cap (hours)
            </label>
            <Input
              id="cap-hours"
              type="number"
              min={0}
              placeholder="Course default"
              value={capHours}
              onChange={(e) => setCapHours(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="duration-days" className="text-sm font-medium">
              Access duration (days)
            </label>
            <Input
              id="duration-days"
              type="number"
              min={0}
              placeholder="Course default"
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
            />
          </div>
        </div>

        <Button
          type="submit"
          disabled={busy || courseId === "" || selected.size === 0}
        >
          {busy
            ? "Enrolling…"
            : `Enroll ${selected.size} student${selected.size === 1 ? "" : "s"}`}
        </Button>
      </form>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {REASON_COPY[result.reason] ?? "Something went wrong."}
        </p>
      )}
      {result && result.ok && (
        <div role="status" className="space-y-1 text-sm">
          <p>
            Enrolled {result.enrolled.length}, already enrolled{" "}
            {result.alreadyEnrolled.length}, failed {result.failed.length}.
          </p>
        </div>
      )}
    </div>
  );
}
