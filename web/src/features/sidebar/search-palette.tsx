"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";

import { CourseThumb } from "@/features/dashboard/home/course-thumb";
import { PlayIcon, SearchIcon } from "@/shared/ui/n00-icons";
import { cn } from "@/shared/utils/cn";
import { navItemsFor, type NavItem } from "./nav-items";

// N00 search: the top bar's Search field opens a command palette over the
// whole app (sidebar included). Three groups, as in the mockup: Continue (the
// lesson to resume), Jump to (the app's pages, each with a "G <key>" shortcut
// that also works with the palette closed) and Courses (the learner's own,
// with progress). Type to filter, arrows to move, Enter to go; Ctrl/Cmd+K
// toggles it. All rows come from the server layout — nothing is fetched here.

export type SearchCourse = {
  slug: string;
  title: string;
  expired?: boolean;
  /** "5 of 13 lessons" / "Access ended 15 Oct 2026". */
  line?: string;
  /** "38%" / "Done" / "Ended". */
  status?: string;
};

export type SearchResume = { lessonId: string; title: string; detail: string };

type Group = "Continue" | "Jump to" | "Courses";

type Entry = {
  id: string;
  label: string;
  detail?: string;
  href: string;
  group: Group;
  icon?: NavItem["icon"];
  course?: SearchCourse;
  /** Right-hand hint: a key chip ("Enter", "G H") or a status. */
  kbd?: string;
  status?: string;
};

/** Second key after "G" for each page shortcut. */
const JUMP_KEYS: Record<string, string> = { "/": "H", "/courses": "C", "/account": "A", "/admin": "D" };

function matches(entry: Entry, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  return `${entry.label} ${entry.detail ?? ""}`.toLocaleLowerCase().includes(q);
}

const KBD =
  "flex-none rounded-md border border-border bg-background px-1.5 py-1 font-sans text-[11px] leading-none font-medium text-muted-foreground shadow-[0_1px_0_var(--border)]";

