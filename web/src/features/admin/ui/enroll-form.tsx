"use client";

// T9 — admin enroll UI. One form covers both single and bulk enrollment: the
// student picker is a multi-select, so "single" is just one checked student and
// "bulk" is several (Arch-3: the action enrolls per-row and reports buckets).
// Search runs against a staff-gated server action; enrollment runs against the
// T5 action, which is the real authorization boundary — this is only the surface.
//
// Redesign (Thai-first, DESIGN.md screen hierarchy): the course picker and the
// watch-time/duration overrides are quiet plain fields (secondary — they're set
// once and rarely touched again); the search → results → selected-students flow
// is the loud element, so it's the one thing wrapped in a Card. Zero-result
// search (DESIGN.md must-fix gap 4) now renders the shared EmptyState instead of
// nothing. All user-facing counts render via tabular-nums, never baked into a
// Thai copy string (DESIGN.md hard rule).

import { useState } from "react";
import { SearchX } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Card, CardHeader, CardTitle, CardContent } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { searchStudentsAction } from "@/features/admin/search-students";
import { enrollStudentsAction } from "@/features/admin/enroll";
import type { EnrollResult } from "@/features/admin/enroll-core";
import type {
  CourseOption,
  UserOption,
  EnrollmentOverride,
} from "@/features/admin/types";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  ...ADMIN_COPY.pages.enroll.reasons,
};

// Matches shared/ui/input.tsx's exact border/radius/focus-ring/touch-floor
// classes — no shared <Select> primitive exists yet (see AGENTS handoff).
const SELECT_CLASSNAME =
  "flex h-10 pointer-coarse:h-11 w-full rounded-lg border border-input bg-background px-3 py-1 text-base sm:text-sm shadow-sm transition-colors focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50";

export function EnrollForm({ courses }: { courses: CourseOption[] }) {
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [selected, setSelected] = useState<Map<string, UserOption>>(new Map());
  const [capHours, setCapHours] = useState("");
  const [durationDays, setDurationDays] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EnrollResult | null>(null);

  async function runSearch() {
    setSearching(true);
    const found = await searchStudentsAction(query);
    setResults(found);
    setHasSearched(true);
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

  const copy = ADMIN_COPY.pages.enroll;

  return (
    <div className="space-y-8">
      <form onSubmit={handleEnroll} className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="course" className="text-sm font-medium">
            {copy.courseLabel}
          </label>
          <select
            id="course"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className={SELECT_CLASSNAME}
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{copy.findStudentsLabel}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                id="student-search"
                aria-label={copy.findStudentsLabel}
                placeholder={ADMIN_COPY.common.searchPlaceholder}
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
                {searching ? ADMIN_COPY.common.searching : ADMIN_COPY.common.searchButton}
              </Button>
            </div>

            {results.length > 0 && (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {results.map((u) => (
                  <li
                    key={u.id}
                    className="flex min-h-11 items-center gap-3 px-3 py-2"
                  >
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

            {hasSearched && results.length === 0 && (
              <EmptyState
                icon={SearchX}
                title={ADMIN_COPY.common.noResults.title}
                description={ADMIN_COPY.common.noResults.description}
              />
            )}

            {selected.size > 0 && (
              <div className="space-y-2 border-t border-border pt-4">
                <p className="text-sm font-medium">
                  <span>{copy.selectedStudentsLabel}</span>{" "}
                  (<span className="tabular-nums">{selected.size}</span>)
                </p>
                <ul className="flex flex-wrap gap-2">
                  {[...selected.values()].map((u) => (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => toggle(u)}
                        className="flex min-h-11 items-center rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        aria-label={`${copy.removeAriaPrefix} ${u.name}`}
                      >
                        {u.name} ✕
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="cap-hours" className="text-sm font-medium">
              {copy.capHoursLabel}
            </label>
            <Input
              id="cap-hours"
              type="number"
              min={0}
              placeholder={copy.courseDefaultPlaceholder}
              value={capHours}
              onChange={(e) => setCapHours(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="duration-days" className="text-sm font-medium">
              {copy.durationDaysLabel}
            </label>
            <Input
              id="duration-days"
              type="number"
              min={0}
              placeholder={copy.courseDefaultPlaceholder}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
            />
          </div>
        </div>

        <Button
          type="submit"
          disabled={busy || courseId === "" || selected.size === 0}
        >
          {busy ? (
            copy.submitting
          ) : (
            <>
              {copy.submitPrefix} <span className="tabular-nums">{selected.size}</span>{" "}
              {copy.submitSuffix}
            </>
          )}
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
            {copy.resultEnrolledLabel}{" "}
            <span className="tabular-nums">{result.enrolled.length}</span>
            {" · "}
            {copy.resultAlreadyEnrolledLabel}{" "}
            <span className="tabular-nums">{result.alreadyEnrolled.length}</span>
            {" · "}
            {copy.resultFailedLabel}{" "}
            <span className="tabular-nums">{result.failed.length}</span>
          </p>
        </div>
      )}
    </div>
  );
}