export function SearchPalette({
  isStaff,
  courses,
  resume = null,
}: {
  isStaff: boolean;
  courses: SearchCourse[];
  resume?: SearchResume | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [shortcut, setShortcut] = useState("Ctrl K");
  const listId = useId();

  // Platform label for the shortcut hint; navigator is client-only.
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShortcut("⌘K");
    }
  }, []);

  const pages = useMemo(() => navItemsFor(isStaff), [isStaff]);

  // Ctrl/Cmd+K toggles the palette; "G" then a page key jumps there.
  useEffect(() => {
    let pendingG = 0;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || target?.closest("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toUpperCase();
      if (key === "G") {
        pendingG = Date.now();
        return;
      }
      if (pendingG && Date.now() - pendingG < 1200) {
        const page = pages.find((p) => JUMP_KEYS[p.href] === key);
        pendingG = 0;
        if (page) {
          e.preventDefault();
          setOpen(false);
          router.push(page.href);
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pages, router]);

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    if (resume) {
      list.push({
        id: `resume-${resume.lessonId}`,
        label: resume.title,
        detail: resume.detail,
        href: `/watch/${resume.lessonId}`,
        group: "Continue",
        kbd: "Enter",
      });
    }
    for (const item of pages) {
      list.push({
        id: `page-${item.href}`,
        label: item.label,
        href: item.href,
        group: "Jump to",
        icon: item.icon,
        kbd: JUMP_KEYS[item.href] ? `G ${JUMP_KEYS[item.href]}` : undefined,
      });
    }
    for (const course of courses) {
      list.push({
        id: `course-${course.slug}`,
        label: course.title,
        detail: course.line,
        href: `/courses/${course.slug}`,
        group: "Courses",
        course,
        status: course.status,
      });
    }
    return list.filter((entry) => matches(entry, query));
  }, [pages, courses, resume, query]);

  const active = Math.min(cursor, Math.max(entries.length - 1, 0));

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setQuery("");
      setCursor(0);
    }
  }

  function go(entry: Entry | undefined) {
    if (!entry) return;
    setOpen(false);
    router.push(entry.href);
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((active + 1) % Math.max(entries.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((active - 1 + entries.length) % Math.max(entries.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(entries[active]);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger
        aria-label="Search"
        className={cn(
          "grid size-10 place-items-center rounded-full text-foreground outline-none transition-[background-color,scale,box-shadow] duration-200 active:scale-95 hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          "md:mr-1.5 md:flex md:h-[38px] md:w-auto md:items-center md:gap-2 md:rounded-[11px] md:bg-muted md:pr-1.5 md:pl-3 md:text-sm md:text-muted-foreground md:shadow-[inset_0_0_0_1px_rgb(0_0_0/0.04)] md:hover:bg-foreground/[0.07] md:active:scale-100",
          "data-[popup-open]:md:shadow-[inset_0_0_0_1.5px_var(--brand)]",
        )}
      >
        <SearchIcon className="size-[18px] md:size-4" aria-hidden="true" />
        <span className="hidden w-[150px] text-left md:block">Search</span>
        <kbd className={cn(KBD, "hidden md:block")}>{shortcut}</kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[70] bg-[rgb(20_20_24/0.3)] backdrop-blur-[3px] transition-opacity duration-250 ease-out-expo data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup className="fixed inset-x-3 top-16 z-[70] mx-auto flex max-h-[calc(100dvh-88px)] w-auto max-w-[620px] origin-top flex-col overflow-hidden rounded-[18px] bg-popover p-2 shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_30px_60px_-20px_rgb(0_0_0/0.45)] outline-none transition-[opacity,translate,scale] duration-250 ease-out-expo data-[ending-style]:-translate-y-2 data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0 motion-reduce:transition-none md:top-[90px]">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <div className="mb-1.5 flex h-12 flex-none items-center gap-2.5 border-b border-border px-2.5 text-muted-foreground">
            <SearchIcon className="size-[18px] flex-none" aria-hidden="true" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={entries[active] ? `${listId}-${entries[active].id}` : undefined}
              aria-label="Search pages and courses"
              placeholder="Search lessons and courses"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={onInputKeyDown}
              className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground caret-primary outline-none placeholder:text-muted-foreground"
            />
            <Dialog.Close className={cn(KBD, "outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary")}>
              Esc
            </Dialog.Close>
          </div>
          <div id={listId} role="listbox" aria-label="Results" className="overflow-y-auto">
            {entries.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                No pages or courses match “{query.trim()}”
              </p>
            ) : (
              entries.map((entry, index) => {
                const Icon = entry.icon;
                const showGroup = index === 0 || entries[index - 1].group !== entry.group;
                const selected = index === active;
                return (
                  <div key={entry.id}>
                    {showGroup && (
                      <p className="px-2.5 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{entry.group}</p>
                    )}
                    <div
                      id={`${listId}-${entry.id}`}
                      role="option"
                      aria-selected={selected}
                      onMouseMove={() => setCursor(index)}
                      onClick={() => go(entry)}
                      style={{ "--k": index, "--stagger": "22ms", "--stagger-base": "0ms" } as React.CSSProperties}
                      className={cn(
                        "n00-row flex min-h-[46px] cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-1.5 text-sm text-foreground transition-colors duration-150",
                        selected && "bg-brand-soft",
                      )}
                    >
                      {entry.group === "Continue" ? (
                        <span className="grid size-8 flex-none place-items-center rounded-[9px] bg-primary text-primary-foreground">
                          <PlayIcon className="size-4" aria-hidden="true" />
                        </span>
                      ) : entry.course ? (
                        <CourseThumb slug={entry.course.slug} title={entry.course.title} expired={entry.course.expired} />
                      ) : (
                        Icon && (
                          <span className="grid size-8 flex-none place-items-center rounded-[9px] bg-[#f2f2f4]">
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                        )
                      )}
                      <span className="grid min-w-0 flex-1 leading-[1.4]">
                        <b className="truncate font-medium">{entry.label}</b>
                        {entry.detail && (
                          <small className="truncate text-xs text-muted-foreground tabular-nums">{entry.detail}</small>
                        )}
                      </span>
                      {entry.kbd && <kbd className={KBD}>{entry.kbd}</kbd>}
                      {entry.status && (
                        <em className="flex-none text-[12.5px] text-muted-foreground not-italic tabular-nums">
                          {entry.status}
                        </em>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
